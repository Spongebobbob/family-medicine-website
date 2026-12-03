import "server-only";
import { createHash } from "node:crypto";
import { cache } from "react";
import { revalidateTag, unstable_cache } from "next/cache";
import { requireLearningAccess } from "./learning-access";
import { getNotionRequest } from "./learning-notion";
import { children, notionSyncError, object, readNotionConfig, scanNotion, verifyNote, type NotionRequest } from "./learning-notion-api";
import { flatBlocks, notionId, safeNoteUrl, type NotionCatalog, type NotionNote } from "./learning-notion-model";
import { examRootId, type ExamBank, type ExamQuestion, type YearReport } from "./exam-model";
import { parseExamYear, yearFromTitle } from "./exam-parser";
import { LearningSync } from "./learning-sync";

type Descriptor = { year: number; title: string; id: string; parentId: string; pathIds: string[] };
type ExamIndex = { years: Descriptor[]; manifest: NotionCatalog; syncedAt: string };
type YearSnapshot = { questions: ExamQuestion[]; report: YearReport; manifest: NotionCatalog; syncedAt: string };
type CachedSource<T extends { syncedAt: string }> = { read: () => Promise<T>; refresh: () => Promise<T>; error: () => string | undefined };
function cachedSource<T extends { syncedAt: string }>(key: string, fetchSource: () => Promise<T>): CachedSource<T> {
  let pending: Promise<T> | undefined, replacement: T | undefined, lastError: string | undefined, retryAt = 0;
  const fetchComplete = async () => {
    if (pending) return pending;
    if (Date.now() < retryAt) throw new Error("Exam source cooldown");
    pending = fetchSource();
    try { const value = await pending; retryAt = 0; lastError = undefined; return value; }
    catch (cause) { retryAt = Date.now() + 60000; lastError = notionSyncError(cause); throw cause; }
    finally { pending = undefined; }
  };
  const read = unstable_cache(async () => replacement ?? await fetchComplete(), ["fmdoc-exam-source-v1", key], { revalidate: 600, tags: [key] });
  const sync = new LearningSync<T>({ read, write: async value => { replacement = value; try { revalidateTag(key, "max"); await read(); } finally { replacement = undefined; } } }, fetchComplete);
  return { read, error: () => lastError, refresh: async () => {
    const previous = await read();
    if (Date.now() - Date.parse(previous.syncedAt) < 60000) return previous;
    const result = await sync.refresh(); return result.catalog;
  } };
}
async function discover(request: NotionRequest): Promise<ExamIndex> {
  const root = await request(`/pages/${examRootId}`);
  if (root.archived || root.in_trash) throw new Error("Exam root unavailable");
  const blank = (id: string, title: string, parentId: string | null, pathIds: string[]): NotionNote => ({ id, title, parentId, pathIds, createdAt: "", updatedAt: "", searchText: "", blocks: [] });
  const manifest: NotionCatalog = { roots: [examRootId], syncedAt: "", notes: [blank(examRootId, "家專考古題", null, [examRootId])] };
  const queue = [{ id: examRootId, pathIds: [examRootId] }], seen = new Set<string>(), years: Descriptor[] = [];
  const started = Date.now();
  for (let i = 0; i < queue.length; i++) {
    const task = queue[i]; if (seen.has(task.id)) continue; seen.add(task.id);
    if (Date.now() - started > 240000) throw new Error("Exam discovery budget exceeded");
    for (const raw of await children(task.id, request)) {
      if (raw.archived || raw.in_trash) continue;
      const id = notionId(String(raw.id)); if (!id) throw new Error("Invalid exam source ID");
      if (raw.type === "child_page") {
        const title = String(object(raw.child_page).title || "未命名頁面"), pathIds = [...task.pathIds, id], year = yearFromTitle(title);
        const parentPage = [...manifest.notes].reverse().find(note => task.pathIds.includes(note.id))!;
        manifest.notes.push(blank(id, title, parentPage.id, pathIds));
        if (year) years.push({ year, title, id, parentId: parentPage.id, pathIds });
        else queue.push({ id, pathIds });
      } else if (raw.has_children && raw.type !== "synced_block") {
        // Preserve block ancestry for child pages nested under toggles/columns.
        const owner = [...manifest.notes].reverse().find(note => task.pathIds.includes(note.id))!;
        owner.blocks.push({ id, parentId: task.id, type: String(raw.type), text: [], children: [] });
        queue.push({ id, pathIds: [...task.pathIds, id] });
      }
    }
  }
  const syncedAt = new Date().toISOString(); manifest.syncedAt = syncedAt;
  return { years: years.sort((a, b) => b.year - a.year), manifest, syncedAt };
}
let active: { key: string; request: NotionRequest; index: CachedSource<ExamIndex>; years: Map<string, CachedSource<YearSnapshot>> } | undefined;
async function service() {
  const config = readNotionConfig(process.env); if (!config) return null;
  const key = createHash("sha256").update(JSON.stringify({ token: config.token, root: examRootId })).digest("hex");
  if (active?.key === key) return active;
  const request = await getNotionRequest(); if (!request) return null;
  active = { key, request, index: cachedSource(`exam-index-${key}`, () => discover(request)), years: new Map() };
  return active;
}
function yearSource(current: NonNullable<Awaited<ReturnType<typeof service>>>, descriptor: Descriptor, index: ExamIndex) {
  const cacheId = `${descriptor.id}-${descriptor.pathIds.join(":")}`;
  let source = current.years.get(cacheId);
  if (!source) {
    source = cachedSource(`exam-year-${current.key}-${createHash("sha256").update(cacheId).digest("hex")}`, async () => {
      const catalog = await scanNotion([descriptor.id], current.request);
      const parsed = parseExamYear(catalog, descriptor.year, descriptor.title, descriptor.id);
      const nodes = catalog.notes.map(note => ({ ...note, searchText: "", title: "", parentId: note.id === descriptor.id ? descriptor.parentId : note.parentId, pathIds: [...descriptor.pathIds.slice(0, -1), ...note.pathIds], blocks: flatBlocks(note.blocks).map(b => ({ id: b.id, parentId: b.parentId, type: b.type, media: b.media, text: [], children: [] })) }));
      const manifest = { roots: [examRootId], syncedAt: catalog.syncedAt, notes: [...index.manifest.notes.filter(note => !nodes.some(n => n.id === note.id)), ...nodes] };
      return { ...parsed, manifest, syncedAt: catalog.syncedAt };
    });
    current.years.set(cacheId, source);
  }
  return source;
}
export async function loadExamBank(force = false): Promise<ExamBank> {
  await requireLearningAccess();
  const current = await service();
  if (!current) return { questions: [], reports: [], syncedAt: null, partial: false, error: "Notion 整合尚未設定；原有學習資源不受影響。" };
  let index: ExamIndex;
  try { index = await (force ? current.index.refresh() : current.index.read()); }
  catch (cause) { return { questions: [], reports: [], syncedAt: null, partial: false, error: current.index.error() || notionSyncError(cause) }; }
  const questions: ExamQuestion[] = [], reports: YearReport[] = [], years = new Set<number>();
  // Sequential years share the existing Notion request queue and rate limit.
  // Each year has its own <2MB cache entry; failures never replace another year.
  const started = Date.now();
  for (const descriptor of index.years) {
    if (years.has(descriptor.year) || index.years.filter(d => d.year === descriptor.year).length > 1) {
      if (!years.has(descriptor.year)) reports.push({ year: descriptor.year, title: descriptor.title, pageId: descriptor.id, imported: 0, quarantined: 0, missing: [], issues: [], warnings: [], syncedAt: "", error: "年度頁面重複，為避免穩定題號衝突，整年度暫停匯入。" });
      years.add(descriptor.year); continue;
    }
    years.add(descriptor.year);
    const source = yearSource(current, descriptor, index);
    try {
      if (Date.now() - started > 240000) throw new Error("Exam bank runtime budget exceeded");
      const value = await (force ? source.refresh() : source.read());
      questions.push(...value.questions);
      reports.push({ ...value.report, error: source.error() || (Date.now() - Date.parse(value.syncedAt) > 600000 ? "此年度更新中，暫用上次成功快照。" : undefined) });
    } catch (cause) { reports.push({ year: descriptor.year, title: descriptor.title, pageId: descriptor.id, imported: 0, quarantined: 0, missing: [], issues: [], warnings: [], syncedAt: "", error: source.error() || notionSyncError(cause) }); }
  }
  return { questions, reports, syncedAt: reports.filter(r => r.syncedAt).map(r => r.syncedAt).sort()[0] || index.syncedAt, partial: reports.some(r => !!r.error), error: !index.years.length ? "根頁下尚未找到可辨識的年度頁面。" : current.index.error() };
}
export const getExamBank = cache(() => loadExamBank());
export async function examMediaUrl(year: number, blockId: string) {
  await requireLearningAccess();
  const current = await service(); if (!current) return null;
  const index = await current.index.read(), descriptor = index.years.find(y => y.year === year); if (!descriptor) return null;
  const snapshot = await yearSource(current, descriptor, index).read();
  const asset = snapshot.questions.flatMap(q => q.assets).find(asset => asset.block.media && asset.block.id === notionId(blockId));
  if (!asset || !await verifyNote(asset.pageId, snapshot.manifest, current.request)) return null;
  const known = snapshot.manifest.notes.flatMap(note => note.blocks), seen = new Set<string>();
  let id = asset.block.id, media;
  while (id !== asset.pageId) {
    if (seen.has(id)) return null; seen.add(id);
    const block = known.find(b => b.id === id); if (!block) return null;
    const fresh = await current.request(`/blocks/${id}`), parent = object(fresh.parent);
    if (fresh.archived || fresh.in_trash || notionId(String(parent.page_id || parent.block_id)) !== block.parentId) return null;
    if (id === asset.block.id) media = object(fresh[String(fresh.type)]);
    id = block.parentId;
  }
  const url = safeNoteUrl(object(media?.file).url || object(media?.external).url);
  return url && new URL(url).protocol === "https:" ? url : null;
}
