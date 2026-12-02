import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createNotionRequest, readNotionConfig, rich, scanNotion, verifyNote, NotionApiError, notionSyncError, type NotionRequest } from "../src/lib/learning-notion-api";
import { flatBlocks, notionId, type NoteBlock } from "../src/lib/learning-notion-model";
import { learningResults } from "../src/lib/learning-resources";
import { NotionContent, NotionToc } from "../src/components/learning/notion-content";

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const rt = (text: string) => [{ plain_text: text, annotations: { bold: true, italic: true, underline: true, color: "red" } }];
const page = (n: number, parent: number | null = null) => ({ id: id(n), properties: { title: { type: "title", title: rt(`筆記 ${n}`) } }, created_time: "2026-12-01T00:00:00Z", last_edited_time: "2026-12-02T00:00:00Z", parent: parent ? { page_id: id(parent) } : { workspace: true } });
const block = (n: number, type: string, data: object, has_children = false) => ({ id: id(n), type, [type]: data, has_children });

test("Notion diagnostics classify authorization failures without provider bodies or credentials", async () => {
  for (const status of [400, 401, 403, 404]) {
    let attempts = 0;
    const read = createNotionRequest("secret-test-token", async () => { attempts++; return Response.json({ message: "sensitive-provider-body secret-test-token", code: "private" }, { status }); }, async () => {});
    await assert.rejects(read(`/pages/${id(1)}`), error => {
      assert.ok(error instanceof NotionApiError);
      assert.equal(error.status, status);
      assert.match(notionSyncError(error), new RegExp(String(status)));
      assert.doesNotMatch(String(error) + notionSyncError(error) + JSON.stringify(error), /secret-test-token|sensitive-provider-body/);
      return true;
    });
    assert.equal(attempts, 1);
  }
  assert.doesNotMatch(notionSyncError(new Error("secret-provider-body")), /secret-provider-body/);
});

test("Notion follows only configured child pages and paginates nested blocks in source order", async () => {
  const requests: string[] = [];
  const read: NotionRequest = async path => {
    requests.push(path);
    if (path === `/pages/${id(1)}`) return page(1);
    if (path === `/pages/${id(2)}`) return page(2, 1);
    if (path.startsWith(`/blocks/${id(1)}/children`)) return path.includes("start_cursor") ? { results: [block(2, "child_page", { title: "子頁" })] } : { results: [block(3, "toggle", { rich_text: rt("原始標題") }, true)], has_more: true, next_cursor: "cursor" };
    if (path.startsWith(`/blocks/${id(3)}/children`)) return { results: [block(4, "paragraph", { rich_text: rt("只存在內文的關鍵字") }), block(5, "image", { type: "file", file: { url: "https://example.com/temporary-secret" } })] };
    if (path.startsWith(`/blocks/${id(2)}/children`)) return { results: [block(6, "synced_block", { synced_from: { block_id: id(99) } }, true)] };
    throw new Error("Unexpected scope");
  };
  const catalog = await scanNotion([id(1)], read);
  assert.equal(catalog.notes.length, 2);
  assert.deepEqual(catalog.notes[1].pathIds, [id(1), id(2)]);
  assert.deepEqual(catalog.notes[0].blocks.map(b => b.id), [id(3), id(2)]);
  assert.equal(flatBlocks(catalog.notes[0].blocks).length, 4);
  assert.doesNotMatch(JSON.stringify(catalog), /temporary-secret/);
  assert.ok(!requests.some(path => path.includes(id(99))));
  assert.equal(learningResults(null, catalog, { source: "all", query: "只存在內文", sort: "updated", fileType: "" })[0].id, id(1));
  assert.equal(learningResults(null, catalog, { source: "drive", query: "", sort: "updated", fileType: "" }).length, 0);
  assert.equal(learningResults(null, catalog, { source: "notion", category: `notion:${id(2)}`, query: "", sort: "title", fileType: "Notion" }).length, 1);
});

test("Notion scope rejects arbitrary IDs without API calls and moved-out descendants", async () => {
  const catalog = { roots: [id(1)], syncedAt: new Date().toISOString(), notes: [{ id: id(2), parentId: id(1), pathIds: [id(1), id(2)], title: "test", blocks: [], searchText: "", createdAt: "", updatedAt: "" }] };
  let count = 0;
  const request: NotionRequest = async () => { count++; return { ...page(2), parent: { page_id: id(99) } }; };
  assert.equal(await verifyNote(id(99), catalog, request), null); assert.equal(count, 0);
  assert.equal(await verifyNote(id(2), catalog, request), null); assert.equal(count, 1);
});

test("Notion retries rate limits and network faults, respects long cooldown and never sends writes", async () => {
  let count = 0; const waits: number[] = [];
  const fetcher: typeof fetch = async (url, options) => {
    assert.match(String(url), /^https:\/\/api.notion.com\/v1\/pages\//);
    assert.equal(options?.method, undefined);
    assert.equal((options?.headers as Record<string, string>)["Notion-Version"], "2026-12-01");
    if (++count === 1) throw new Error("network");
    if (count === 2) return Response.json({}, { status: 429, headers: { "Retry-After": "2" } });
    return Response.json(page(1));
  };
  await createNotionRequest("test-only", fetcher, async ms => { waits.push(ms); })(`/pages/${id(1)}`);
  assert.equal(count, 3); assert.ok(waits.includes(2000));
  await assert.rejects(createNotionRequest("test-only", async () => Response.json({}, { status: 429, headers: { "Retry-After": "60" } }), async () => {})(`/pages/${id(1)}`));
  await assert.rejects(createNotionRequest("test-only", fetcher)("/search"));
});

test("Notion roots normalize multiple IDs and rich text rejects executable links", () => {
  assert.equal(notionId("not-a-page"), null);
  assert.equal(readNotionConfig({ NOTION_API_KEY: "test", NOTION_ROOT_PAGE_IDS: "invalid" }), null);
  assert.deepEqual(readNotionConfig({ NOTION_API_KEY: "test", NOTION_ROOT_PAGE_IDS: `${id(1)},${id(2).replaceAll("-", "")}` })?.roots, [id(1), id(2)]);
  assert.equal(rich([{ plain_text: "hello", href: "javascript:alert(1)" }])[0].href, undefined);
});

test("native notes preserve rich text, lists, toggle, table, equations and explicit unsupported fallback", () => {
  const b = (n: number, type: string, text: string, extra: Partial<NoteBlock> = {}): NoteBlock => ({ id: id(n), parentId: id(1), type, text: rich(rt(text)), children: [], ...extra });
  const blocks = [b(3, "heading_1", "標題"), b(4, "numbered_list_item", "甲"), b(5, "numbered_list_item", "乙"), b(6, "toggle", "進階", { children: [b(7, "paragraph", "<script>未改寫</script>")] }), b(8, "table", "", { headerRow: true, children: [b(9, "table_row", "", { cells: [rich(rt("欄位"))] })] }), b(10, "equation", "", { expression: "x^2" }), b(11, "unknown_new_type", "保留內容"), b(12, "image", "", { media: true })];
  const html = renderToStaticMarkup(createElement(NotionContent, { blocks, pageId: id(1), pageIds: [id(1)] }));
  assert.match(html, /<strong><|<em>/); assert.match(html, /<u>/); assert.match(html, /notion-red/);
  assert.equal((html.match(/<ol>/g) || []).length, 1); assert.match(html, /<details/); assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<th scope="col">/); assert.match(html, /<math/); assert.match(html, /unknown_new_type/); assert.match(html, /保留內容/);
  assert.match(html, /\/api\/learning\/notion\/media\//); assert.doesNotMatch(html, /<script>/);
  assert.match(renderToStaticMarkup(createElement(NotionToc, { blocks })), new RegExp(`#block-${id(3)}`));
});

test("deleted, renamed and newly added pages are reflected by a fresh complete scan", async () => {
  let version = 0;
  const request: NotionRequest = async path => path.startsWith("/pages/") ? { ...page(1), properties: { title: { type: "title", title: rt(version ? "新名稱" : "舊名稱") } } } : { results: version ? [block(4, "paragraph", { rich_text: rt("新內容") })] : [block(3, "paragraph", { rich_text: rt("舊內容") })] };
  const first = await scanNotion([id(1)], request); version++;
  const second = await scanNotion([id(1)], request);
  assert.equal(first.notes[0].title, "舊名稱"); assert.equal(second.notes[0].title, "新名稱");
  assert.doesNotMatch(JSON.stringify(second), /舊內容/); assert.equal(second.notes[0].blocks[0].id, id(4));
});
