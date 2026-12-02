import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { DriveResourceBrowser } from "../src/components/learning/drive-resource-browser";
import { ResourcePreview } from "../src/components/learning/resource-preview";
import { DriveReadError, readDriveConfig, scanDriveTree, toDriveResource, verifiedDriveFile, type DriveItem, type DriveTransport } from "../src/lib/learning-drive-api";
import { driveFolderMime, driveShortcutMime, filterDriveResources, formatFileSize, type DriveCatalog } from "../src/lib/learning-drive-model";
import { LearningSync, SyncCooldown, SyncRateLimiter } from "../src/lib/learning-sync";

const root = "root-folder-000", child = "child-folder-000", deep = "deep-folder-000", empty = "empty-folder-000", fileId = "sample-pdf-000", nativeId = "sample-docs-000";
const timestamp = "2026-12-02T00:00:00.000Z";
function folder(id: string, name: string, parent?: string): DriveItem { return { id, name, mimeType: driveFolderMime, parents: parent ? [parent] : [] }; }
function file(id = fileId, parent = root, patch: Partial<DriveItem> = {}): DriveItem { return { id, name: "臨床技能.pdf", mimeType: "application/pdf", parents: [parent], createdTime: timestamp, modifiedTime: timestamp, description: "科內教學", size: "1234567", capabilities: { canDownload: true }, ...patch }; }
function fixture() {
  const items = new Map<string, DriveItem>([
    [root, folder(root, "學習資源")], [child, folder(child, "家庭醫學", root)], [deep, folder(deep, "超音波", child)], [empty, folder(empty, "空分類", root)],
    [fileId, file()], [nativeId, file(nativeId, deep, { name: "腹部筆記", mimeType: "application/vnd.google-apps.document", exportLinks: { "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "https://docs.google.com/document/export?format=docx" } })],
    ["shortcut-file-000", file("shortcut-file-000", root, { mimeType: driveShortcutMime })],
  ]);
  const calls: { path: string; params: Record<string, string> }[] = [];
  const request: DriveTransport = async <T>(path: string, params: Record<string, string>) => {
    calls.push({ path, params });
    if (path.startsWith("files/")) {
      const item = items.get(path.slice(6));
      if (!item) throw new DriveReadError(404);
      return structuredClone(item) as T;
    }
    const parent = params.q.match(/^'([^']+)' in parents and trashed = false$/)?.[1];
    assert.ok(parent, "every list is restricted to a grounded parent");
    const children = [...items.values()].filter(item => item.parents?.includes(parent) && !item.trashed);
    if (parent === root && !params.pageToken) return { files: children.slice(0, 1), nextPageToken: "second-page" } as T;
    return { files: parent === root ? children.slice(1) : children } as T;
  };
  return { items, request, calls };
}

test("Drive catalogue reads every folder/page, preserves metadata and counts descendants without following shortcuts", async () => {
  const { request, calls } = fixture();
  const catalog = await scanDriveTree(root, request);
  assert.equal(catalog.files.length, 2);
  assert.equal(catalog.folders.length, 4);
  assert.equal(catalog.folders.find(folder => folder.id === root)?.count, 2);
  assert.equal(catalog.folders.find(folder => folder.id === child)?.count, 1);
  assert.equal(catalog.folders.find(folder => folder.id === empty)?.count, 0);
  const pdf = catalog.files.find(file => file.id === fileId)!;
  assert.equal(pdf.size, "1234567"); assert.equal(pdf.title, "臨床技能.pdf"); assert.equal(pdf.description, "科內教學");
  assert.equal(pdf.createdAt, timestamp); assert.equal(pdf.updatedAt, timestamp); assert.equal(pdf.mimeType, "application/pdf");
  assert.deepEqual(catalog.files.find(file => file.id === nativeId)?.pathIds, [root, child, deep]);
  assert.ok(calls.some(call => call.params.pageToken === "second-page"));
  assert.ok(calls.filter(call => call.path === "files").every(call => call.params.pageSize === "1000" && call.params.includeItemsFromAllDrives === "true"));
  assert.ok(calls.every(call => !/^(?:POST|PATCH|DELETE)/.test(call.path)));
});

test("empty pages still continue pagination; failed, incomplete and looping listings never become partial catalogues", async () => {
  let lists = 0;
  const request: DriveTransport = async <T>(path: string) => path.startsWith("files/") ? folder(root, "root") as T : (++lists === 1 ? { files: [], nextPageToken: "more" } : { files: [file()] }) as T;
  assert.equal((await scanDriveTree(root, request)).files.length, 1);
  for (const page of [{ files: [], incompleteSearch: true }, { files: [], nextPageToken: "loop" }, {}]) {
    const broken: DriveTransport = async <T>(path: string) => (path.startsWith("files/") ? folder(root, "root") : page) as T;
    await assert.rejects(scanDriveTree(root, broken));
  }
  await assert.rejects(scanDriveTree("bad' in parents", request));
  const wrongRoot: DriveTransport = async <T>() => file() as T;
  await assert.rejects(scanDriveTree(root, wrongRoot));
});

test("Drive renames retain IDs; adds, deletes and moves are reflected by replacing the entire snapshot", async () => {
  const { items, request } = fixture();
  const first = await scanDriveTree(root, request);
  items.set(fileId, file(fileId, child, { name: "重新命名.pdf", modifiedTime: "2026-12-03T00:00:00Z" }));
  items.set("new-xlsx-file-000", file("new-xlsx-file-000", root, { name: "新檔案.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  items.delete(nativeId);
  const next = await scanDriveTree(root, request);
  assert.equal(next.files.find(file => file.id === fileId)?.title, "重新命名.pdf");
  assert.equal(next.files.find(file => file.id === fileId)?.folderId, child);
  assert.ok(next.files.some(file => file.id === "new-xlsx-file-000"));
  assert.ok(!next.files.some(file => file.id === nativeId));
  items.set(fileId, file(fileId, "outside-folder-000"));
  assert.ok(!(await scanDriveTree(root, request)).files.some(file => file.id === fileId));
  assert.equal(first.files.find(file => file.id === fileId)?.title, "臨床技能.pdf");
});

test("arbitrary File IDs never reach Drive; live verification rejects deleted files and ancestors moved outside root", async () => {
  const { items, request, calls } = fixture();
  const catalog = await scanDriveTree(root, request);
  calls.length = 0;
  assert.equal(await verifiedDriveFile("outside-secret-000", catalog, request), null);
  assert.equal(calls.length, 0);
  assert.equal((await verifiedDriveFile(nativeId, catalog, request))?.id, nativeId);
  items.set(deep, folder(deep, "搬走的分類", "outside-folder-000"));
  calls.length = 0;
  assert.equal(await verifiedDriveFile(nativeId, catalog, request), null);
  assert.ok(!calls.some(call => call.path.includes("outside-folder")));
  items.delete(fileId);
  assert.equal(await verifiedDriveFile(fileId, catalog, request), null);
});

test("link-shared Drive viewers can omit parents; live parent queries must still prove every edge", async () => {
  const { items, request } = fixture();
  const withoutParents: DriveTransport = async <T>(path: string, params: Record<string, string>) => {
    const result = structuredClone(await request<Record<string, unknown>>(path, params));
    if (path.startsWith("files/")) delete result.parents;
    else for (const item of result.files as Record<string, unknown>[]) delete item.parents;
    return result as T;
  };
  const catalog = await scanDriveTree(root, withoutParents);
  assert.equal(catalog.files.length, 2);
  assert.equal((await verifiedDriveFile(nativeId, catalog, withoutParents))?.id, nativeId);
  // Metadata remains readable after a folder is moved out, but containment fails.
  items.set(deep, folder(deep, "外部分類", "outside-folder-000"));
  assert.equal(await verifiedDriveFile(nativeId, catalog, withoutParents), null);
  items.set(fileId, file(fileId, "outside-folder-000"));
  assert.equal(await verifiedDriveFile(fileId, catalog, withoutParents), null);
});

test("file types, safe previews, resource keys, native exports and download restrictions are respected", () => {
  const parent = { id: root, name: "root", parentId: null, pathIds: [root], count: 0 };
  for (const [mime, title, format] of [
    ["application/pdf", "檔案.pdf", "PDF"], ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "檔案.pptx", "PPTX"],
    ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "檔案.docx", "DOCX"], ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "檔案.xlsx", "XLSX"],
    ["application/vnd.google-apps.document", "文件", "Google Docs"], ["application/vnd.google-apps.presentation", "簡報", "Google Slides"], ["application/vnd.google-apps.spreadsheet", "表格", "Google Sheets"], ["image/png", "影像.png", "PNG"],
  ]) {
    const value = toDriveResource(file(fileId, root, { name: title, mimeType: mime }), parent);
    assert.equal(value.fileType, format); assert.ok(value.previewUrl?.startsWith("https://"));
  }
  const keyed = toDriveResource(file(fileId, root, { resourceKey: "a&test", webViewLink: "javascript:alert(1)", webContentLink: "https://evil.example/download" }), parent);
  assert.match(keyed.openUrl, /resourcekey=a%26test/); assert.match(keyed.downloadUrl!, /^https:\/\/drive.google.com\//);
  assert.equal(toDriveResource(file(fileId, root, { capabilities: { canDownload: false } }), parent).downloadUrl, null);
  assert.equal(toDriveResource(file(fileId, root, { mimeType: "application/vnd.google-apps.form" }), parent).previewUrl, null);
  assert.equal(formatFileSize("1000000"), "1.0 MB"); assert.equal(formatFileSize("bad"), null);
});

test("learning search covers descriptions and nested categories, with stable format and full-precision date sorting", async () => {
  const catalog = await scanDriveTree(root, fixture().request);
  assert.deepEqual(filterDriveResources(catalog, { query: "超音波 筆記", fileType: "", sort: "updated" }).map(file => file.id), [nativeId]);
  assert.deepEqual(filterDriveResources(catalog, { query: "科內", folderId: child, fileType: "Google Docs", sort: "created" }).map(file => file.id), [nativeId]);
  assert.equal(filterDriveResources(catalog, { query: "missing", fileType: "", sort: "title" }).length, 0);
  catalog.files[0].updatedAt = "2026-12-02T23:59:00Z";
  assert.equal(filterDriveResources(catalog, { query: "", fileType: "", sort: "updated" })[0].id, catalog.files[0].id);
});

test("manual sync coalesces requests, replaces only on success, and retains last good data on errors", async () => {
  const initial = await scanDriveTree(root, fixture().request);
  initial.syncedAt = "2026-12-02T00:00:00Z";
  let stored = initial, requests = 0, shouldFail = true;
  const now = Date.parse("2026-12-02T01:00:00Z");
  const sync = new LearningSync({ read: async () => stored, write: async catalog => { stored = catalog; } }, async () => { requests++; if (shouldFail) throw new Error("provider secret must not escape"); return { ...initial, files: [], syncedAt: new Date(now + 60000).toISOString() }; }, () => now);
  const failed = await sync.refresh(); assert.equal(failed.catalog, initial); assert.ok(failed.error); assert.doesNotMatch(failed.error!, /provider secret/);
  assert.equal(stored, initial); await assert.rejects(sync.refresh(), SyncCooldown); assert.equal(requests, 1);
  shouldFail = false;
  let release!: (catalog: DriveCatalog) => void;
  const coalesced = new LearningSync({ read: async () => stored, write: async catalog => { stored = catalog; } }, () => { requests++; return new Promise(resolve => { release = resolve; }); }, () => now);
  const a = coalesced.refresh(), b = coalesced.refresh();
  await new Promise(resolve => setImmediate(resolve));
  release({ ...initial, files: [], syncedAt: new Date(now).toISOString() });
  assert.deepEqual(await a, await b); assert.equal(stored.files.length, 0); assert.equal(requests, 2);
  await assert.rejects(coalesced.refresh(), SyncCooldown);
});

test("sync limiter expires requests and rejects repeated attempts without unbounded storage", () => {
  let now = 1000000; const limiter = new SyncRateLimiter(() => now);
  assert.ok(limiter.allow("visitor")); assert.equal(limiter.allow("visitor"), false);
  now += 60000; assert.ok(limiter.allow("visitor"));
  for (let i = 0; i < 999; i++) assert.ok(limiter.allow(String(i)));
  assert.equal(limiter.allow("extra"), false);
});

test("configuration accepts only a grounded folder and dedicated server-side service account fields", () => {
  assert.equal(readDriveConfig({}), null);
  assert.equal(readDriveConfig({ GOOGLE_DRIVE_ROOT_FOLDER_ID: "../../bad", GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL: "wrong", GOOGLE_DRIVE_PRIVATE_KEY: "not-a-key" }), null);
  const value = readDriveConfig({ GOOGLE_DRIVE_ROOT_FOLDER_ID: root, GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL: "fixture@unit-test.iam.gserviceaccount.com", GOOGLE_DRIVE_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\\nTEST-ONLY\\n-----END PRIVATE KEY-----" });
  assert.equal(value?.rootId, root); assert.ok(value?.privateKey.includes("\n"));
});

test("resource browser and preview render accessible SSR content with no login, unsafe descriptions or eager iframe", async () => {
  const catalog = await scanDriveTree(root, fixture().request);
  catalog.files[0].title = "<script>bad</script>";
  const router = { refresh() {}, push() {}, replace() {}, back() {}, forward() {}, prefetch: async () => {} } as unknown as AppRouterInstance;
  const html = renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router }, createElement(DriveResourceBrowser, { initial: { catalog, configured: true } })));
  assert.match(html, /同步資源/); assert.match(html, /aria-label="檢視模式"/); assert.match(html, /aria-pressed="true"/); assert.match(html, /最後同步/); assert.match(html, /\/learning\/file\//);
  assert.doesNotMatch(html, /<script>bad|type="password"/);
  const preview = renderToStaticMarkup(createElement(ResourcePreview, { title: "測試檔案", embedUrl: "https://drive.google.com/file/d/test-id/preview", openUrl: "https://drive.google.com/file/d/test-id/view" }));
  assert.doesNotMatch(preview, /<iframe/); assert.match(preview, /外部開啟/);
});
