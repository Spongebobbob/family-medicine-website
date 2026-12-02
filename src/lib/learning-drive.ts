import "server-only";
import { createHash } from "node:crypto";
import { cache } from "react";
import { unstable_cache, revalidateTag } from "next/cache";
import { createDriveTransport, readDriveConfig, scanDriveTree, verifiedDriveFile, type DriveTransport } from "./learning-drive-api";
import { LearningSync, syncSeconds } from "./learning-sync";
import type { DriveCatalog, DriveCatalogState } from "./learning-drive-model";
import { requireLearningAccess } from "./learning-access";

let active: { key: string; sync: LearningSync; read: () => Promise<DriveCatalog>; error: () => string | undefined; request: DriveTransport } | undefined;
function service() {
  const config = readDriveConfig(process.env);
  if (!config) return null;
  // Separate root, identity and key rotation caches. No secrets in client data,
  // URLs, cache tags or diagnostic output.
  const key = createHash("sha256").update(JSON.stringify(config)).digest("hex");
  if (active?.key === key) return active;
  const request = createDriveTransport(config);
  let fetching: Promise<DriveCatalog> | undefined;
  let lastError: string | undefined;
  let retryAt = 0;
  const fetchCatalog = async () => {
    if (fetching) return fetching;
    if (Date.now() < retryAt) throw new Error("Learning Drive retry cooldown");
    fetching = scanDriveTree(config.rootId, request);
    try { const catalog = await fetching; lastError = undefined; retryAt = 0; return catalog; }
    catch { retryAt = Date.now() + 60000; lastError = "同步失敗，目前顯示上次成功同步的資料。"; throw new Error("Learning Drive sync failed"); }
    finally { fetching = undefined; }
  };
  let replacement: DriveCatalog | undefined;
  const tag = `learning-drive-${key}`;
  const read = unstable_cache(async () => replacement ?? await fetchCatalog(), ["learning-drive-v1", key], { revalidate: syncSeconds, tags: [tag] });
  const sync = new LearningSync({ read, write: async catalog => {
    // Fetch first, then soft-invalidate. Hard expiry would discard the only good
    // snapshot if a later provider read fails. The current handler publishes the
    // replacement; other route bundles can safely serve it during revalidation.
    replacement = catalog;
    try { revalidateTag(tag, "max"); await read(); } finally { replacement = undefined; }
  } }, fetchCatalog);
  active = { key, sync, read, error: () => lastError, request };
  return active;
}

export async function loadDriveCatalog(force = false): Promise<DriveCatalogState> {
  // Check before any cache read or Drive request, including metadata rendering.
  // This stays outside unstable_cache; sessions never become shared cache data.
  await requireLearningAccess();
  const current = service();
  if (!current) return { catalog: null, configured: false };
  try {
    if (force) return { ...await current.sync.refresh(), configured: true };
    // Next's Data Cache performs 600-second stale-while-revalidate and keeps the
    // last good snapshot on upstream errors. Never invalidate tags during render.
    const catalog = await current.read();
    return { catalog, configured: true, error: current.error() || (Date.now() - Date.parse(catalog.syncedAt) > 600000 ? "資料更新尚未完成，目前顯示上次同步內容。可使用同步資源再試。" : undefined) };
  }
  catch (error) {
    if (force) throw error;
    return { catalog: null, configured: true, error: "目前無法同步學習資源，請稍後再試。" };
  }
}
export const getDriveCatalog = cache(() => loadDriveCatalog());
export const getVerifiedDriveFile = cache(async (fileId: string) => {
  const state = await getDriveCatalog();
  if (!state.catalog) return { state, file: null, unavailable: true };
  try {
    const current = service()!;
    return { state, file: await verifiedDriveFile(fileId, state.catalog, current.request), unavailable: false };
  } catch { return { state, file: null, unavailable: true }; }
});
