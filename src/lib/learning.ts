/** Public resource metadata only. File delivery is independent of the UI. */
export type LearningCategory = { id: string; name: string };
export type LearningResourceInput = {
  id: string; title: string; description: string; category: string; tags: string[];
  fileType: string; fileSize?: string; author?: string; source?: string;
  publishedAt: string; updatedAt: string; driveFileId?: string;
  previewUrl?: string | null; downloadUrl?: string | null; thumbnail?: string;
  featured: boolean; copyrightNotice?: string; example?: boolean;
};
export type LearningResource = Omit<LearningResourceInput, "previewUrl" | "downloadUrl"> & {
  previewUrl: string | null; downloadUrl: string | null; openUrl: string | null;
  embedUrl: string | null;
};
export type LearningFilters = { query: string; category: string; tag: string; fileType: string; sort: "updated" | "published" | "title" };
export const emptyLearningFilters: LearningFilters = { query: "", category: "", tag: "", fileType: "", sort: "updated" };

function safeUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value || /[\x00-\x20\\]/.test(value)) return false;
  if (value.startsWith("/") && !value.startsWith("//")) return !value.split(/[?#]/)[0].split("/").includes("..");
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
}
function validDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
export function resolveLearningLinks(input: LearningResourceInput) {
  const base = input.driveFileId ? `https://drive.google.com/file/d/${input.driveFileId}` : null;
  const previewUrl = input.previewUrl || (base ? `${base}/preview` : null);
  const downloadUrl = input.downloadUrl === null ? null : input.downloadUrl || (input.driveFileId ? `https://drive.google.com/uc?export=download&id=${input.driveFileId}` : null);
  let embedUrl: string | null = null, openUrl = previewUrl;
  if (previewUrl?.startsWith("https://")) {
    const url = new URL(previewUrl);
    // Only the Drive file viewer is embedded. Other providers stay external links.
    if (url.origin === "https://drive.google.com" && /^\/file\/d\/[A-Za-z0-9_-]+\/preview$/.test(url.pathname)) {
      embedUrl = url.href;
      url.pathname = url.pathname.replace(/\/preview$/, "/view");
      openUrl = url.href; // Preserve resourcekey and other administrator-supplied parameters.
    }
  }
  return { previewUrl, downloadUrl, embedUrl, openUrl };
}
export function parseLearningResources(input: readonly LearningResourceInput[], categories: readonly LearningCategory[]): LearningResource[] {
  const categoryIds = new Set(categories.map(c => c.id)), ids = new Set<string>();
  if (categoryIds.size !== categories.length || categories.some(c => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(c.id) || !c.name.trim())) throw new Error("學習分類 ID 重複或格式不正確。");
  return input.map(resource => {
    const fail = (field: string): never => { throw new Error(`學習資源 ${resource.id}：${field} 格式不正確。`); };
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(resource.id) || ids.has(resource.id)) fail("id");
    ids.add(resource.id);
    for (const field of ["title", "description", "fileType"] as const) if (typeof resource[field] !== "string" || !resource[field].trim()) fail(field);
    if (!categoryIds.has(resource.category)) fail("category");
    if (!Array.isArray(resource.tags) || resource.tags.some(t => typeof t !== "string" || !t.trim()) || new Set(resource.tags).size !== resource.tags.length) fail("tags");
    if (!validDate(resource.publishedAt) || !validDate(resource.updatedAt) || resource.updatedAt < resource.publishedAt) fail("dates");
    if (typeof resource.featured !== "boolean" || (resource.example !== undefined && typeof resource.example !== "boolean")) fail("featured/example");
    if (resource.driveFileId !== undefined && !/^[A-Za-z0-9_-]{10,200}$/.test(resource.driveFileId)) fail("driveFileId");
    for (const field of ["fileSize", "author", "source", "copyrightNotice"] as const) if (resource[field] !== undefined && (typeof resource[field] !== "string" || !resource[field]?.trim())) fail(field);
    for (const field of ["previewUrl", "downloadUrl", "thumbnail"] as const) if (resource[field] != null && !safeUrl(resource[field])) fail(field);
    if (resource.example && (resource.driveFileId || resource.previewUrl || resource.downloadUrl)) fail("示範資源不可附上假檔案連結");
    const links = resolveLearningLinks(resource);
    if (!resource.example && !links.previewUrl) fail("previewUrl 或 driveFileId 必填");
    return { ...resource, fileType: resource.fileType.trim().toUpperCase(), ...links };
  });
}
export function categoryResourceCounts(resources: readonly LearningResource[]) {
  const counts: Record<string, number> = {};
  for (const resource of resources) counts[resource.category] = (counts[resource.category] ?? 0) + 1;
  return counts;
}
export function filterLearningResources(resources: readonly LearningResource[], categories: readonly LearningCategory[], filters: LearningFilters) {
  const terms = filters.query.normalize("NFKC").trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return resources.filter(resource => {
    if (filters.category && resource.category !== filters.category) return false;
    if (filters.tag && !resource.tags.includes(filters.tag)) return false;
    if (filters.fileType && resource.fileType !== filters.fileType) return false;
    const text = [resource.title, resource.description, resource.author, resource.source, resource.fileType, ...resource.tags, categories.find(c => c.id === resource.category)?.name].filter(Boolean).join(" ").normalize("NFKC").toLocaleLowerCase();
    return terms.every(term => text.includes(term));
  }).sort((a, b) => {
    const order = filters.sort === "title" ? a.title.localeCompare(b.title, "zh-Hant") : filters.sort === "published" ? b.publishedAt.localeCompare(a.publishedAt) : b.updatedAt.localeCompare(a.updatedAt);
    return order || a.id.localeCompare(b.id);
  });
}
