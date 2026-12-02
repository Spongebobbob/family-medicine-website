import "server-only";
import { createHash } from "node:crypto";
import { cache } from "react";
import { unstable_cache, revalidateTag } from "next/cache";
import { requireLearningAccess } from "./learning-access";
import { createNotionRequest, readNotionConfig, scanNotion, verifyNote, notionSyncError } from "./learning-notion-api";
import { LearningSync } from "./learning-sync";
import type { NotionCatalog, NotionState } from "./learning-notion-model";

let active: ReturnType<typeof createService> | undefined;
function createService(key: string, config: NonNullable<ReturnType<typeof readNotionConfig>>) {
  const request = createNotionRequest(config.token), tag = `learning-notion-${key}`;
  let replacement: NotionCatalog | undefined, pending: Promise<NotionCatalog> | undefined, retryAt = 0, error: string | undefined;
  const fetchCatalog = async () => {
    if (pending) return pending;
    if (Date.now() < retryAt) throw new Error("Notion cooldown");
    pending = scanNotion(config.roots, request);
    try { const result = await pending; error = undefined; retryAt = 0; return result; }
    catch (cause) { retryAt = Date.now() + 60000; error = notionSyncError(cause); throw cause; }
    finally { pending = undefined; }
  };
  const read = unstable_cache(async () => replacement ?? await fetchCatalog(), ["learning-notion-v1", key], { revalidate: 600, tags: [tag] });
  const sync = new LearningSync<NotionCatalog>({ read, write: async catalog => { replacement = catalog; try { revalidateTag(tag, "max"); await read(); } finally { replacement = undefined; } } }, fetchCatalog);
  return { key, request, read, sync, error: () => error };
}
function service() {
  const config = readNotionConfig(process.env); if (!config) return null;
  const key = createHash("sha256").update(JSON.stringify(config)).digest("hex");
  if (active?.key !== key) active = createService(key, config);
  return active;
}
export async function loadNotionCatalog(force = false): Promise<NotionState> {
  await requireLearningAccess();
  const current = service(); if (!current) return { catalog: null, configured: false };
  try {
    if (force) {
      // Cold start has no previous snapshot; the initial read is itself a sync.
      const previous = await current.read();
      if (Date.now() - Date.parse(previous.syncedAt) < 60000) return { catalog: previous, configured: true, error: current.error() };
      const result = await current.sync.refresh();
      return { ...result, error: result.error ? current.error() || result.error : undefined, configured: true };
    }
    const catalog = await current.read();
    return { catalog, configured: true, error: current.error() || (Date.now() - Date.parse(catalog.syncedAt) > 600000 ? "Notion 更新中，目前顯示上次成功同步內容。" : undefined) };
  } catch (cause) { return { catalog: null, configured: true, error: current.error() || notionSyncError(cause) }; }
}
export const getNotionCatalog = cache(() => loadNotionCatalog());
export const getVerifiedNote = cache(async (id: string) => {
  const state = await getNotionCatalog();
  if (!state.catalog) return { state, note: null, unavailable: true };
  try { return { state, note: await verifyNote(id, state.catalog, service()!.request), unavailable: false }; }
  catch { return { state, note: null, unavailable: true }; }
});
export async function getNotionRequest() { await requireLearningAccess(); return service()?.request; }
