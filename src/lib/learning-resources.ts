import { examRootId } from "./exam-model";
import { filterDriveResources, type DriveCatalog, type DriveFilters } from "./learning-drive-model";
import { noteHref, type NotionCatalog } from "./learning-notion-model";
export type ResourceSource = "all" | "drive" | "notion";
export function learningResults(drive: DriveCatalog | null, notion: NotionCatalog | null, filters: DriveFilters & { source: ResourceSource; category?: string }) {
  const files = filters.source === "notion" || filters.category?.startsWith("notion:") ? [] : drive ? filterDriveResources(drive, { ...filters, folderId: filters.category?.replace(/^drive:/, "") || filters.folderId }).map(file => ({ ...file, source: "drive" as const, href: `/learning/file/${file.id}/` })) : [];
  const terms = filters.query.normalize("NFKC").toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const names = new Map(notion?.notes.map(note => [note.id, note.title]));
  const notes = filters.source === "drive" || filters.folderId || filters.category?.startsWith("drive:") ? [] : (notion?.notes || []).filter(note => {
    if (note.pathIds.includes(examRootId)) return false;
    if (filters.fileType && filters.fileType !== "Notion") return false;
    if (filters.category && !note.pathIds.includes(filters.category.replace(/^notion:/, ""))) return false;
    const text = [note.title, note.searchText, ...note.pathIds.map(id => names.get(id))].join(" ").normalize("NFKC").toLocaleLowerCase();
    return terms.every(term => text.includes(term));
  }).map(note => ({ id: note.id, title: note.title, description: "", createdAt: note.createdAt, updatedAt: note.updatedAt, source: "notion" as const, href: noteHref(note.id) }));
  return [...files, ...notes].sort((a, b) => (filters.sort === "title" ? a.title.localeCompare(b.title, "zh-Hant") : Date.parse(filters.sort === "created" ? b.createdAt : b.updatedAt) - Date.parse(filters.sort === "created" ? a.createdAt : a.updatedAt)) || a.id.localeCompare(b.id));
}
