export type RichText = { text: string; href?: string; equation?: string; annotations: { bold?: boolean; italic?: boolean; underline?: boolean; strikethrough?: boolean; code?: boolean; color?: string } };
export type NoteBlock = { id: string; parentId: string; type: string; text: RichText[]; children: NoteBlock[]; cells?: RichText[][]; url?: string; caption?: RichText[]; language?: string; checked?: boolean; color?: string; headerRow?: boolean; headerColumn?: boolean; media?: boolean; expression?: string; childTitle?: string; toggleable?: boolean };
export type NotionNote = { id: string; parentId: string | null; pathIds: string[]; title: string; createdAt: string; updatedAt: string; blocks: NoteBlock[]; searchText: string };
export type NotionCatalog = { roots: string[]; notes: NotionNote[]; syncedAt: string };
export type NotionState = { catalog: NotionCatalog | null; configured: boolean; error?: string };
export function notionId(value: string): string | null {
  const compact = value.replaceAll("-", "").toLowerCase();
  return /^[a-f0-9]{32}$/.test(compact) ? compact.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5") : null;
}
export function safeNoteUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  try { const url = new URL(value); if (["https:", "http:", "mailto:"].includes(url.protocol)) return url.href; } catch {}
}
export const noteHref = (id: string) => `/learning/notion/${id}/`;
export const originalNote = (id: string) => `https://www.notion.so/${id.replaceAll("-", "")}`;
export function flatBlocks(blocks: NoteBlock[]): NoteBlock[] {
  const result: NoteBlock[] = [], queue = [...blocks].reverse();
  while (queue.length) { const block = queue.pop()!; result.push(block); queue.push(...[...block.children].reverse()); }
  return result;
}
