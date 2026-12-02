import { JWT } from "google-auth-library";
import { driveFolderMime, driveIdPattern, driveShortcutMime, fileFormat, type DriveCatalog, type DriveFolder, type DriveResource } from "./learning-drive-model";

export type DriveConfig = { rootId: string; email: string; privateKey: string };
export type DriveItem = { id: string; name: string; mimeType: string; parents?: string[]; trashed?: boolean; size?: string; createdTime?: string; modifiedTime?: string; description?: string; resourceKey?: string; webViewLink?: string; webContentLink?: string; exportLinks?: Record<string, string>; capabilities?: { canDownload?: boolean } };
type DrivePage = { files?: DriveItem[]; nextPageToken?: string; incompleteSearch?: boolean };
export type DriveTransport = <T>(path: string, params: Record<string, string>) => Promise<T>;
export class DriveReadError extends Error { constructor(public status: number) { super("Drive read failed"); } }
const fields = "id,name,mimeType,parents,trashed,size,createdTime,modifiedTime,description,resourceKey,webViewLink,webContentLink,exportLinks,capabilities(canDownload)";

export function readDriveConfig(env: Record<string, string | undefined>): DriveConfig | null {
  const rootId = env.GOOGLE_DRIVE_ROOT_FOLDER_ID?.trim();
  const email = env.GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL?.trim();
  const privateKey = env.GOOGLE_DRIVE_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  if (!rootId || !email || !privateKey) return null;
  if (!driveIdPattern.test(rootId) || !/^[^\s@]+@[^\s@]+\.gserviceaccount\.com$/.test(email) || !privateKey.startsWith("-----BEGIN PRIVATE KEY-----")) return null;
  return { rootId, email, privateKey };
}

export function createDriveTransport(config: DriveConfig): DriveTransport {
  const auth = new JWT({ email: config.email, key: config.privateKey, scopes: ["https://www.googleapis.com/auth/drive.readonly"], transporterOptions: { timeout: 15000, retry: false, fetchImplementation: (...args) => fetch(...args) } });
  return async <T>(path: string, params: Record<string, string>) => {
    const token = await auth.getAccessToken();
    if (!token.token) throw new Error("Drive authentication unavailable");
    const url = new URL(`https://www.googleapis.com/drive/v3/${path}`);
    url.search = new URLSearchParams({ ...params, supportsAllDrives: "true" }).toString();
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token.token}` }, cache: "no-store", signal: AbortSignal.timeout(15000) });
    // Never put Google error bodies, tokens, private keys or resource metadata in logs/errors.
    if (!response.ok) throw new DriveReadError(response.status);
    return response.json() as Promise<T>;
  };
}

function googleLink(value: string | undefined) {
  if (!value) return null;
  try { const url = new URL(value); return url.protocol === "https:" && ["drive.google.com", "docs.google.com"].includes(url.hostname) && !url.username && !url.password ? url.href : null; } catch { return null; }
}
export function toDriveResource(item: DriveItem, folder: DriveFolder): DriveResource {
  if (!driveIdPattern.test(item.id) || !item.name || !item.mimeType || !item.createdTime || !Number.isFinite(Date.parse(item.createdTime)) || !item.modifiedTime || !Number.isFinite(Date.parse(item.modifiedTime))) throw new Error("Incomplete Drive metadata");
  const base = `https://drive.google.com/file/d/${item.id}`;
  const key = item.resourceKey ? `?resourcekey=${encodeURIComponent(item.resourceKey)}` : "";
  const native = item.mimeType.startsWith("application/vnd.google-apps.");
  const nativePreview: Record<string, string> = {
    "application/vnd.google-apps.document": `https://docs.google.com/document/d/${item.id}/preview`,
    "application/vnd.google-apps.presentation": `https://docs.google.com/presentation/d/${item.id}/preview`,
    "application/vnd.google-apps.spreadsheet": `https://docs.google.com/spreadsheets/d/${item.id}/preview`,
  };
  const previewUrl = native ? (nativePreview[item.mimeType] ? nativePreview[item.mimeType] + key : null) : `${base}/preview${key}`;
  const exportMime: Record<string, string> = {
    "application/vnd.google-apps.document": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.google-apps.presentation": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.google-apps.spreadsheet": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
  let downloadUrl: string | null = null;
  if (item.capabilities?.canDownload) {
    downloadUrl = native ? googleLink(item.exportLinks?.[exportMime[item.mimeType]] || item.exportLinks?.["application/pdf"]) : googleLink(item.webContentLink) || `https://drive.google.com/uc?export=download&id=${item.id}${item.resourceKey ? `&resourcekey=${encodeURIComponent(item.resourceKey)}` : ""}`;
  }
  return { id: item.id, title: item.name, description: item.description || "", mimeType: item.mimeType, fileType: fileFormat(item.mimeType, item.name), size: item.size && /^\d+$/.test(item.size) ? item.size : undefined, createdAt: item.createdTime, updatedAt: item.modifiedTime, folderId: folder.id, pathIds: folder.pathIds, previewUrl, openUrl: googleLink(item.webViewLink) || `${base}/view${key}`, downloadUrl };
}

export async function scanDriveTree(rootId: string, request: DriveTransport, now = () => Date.now()): Promise<DriveCatalog> {
  if (!driveIdPattern.test(rootId)) throw new Error("Invalid root");
  const started = now();
  const root = await request<DriveItem>(`files/${rootId}`, { fields });
  if (root.id !== rootId || root.trashed || root.mimeType !== driveFolderMime) throw new Error("Root folder unavailable");
  const folders: DriveFolder[] = [{ id: rootId, name: root.name, parentId: null, pathIds: [rootId], count: 0 }];
  const files: DriveResource[] = [], visited = new Set([rootId]), fileIds = new Set<string>();
  let cursor = 0;
  // Iterative traversal avoids call stack limits. Each folder's pages are sequential;
  // up to four distinct folders are scanned concurrently.
  while (cursor < folders.length) {
    const batch = folders.slice(cursor, cursor + 4); cursor += batch.length;
    await Promise.all(batch.map(async folder => {
      let pageToken = "";
      const tokens = new Set<string>();
      do {
        if (now() - started > 45000 || folders.length > 2000 || files.length > 20000 || folder.pathIds.length > 100) throw new Error("Drive catalogue safety limit reached");
        const page = await request<DrivePage>("files", { q: `'${folder.id}' in parents and trashed = false`, fields: `nextPageToken,incompleteSearch,files(${fields})`, pageSize: "1000", includeItemsFromAllDrives: "true", ...(pageToken ? { pageToken } : {}) });
        if (page.incompleteSearch || !Array.isArray(page.files)) throw new Error("Incomplete Drive listing");
        for (const item of page.files) {
          if (!driveIdPattern.test(item.id)) throw new Error("Invalid Drive ID");
          // The scoped parents query proves membership. Drive can omit the
          // parents field for link-shared viewers, even when listing succeeds.
          if (item.trashed || (item.parents && !item.parents.includes(folder.id)) || item.mimeType === driveShortcutMime) continue;
          if (item.mimeType === driveFolderMime) {
            if (!visited.has(item.id)) {
              visited.add(item.id);
              folders.push({ id: item.id, name: item.name, parentId: folder.id, pathIds: [...folder.pathIds, item.id], count: 0 });
            }
          } else if (!fileIds.has(item.id)) { fileIds.add(item.id); files.push(toDriveResource(item, folder)); }
        }
        pageToken = page.nextPageToken || "";
        if (pageToken && tokens.has(pageToken)) throw new Error("Repeated Drive page token");
        tokens.add(pageToken);
      } while (pageToken);
    }));
  }
  if (folders.length > 2000 || files.length > 20000) throw new Error("Drive catalogue safety limit reached");
  const counts = new Map<string, number>();
  for (const file of files) for (const id of file.pathIds) counts.set(id, (counts.get(id) || 0) + 1);
  for (const folder of folders) folder.count = counts.get(folder.id) || 0;
  folders.sort((a, b) => a.id.localeCompare(b.id)); files.sort((a, b) => a.id.localeCompare(b.id));
  return { rootId, folders, files, syncedAt: new Date(now()).toISOString() };
}

/** Reject arbitrary IDs before making any Drive read; then recheck current ancestry.
 * Cached files moved outside the root are rejected even before the next full sync. */
export async function verifiedDriveFile(fileId: string, catalog: DriveCatalog, request: DriveTransport) {
  if (!driveIdPattern.test(fileId)) return null;
  const cachedFile = catalog.files.find(file => file.id === fileId);
  if (!cachedFile) return null;
  const folderMap = new Map(catalog.folders.map(folder => [folder.id, folder]));
  const currentFolder = folderMap.get(cachedFile.folderId);
  if (!currentFolder || currentFolder.pathIds[0] !== catalog.rootId || currentFolder.pathIds.at(-1) !== currentFolder.id || new Set(currentFolder.pathIds).size !== currentFolder.pathIds.length || currentFolder.pathIds.length > 100) return null;
  let file: DriveItem;
  try { file = await request<DriveItem>(`files/${fileId}`, { fields }); }
  catch (error) { if (error instanceof DriveReadError && error.status === 404) return null; throw error; }
  if (file.id !== fileId || file.trashed || [driveFolderMime, driveShortcutMime].includes(file.mimeType)) return null;
  let root: DriveItem;
  try { root = await request<DriveItem>(`files/${catalog.rootId}`, { fields: "id,mimeType,trashed" }); }
  catch (error) { if (error instanceof DriveReadError && error.status === 404) return null; throw error; }
  if (root.id !== catalog.rootId || root.trashed || root.mimeType !== driveFolderMime) return null;
  const started = Date.now();
  async function contains(parentId: string, childId: string, folder: boolean) {
    let pageToken = "";
    const tokens = new Set<string>();
    do {
      if (Date.now() - started > 45000) throw new Error("Drive membership check timed out");
      const page = await request<DrivePage>("files", { q: `'${parentId}' in parents and trashed = false`, fields: "nextPageToken,incompleteSearch,files(id,mimeType,trashed)", pageSize: "1000", includeItemsFromAllDrives: "true", ...(pageToken ? { pageToken } : {}) });
      if (page.incompleteSearch || !Array.isArray(page.files)) throw new Error("Incomplete Drive membership check");
      if (page.files.some(item => item.id === childId && !item.trashed && (folder ? item.mimeType === driveFolderMime : ![driveFolderMime, driveShortcutMime].includes(item.mimeType)))) return true;
      pageToken = page.nextPageToken || "";
      if (pageToken && tokens.has(pageToken)) throw new Error("Repeated Drive page token");
      tokens.add(pageToken);
    } while (pageToken);
    return false;
  }
  // files.get can omit parents for publicly shared files. Do not interpret a
  // missing field as permission to bypass validation: prove every edge using
  // a live, scoped parent query, without reading any unknown ancestor IDs.
  for (let i = 1; i < currentFolder.pathIds.length; i++) {
    const parentId = currentFolder.pathIds[i - 1], childId = currentFolder.pathIds[i];
    if (!folderMap.has(parentId) || !folderMap.has(childId) || !await contains(parentId, childId, true)) return null;
  }
  return await contains(currentFolder.id, fileId, false) ? toDriveResource(file, currentFolder) : null;
}
