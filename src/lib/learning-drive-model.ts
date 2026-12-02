/** Safe metadata shared with the browser. No credentials or API tokens belong here. */
export const driveFolderMime = "application/vnd.google-apps.folder";
export const driveShortcutMime = "application/vnd.google-apps.shortcut";
export const driveIdPattern = /^[A-Za-z0-9_-]{10,200}$/;
export type DriveFolder = { id: string; name: string; parentId: string | null; pathIds: string[]; count: number };
export type DriveResource = {
  id: string; title: string; description: string; mimeType: string; fileType: string;
  size?: string; createdAt: string; updatedAt: string; folderId: string; pathIds: string[];
  previewUrl: string | null; openUrl: string; downloadUrl: string | null;
};
export type DriveCatalog = { rootId: string; folders: DriveFolder[]; files: DriveResource[]; syncedAt: string };
export type DriveCatalogState = { catalog: DriveCatalog | null; configured: boolean; error?: string };
export type DriveFilters = { query: string; fileType: string; sort: "updated" | "created" | "title"; folderId?: string };

export function fileFormat(mime: string, title: string) {
  const formats: Record<string, string> = {
    "application/pdf": "PDF", "application/vnd.google-apps.document": "Google Docs",
    "application/vnd.google-apps.presentation": "Google Slides", "application/vnd.google-apps.spreadsheet": "Google Sheets",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PPTX",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "XLSX",
    "application/msword": "DOC", "application/vnd.ms-powerpoint": "PPT", "application/vnd.ms-excel": "XLS",
  };
  return formats[mime] || title.match(/\.([a-zA-Z0-9]{1,8})$/)?.[1].toUpperCase() || (mime.startsWith("image/") ? "圖片" : "其他");
}
export function formatFileSize(size?: string) {
  if (!size || !/^\d+$/.test(size)) return null;
  const value = Number(size);
  return value >= 1e9 ? `${(value / 1e9).toFixed(1)} GB` : value >= 1e6 ? `${(value / 1e6).toFixed(1)} MB` : value >= 1e3 ? `${(value / 1e3).toFixed(1)} KB` : `${value} bytes`;
}
export function filterDriveResources(catalog: DriveCatalog, filters: DriveFilters) {
  const terms = filters.query.normalize("NFKC").toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const folders = new Map(catalog.folders.map(folder => [folder.id, folder.name]));
  return catalog.files.filter(file => {
    if (filters.folderId && !file.pathIds.includes(filters.folderId)) return false;
    if (filters.fileType && file.fileType !== filters.fileType) return false;
    const text = [file.title, file.description, file.fileType, ...file.pathIds.map(id => folders.get(id))].join(" ").normalize("NFKC").toLocaleLowerCase();
    return terms.every(term => text.includes(term));
  }).sort((a, b) => {
    const order = filters.sort === "title" ? a.title.localeCompare(b.title, "zh-Hant") : Date.parse(filters.sort === "created" ? b.createdAt : b.updatedAt) - Date.parse(filters.sort === "created" ? a.createdAt : a.updatedAt);
    return order || a.id.localeCompare(b.id);
  });
}
