import { flatBlocks, notionId, safeNoteUrl, type NoteBlock, type NotionCatalog, type RichText } from "./learning-notion-model";

type Obj = Record<string, unknown>;
export const object = (value: unknown): Obj => value && typeof value === "object" ? value as Obj : {};
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
export type NotionRequest = (path: string) => Promise<Obj>;
/** Keep provider response bodies, headers and credentials out of diagnostics. */
export class NotionApiError extends Error {
  constructor(public status: number) { super(`Notion API HTTP ${status}`); }
}
export function notionSyncError(error: unknown) {
  if (error instanceof NotionApiError) {
    if (error.status === 401) return "Notion 同步失敗（API 401）：Token 無效或已過期，請確認 Vercel 的 NOTION_API_KEY。";
    if (error.status === 403) return "Notion 同步失敗（API 403）：連線沒有讀取權限，請確認 Read content 與頁面 Connections。";
    if (error.status === 404) return "Notion 同步失敗（API 404）：指定頁面無法讀取，請確認根頁及子頁已授權給這個 Integration，且 Page ID 正確。";
    if (error.status === 400) return "Notion 同步失敗（API 400）：請求格式或 API 版本未被接受，需檢查伺服器整合設定。";
    if (error.status === 429 || error.status === 529) return "Notion API 暫時限流，請稍後再試。";
  }
  return "Notion 同步失敗，請稍後再試；已有的成功快照會保留。";
}
export function readNotionConfig(env: Record<string, string | undefined>) {
  const token = env.NOTION_API_KEY?.trim();
  if (!token || !env.NOTION_ROOT_PAGE_IDS) return null;
  const roots = [...new Set(env.NOTION_ROOT_PAGE_IDS.split(/[,\s]+/).filter(Boolean).map(notionId))];
  if (!roots.length || roots.some(id => !id)) return null;
  return { token, roots: roots as string[] };
}
export function createNotionRequest(token: string, fetcher: typeof fetch = fetch, wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))) : NotionRequest {
  let last = 0, tail: Promise<unknown> = Promise.resolve();
  const run = async (path: string) => {
    if (!/^\/(?:pages|blocks)\/[a-f0-9-]{36}(?:\/children\?page_size=100(?:&start_cursor=[^&]*)?)?$/.test(path)) throw new Error("Invalid Notion endpoint");
    for (let attempt = 0; attempt < 4; attempt++) {
      await wait(Math.max(0, last + 350 - Date.now())); last = Date.now();
      let response: Response;
      try { response = await fetcher(`https://api.notion.com/v1${path}`, { headers: { Authorization: `Bearer ${token}`, "Notion-Version": "2026-12-01" }, cache: "no-store", signal: AbortSignal.timeout(15000), redirect: "error" }); }
      catch { if (attempt === 3) throw new Error("Notion network failure"); await wait(500 * 2 ** attempt); continue; }
      if (response.ok) return object(await response.json());
      const body = object(await response.json().catch(() => ({})));
      if (![429, 500, 502, 503, 504, 529].includes(response.status) || object(body.additional_data).rate_limit_reason === "public_api_request_blocked" || attempt === 3) throw new NotionApiError(response.status);
      const seconds = Number(response.headers.get("retry-after"));
      // Respect a long provider cooldown by failing this snapshot, never retry early.
      if (seconds > 30) throw new Error("Notion provider cooldown");
      await wait(seconds > 0 ? seconds * 1000 : 500 * 2 ** attempt + Math.floor(Math.random() * 200));
    }
    throw new Error("Notion retry exhausted");
  };
  return path => {
    const work = tail.then(() => run(path));
    tail = work.catch(() => undefined);
    return work;
  };
}
export function rich(value: unknown): RichText[] {
  return array(value).map(item => { const text = object(item), eq = object(text.equation).expression; return { text: String(text.plain_text ?? object(text.text).content ?? eq ?? ""), href: safeNoteUrl(text.href ?? object(object(text.text).link).url), equation: typeof eq === "string" ? eq : undefined, annotations: object(text.annotations) }; });
}
export async function children(id: string, request: NotionRequest) {
  const results: Obj[] = [], cursors = new Set<string>(); let cursor = "";
  do {
    const data = await request(`/blocks/${id}/children?page_size=100${cursor ? `&start_cursor=${encodeURIComponent(cursor)}` : ""}`);
    results.push(...array(data.results).map(object));
    if (!data.has_more) break;
    cursor = String(data.next_cursor || "");
    if (!cursor || cursors.has(cursor)) throw new Error("Invalid Notion pagination");
    cursors.add(cursor);
  } while (true);
  return results;
}
export async function scanNotion(roots: string[], request: NotionRequest): Promise<NotionCatalog> {
  const notes: NotionCatalog["notes"] = [], seen = new Set<string>(), started = Date.now();
  const pages = roots.map(id => ({ id, parentId: null as string | null, path: [] as string[] }));
  // Iterative traversal: hierarchy depth has no fixed cutoff. Publish only a complete snapshot.
  for (let p = 0; p < pages.length; p++) {
    const task = pages[p]; if (seen.has(task.id)) continue; seen.add(task.id);
    const page = await request(`/pages/${task.id}`);
    if (page.archived || page.in_trash) continue;
    const properties = Object.values(object(page.properties)).map(object), title = properties.find(prop => prop.type === "title");
    const note = { id: task.id, parentId: task.parentId, pathIds: [...task.path, task.id], title: rich(title?.title).map(part => part.text).join("") || "未命名筆記", createdAt: String(page.created_time), updatedAt: String(page.last_edited_time), blocks: [] as NoteBlock[], searchText: "" };
    const queue = [{ id: task.id, target: note.blocks }];
    for (let i = 0; i < queue.length; i++) {
      if (Date.now() - started > 240000) throw new Error("Notion traversal exceeded runtime budget");
      const { id, target } = queue[i];
      for (const raw of await children(id, request)) {
        if (raw.archived || raw.in_trash) continue;
        const blockId = notionId(String(raw.id)); if (!blockId) throw new Error("Invalid block ID");
        const type = String(raw.type), data = object(raw[type]);
        const block: NoteBlock = { id: blockId, parentId: id, type, text: rich(data.rich_text), children: [], caption: rich(data.caption), url: safeNoteUrl(data.url), color: typeof data.color === "string" ? data.color : undefined };
        if (type === "child_page") { block.childTitle = String(data.title || "未命名筆記"); pages.push({ id: blockId, parentId: task.id, path: note.pathIds }); }
        if (type === "table_row") block.cells = array(data.cells).map(rich);
        if (type === "table") { block.headerRow = !!data.has_column_header; block.headerColumn = !!data.has_row_header; }
        if (type === "equation") block.expression = String(data.expression || "");
        if (type === "code") block.language = String(data.language || "");
        if (type === "to_do") block.checked = !!data.checked;
        if (/^heading_[123]$/.test(type)) block.toggleable = !!data.is_toggleable;
        if (["image", "file", "pdf", "video", "audio"].includes(type)) block.media = true;
        target.push(block);
        // A synced block may reference content outside the explicitly granted tree.
        // Never follow that reference; renderer provides a visible original link.
        if (raw.has_children && type !== "child_page" && type !== "synced_block") queue.push({ id: blockId, target: block.children });
      }
    }
    note.searchText = flatBlocks(note.blocks).flatMap(block => [block.text.map(t => t.text).join(""), ...(block.cells || []).map(cell => cell.map(t => t.text).join("")), (block.caption || []).map(t => t.text).join(""), block.expression || "", block.childTitle || ""]).join("\n");
    notes.push(note);
  }
  return { roots, notes, syncedAt: new Date().toISOString() };
}
export async function verifyNote(id: string, catalog: NotionCatalog, request: NotionRequest) {
  const note = catalog.notes.find(note => note.id === notionId(id)); if (!note) return null;
  const allowedPages = new Set(catalog.notes.map(page => page.id));
  const allowedBlocks = new Set(catalog.notes.flatMap(page => flatBlocks(page.blocks).map(block => block.id)));
  let current = note.id; const seen = new Set<string>();
  while (!seen.has(current)) {
    seen.add(current);
    const data = await request(`/${allowedPages.has(current) ? "pages" : "blocks"}/${current}`);
    if (data.archived || data.in_trash) return null;
    if (catalog.roots.includes(current)) return note;
    const parent = object(data.parent), next = notionId(String(parent.page_id || parent.block_id || ""));
    if (!next || (!allowedPages.has(next) && !allowedBlocks.has(next))) return null;
    current = next;
  }
  return null;
}
