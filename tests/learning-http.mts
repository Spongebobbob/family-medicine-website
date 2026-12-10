import { spawn } from "node:child_process";
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { createPasswordHash } from "../src/lib/learning-session.ts";
import { examRootId } from "../src/lib/exam-model.ts";

async function server(port: number, env: Record<string, string>, preload = false, authenticate = true) {
  const password = randomBytes(24).toString("hex");
  const child = spawn(process.execPath, [...(preload ? ["--import", pathToFileURL(path.resolve("tests/fixtures/drive-preload.mjs")).href] : []), "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], { env: { ...process.env, LEARNING_PASSWORD_HASH: createPasswordHash(password), ...env }, stdio: "ignore", windowsHide: true });
  const base = `http://127.0.0.1:${port}`;
  let cookie = "";
  const raw = (url: string, init: RequestInit = {}) => fetch(base + url, { redirect: "manual", ...init });
  const request = (url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set("Cookie", cookie);
    return raw(url, { ...init, headers });
  };
  let ready = false;
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null) throw new Error("Test server exited");
    try { if ((await raw("/access/learning/")).status === 200) { ready = true; break; } } catch {}
    await delay(200);
  }
  if (!ready) { child.kill(); throw new Error("Test server not ready"); }
  if (authenticate) {
    const formHtml = await (await raw("/access/learning/")).text();
    assert.match(formHtml, /name="username"/); assert.match(formHtml, /autoComplete="username"|autocomplete="username"/);
    assert.match(formHtml, /name="password"/);
    // Knowing only the correct password must no longer grant a session.
    for (const username of [undefined, "wrong-user", "FMDOC"]) {
      const form = new URLSearchParams({ password });
      if (username !== undefined) form.set("username", username);
      const denied = await raw("/access/learning/session/", { method: "POST", headers: { Origin: env.VERCEL === "1" ? base.replace("http:", "https:") : base }, body: form });
      assert.equal(denied.status, 303); assert.match(denied.headers.get("location")!, /error=password/);
      assert.equal(denied.headers.get("set-cookie"), null);
    }
    const login = await raw("/access/learning/session/", { method: "POST", headers: { Origin: env.VERCEL === "1" ? base.replace("http:", "https:") : base }, body: new URLSearchParams({ username: "fmdoc", password }) });
    if (login.status !== 303 || !login.headers.get("set-cookie")) { child.kill(); throw new Error("Test login failed"); }
    assert.match(login.headers.get("set-cookie")!, /HttpOnly/i);
    assert.match(login.headers.get("set-cookie")!, /SameSite=strict/i);
    cookie = login.headers.get("set-cookie")!.split(";")[0];
  }
  return { base, request, raw, close: async () => { const exited = once(child, "exit"); child.kill(); await exited; } };
}

test("password-protected learning retains Drive setup, noindex, old URLs, request validation and rate limits", async () => {
  const app = await server(3187, { GOOGLE_DRIVE_ROOT_FOLDER_ID: "", GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL: "", GOOGLE_DRIVE_PRIVATE_KEY: "" });
  try {
    for (const url of ["/learning/", "/learning/file/1DR9JHFcvDR4JxV8iYmv2K78LSdH0roSZ/", "/learning/?_rsc", "/learning/notion/42338bef-6531-817e-9346-dde4eadd47e9/"]) {
      const denied = await app.raw(url, { headers: { RSC: "1", "x-middleware-subrequest": "src/proxy" } });
      assert.equal(denied.status, 307); assert.match(denied.headers.get("location")!, /\/access\/learning\//);
      assert.doesNotMatch(await denied.text(), /健檢腹部超音波|drive.google.com/);
    }
    assert.equal((await app.raw("/api/learning/sync/", { method: "POST", headers: { Origin: app.base } })).status, 401);
    assert.equal((await app.raw("/api/learning/notion/media/42338bef-6531-817e-9346-dde4eadd47e9/42338bef-6531-817e-9346-dde4eadd47e9/")).status, 401);
    const wrong = await app.raw("/access/learning/session/", { method: "POST", headers: { Origin: app.base }, body: new URLSearchParams({ username: "fmdoc", password: "incorrect" }) });
    assert.equal(wrong.status, 303); assert.match(wrong.headers.get("location")!, /error=password/); assert.equal(wrong.headers.get("set-cookie"), null);
    const response = await app.request("/learning/"); const html = await response.text();
    assert.equal(response.status, 200); assert.match(html, /學習資源正在設定中/); assert.doesNotMatch(html, /type="password"/);
    assert.match(response.headers.get("cache-control") || "", /no-store/);
    assert.match(response.headers.get("x-robots-tag") || "", /noindex/);
    assert.match(html, /name="robots" content="noindex, nofollow"/);
    const sync = (origin = app.base) => app.request("/api/learning/sync/", { method: "POST", headers: { Origin: origin } });
    assert.equal((await sync("https://evil.example")).status, 403);
    assert.equal((await app.request("/api/learning/sync/")).status, 405);
    assert.equal((await sync()).status, 503);
    const limited = await sync(); assert.equal(limited.status, 429); assert.ok(limited.headers.has("retry-after"));
    assert.equal((await app.request("/learning/file/bad/")).status, 404);
    const old = await app.request("/learning/abdominal-ultrasound-20260827/");
    assert.equal(old.status, 308); assert.match(old.headers.get("location")!, /\/learning\/file\/1DR9JHF/);
    assert.equal((await app.request("/access/learning/")).status, 307);
    assert.doesNotMatch(await (await app.request("/sitemap.xml")).text(), /\/learning\//);
    for (const url of ["/", "/articles/hyperuricemia/", "/tools/egfr/"]) assert.equal((await app.request(url)).status, 200, url);
    const logout = await app.request("/access/learning/session/", { method: "POST", headers: { Origin: app.base }, body: new URLSearchParams({ action: "logout" }) });
    assert.equal(logout.status, 303); assert.match(logout.headers.get("set-cookie")!, /Max-Age=0/);
    assert.equal((await app.raw("/learning/")).status, 307);
  } finally { await app.close(); }
});

test("real Next Data Cache and routes update from a simulated Drive without deployment and preserve snapshots on provider failure", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fmdoc-drive-test-"));
  const fixtureFile = path.join(dir, "drive.json");
  const root = `fixture-root-${Date.now()}`, folder = "fixture-child-000", file = "fixture-file-000";
  const folderMime = "application/vnd.google-apps.folder";
  const state = { offset: 0, fail: false, items: [
    { id: root, name: "測試學習根目錄", mimeType: folderMime, parents: [] as string[] },
    { id: folder, name: "家庭醫學", mimeType: folderMime, parents: [root] },
    { id: file, name: "測試教材原名.pdf", mimeType: "application/pdf", parents: [folder], description: "模擬資料非真實教材", createdTime: "2026-12-01T00:00:00Z", modifiedTime: "2026-12-02T00:00:00Z", capabilities: { canDownload: true } },
  ] };
  const save = () => fs.writeFileSync(fixtureFile, JSON.stringify(state)); save();
  // Ephemeral test-only key is never stored or sent to Google.
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  let app: Awaited<ReturnType<typeof server>> | undefined;
  try {
    app = await server(3188, { FMDOC_TEST_DRIVE_FIXTURE: fixtureFile, GOOGLE_DRIVE_ROOT_FOLDER_ID: root, GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL: "fixture@unit-test.iam.gserviceaccount.com", GOOGLE_DRIVE_PRIVATE_KEY: privateKey }, true);
    const html = await (await app.request("/learning/")).text();
    assert.ok(html.includes("測試教材原名.pdf"), "configured server reads the simulated Drive tree"); assert.match(html, /家庭醫學/); assert.doesNotMatch(html, /fixture-access-token|BEGIN PRIVATE KEY|fixture@unit-test/);
    assert.equal((await app.request(`/learning/folder/${folder}/`)).status, 200);
    const fileHtml = await (await app.request(`/learning/file/${file}/`)).text(); assert.match(fileHtml, /測試教材原名.pdf/);
    // A warmed catalogue must still be inaccessible without a valid session.
    for (const url of ["/learning/", `/learning/file/${file}/`, `/learning/folder/${folder}/`, "/learning/?_rsc"]) {
      const denied = await app.raw(url, { headers: { RSC: "1", "Next-Router-Prefetch": "1" } });
      assert.equal(denied.status, 307); assert.doesNotMatch(await denied.text(), /測試教材原名|模擬資料非真實教材|drive.google.com/);
    }
    assert.equal((await app.raw("/api/learning/sync/", { method: "POST", headers: { Origin: app.base } })).status, 401);
    assert.equal((await app.request("/learning/file/outside-secret-000/")).status, 404);
    const manual = () => app!.request("/api/learning/sync/", { method: "POST", headers: { Origin: app!.base } });
    assert.equal((await manual()).status, 429);
    // Rename and move retain the File ID. Advance the test clock, not wall time.
    state.offset += 610000; state.items[2].name = "測試教材新名稱.pdf"; state.items[2].parents = [root]; save();
    // An expired GET triggers background revalidation. Subsequent requests see it.
    await app.request("/learning/");
    let updated = "";
    for (let i = 0; i < 30; i++) { updated = await (await app.request("/learning/")).text(); if (updated.includes("測試教材新名稱.pdf")) break; await delay(100); }
    assert.ok(updated.includes("測試教材新名稱.pdf"), "600-second expiry revalidates the catalogue");
    assert.match(await (await app.request(`/learning/file/${file}/`)).text(), /測試教材新名稱.pdf/);
    // A manually requested refresh returns new data and publishes it to other routes.
    state.offset += 610000; state.items[2].description = "手動同步後的新說明"; save();
    const refreshed = await manual(); assert.equal(refreshed.status, 200);
    assert.match(await refreshed.text(), /手動同步後的新說明/);
    let published = "";
    for (let i = 0; i < 30; i++) { published = await (await app.request("/learning/")).text(); if (published.includes("手動同步後的新說明")) break; await delay(100); }
    assert.ok(published.includes("手動同步後的新說明"), "other route bundles revalidate the shared snapshot");
    state.offset += 610000; state.fail = true; save();
    const failed = await manual(); assert.equal(failed.status, 502);
    const failureBody = await failed.text(); assert.match(failureBody, /測試教材新名稱.pdf/); assert.match(failureBody, /error/);
    const stale = await (await app.request("/learning/")).text(); assert.match(stale, /測試教材新名稱.pdf/); assert.match(stale, /同步失敗|更新尚未完成/);
    state.offset += 610000; state.fail = false; state.items[2].parents = ["outside-folder-000"]; save();
    // A moved-out file is denied immediately, even before catalogue refresh.
    const moved = await app.request(`/learning/file/${file}/`); assert.equal(moved.status, 404);
    await manual();
    let removed = "";
    for (let i = 0; i < 30; i++) { removed = await (await app.request("/learning/")).text(); if (!removed.includes("測試教材新名稱.pdf")) break; await delay(100); }
    assert.doesNotMatch(removed, /測試教材新名稱.pdf/);
    assert.equal((await app.request(`/learning/file/${file}/`)).status, 404);
    assert.equal((await app.request("/tools/egfr/")).status, 200);
  } finally {
    if (app) await app.close();
    fs.unlinkSync(fixtureFile); fs.rmdirSync(dir);
  }
});

test("missing password configuration fails closed before any Drive data can be read", async () => {
  const app = await server(3189, { LEARNING_PASSWORD_HASH: "", GOOGLE_DRIVE_ROOT_FOLDER_ID: "" }, false, false);
  try {
    const login = await (await app.raw("/access/learning/")).text();
    assert.doesNotMatch(login, /type="password"/);
    assert.equal((await app.raw("/learning/")).status, 307);
    assert.equal((await app.raw("/api/learning/sync/", { method: "POST", headers: { Origin: app.base } })).status, 401);
    assert.equal((await app.raw("/access/learning/session/", { method: "POST", headers: { Origin: app.base }, body: new URLSearchParams({ password: "anything" }) })).status, 503);
  } finally { await app.close(); }
});

test("authenticated Notion pages, descendants and refreshed media coexist with Drive and isolate source failures", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fmdoc-notion-test-")), fixtureFile = path.join(dir, "fixture.json");
  const root = randomUUID(), child = randomUUID(), heading = randomUUID(), image = randomUUID(), outside = randomUUID();
  const text = (value: string) => [{ plain_text: value, annotations: { bold: true } }];
  const page = (id: string, title: string, parent?: string) => ({ id, properties: { title: { type: "title", title: text(title) } }, parent: parent ? { page_id: parent } : { workspace: true }, created_time: "2026-12-01T00:00:00Z", last_edited_time: "2026-12-02T00:00:00Z" });
  const state = { offset: 0, fail: false, notionFail: false, items: [
    { id: "notion-test-drive-root", name: "Drive分類", mimeType: "application/vnd.google-apps.folder" },
    { id: "notion-test-drive-file", name: "並存教材.pdf", parents: ["notion-test-drive-root"], mimeType: "application/pdf", createdTime: "2026-12-01T00:00:00Z", modifiedTime: "2026-12-02T00:00:00Z" },
  ], pages: { [root]: page(root, "指定 Notion 根頁"), [child]: page(child, "子頁醫學筆記", root) }, children: {
    [root]: [{ id: child, type: "child_page", child_page: { title: "子頁醫學筆記" } }],
    [child]: [{ id: heading, type: "heading_1", heading_1: { rich_text: text("完整內文關鍵字") } }, { id: image, type: "image", image: { type: "file", file: { url: "https://example.com/old-signed" } } }],
  }, blocks: { [image]: { id: image, parent: { page_id: child }, type: "image", image: { type: "file", file: { url: "https://example.com/fresh-signed" } } } } };
  const save = () => fs.writeFileSync(fixtureFile, JSON.stringify(state)); save();
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  let app: Awaited<ReturnType<typeof server>> | undefined;
  try {
    app = await server(3190, { FMDOC_TEST_DRIVE_FIXTURE: fixtureFile, GOOGLE_DRIVE_ROOT_FOLDER_ID: "notion-test-drive-root", GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL: "fixture@unit-test.iam.gserviceaccount.com", GOOGLE_DRIVE_PRIVATE_KEY: privateKey, NOTION_API_KEY: "notion-fixture-token-never-real", NOTION_ROOT_PAGE_IDS: root }, true);
    const html = await (await app.request("/learning/")).text();
    assert.match(html, /並存教材.pdf/); assert.match(html, /子頁醫學筆記/); assert.match(html, /完整內文關鍵字/);
    assert.doesNotMatch(html, /notion-fixture-token|old-signed|fresh-signed|BEGIN PRIVATE KEY/);
    const noteUrl = `/learning/notion/${child}/`, mediaUrl = `/api/learning/notion/media/${child}/${image}/`;
    const note = await app.request(noteUrl); assert.equal(note.status, 200); assert.match(note.headers.get("cache-control")!, /private|no-store/);
    const content = await note.text(); assert.match(content, /完整內文關鍵字/); assert.match(content, /筆記目錄/); assert.match(content, /在 Notion 開啟原文/);
    assert.equal((await app.raw(noteUrl)).status, 307); assert.equal((await app.raw(mediaUrl)).status, 401);
    const asset = await app.request(mediaUrl); assert.equal(asset.status, 302); assert.equal(asset.headers.get("location"), "https://example.com/fresh-signed"); assert.match(asset.headers.get("cache-control")!, /no-store/);
    assert.equal((await app.request(`/learning/notion/${outside}/`)).status, 404);
    assert.equal((await app.request(`/api/learning/notion/media/${child}/${outside}/`)).status, 404);
    // A move outside the explicit tree is rejected immediately, before resync.
    state.pages[child].parent = { page_id: outside }; save();
    assert.equal((await app.request(noteUrl)).status, 404); assert.equal((await app.request(mediaUrl)).status, 404);
    state.pages[child].parent = { page_id: root }; state.offset += 610000; state.notionFail = true; save();
    const sync = await app.request("/api/learning/sync/", { method: "POST", headers: { Origin: app.base } });
    assert.equal(sync.status, 200); const result = await sync.json();
    assert.ok(result.catalog, JSON.stringify(result)); assert.ok(result.catalog.files.length); assert.ok(result.notion.catalog, JSON.stringify(result)); assert.ok(result.notion.catalog.notes.length); assert.match(result.notion.error, /失敗/);
    assert.equal((await app.request("/learning/file/notion-test-drive-file/")).status, 200);
    // Recovery replaces stale content, preserving stable page IDs.
    state.offset += 610000; state.notionFail = false; state.pages[child].properties.title.title = text("重新命名子頁"); save();
    await app.request("/api/learning/sync/", { method: "POST", headers: { Origin: app.base } });
    let updated = "";
    for (let i = 0; i < 20; i++) { updated = await (await app.request(noteUrl)).text(); if (updated.includes("重新命名子頁")) break; await delay(100); }
    assert.match(updated, /重新命名子頁/);
  } finally { if (app) await app.close(); fs.unlinkSync(fixtureFile); fs.rmdirSync(dir); }
});

test("exam bank uses the existing login, scoped recursive Notion source, protected media and per-year cache", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fmdoc-exam-test-")), fixtureFile = path.join(dir, "fixture.json");
  const year = randomUUID(), questions = randomUUID(), answers = randomUUID(), textBlock = randomUUID(), image = randomUUID(), outside = randomUUID();
  const rich = (text: string) => [{ plain_text: text, annotations: {} }];
  const page = (id: string, title: string, parent?: string) => ({ id, properties: { title: { type: "title", title: rich(title) } }, parent: parent ? { page_id: parent } : { workspace: true }, created_time: "2026-12-01T00:00:00Z", last_edited_time: "2026-12-03T00:00:00Z" });
  const state = { offset: 0, notionFail: false, items: [], pages: { [examRootId]: page(examRootId, "考古題"), [year]: page(year, "114", examRootId), [questions]: page(questions, "題目", year), [answers]: page(answers, "答案", year) }, children: {
    [examRootId]: [{ id: year, type: "child_page", child_page: { title: "114" } }],
    [year]: [{ id: questions, type: "child_page", child_page: { title: "題目" } }, { id: answers, type: "child_page", child_page: { title: "答案" } }],
    [questions]: [{ id: textBlock, type: "paragraph", paragraph: { rich_text: rich("1. 以下為完全合成的解析測試題目？\n(A)測試甲(B)測試乙(C)測試丙(D)測試丁") } }, { id: image, type: "image", parent: { page_id: questions }, image: { type: "file", file: { url: "https://example.com/expired-test-url" } } }, { id: randomUUID(), type: "paragraph", paragraph: { rich_text: rich("2. 以下為第二個完全合成的測試題目？\n(A)甲(B)乙(C)丙(D)丁\n4. 此題選項缺失，不可進入練習。\n(A)甲(B)乙") } }],
    [answers]: [{ id: randomUUID(), type: "paragraph", paragraph: { rich_text: rich("1.D 2.B 4.A") } }],
  }, blocks: { [image]: { id: image, type: "image", parent: { page_id: questions }, image: { type: "file", file: { url: "https://example.com/newly-refreshed-test-image" } } } } };
  const save = () => fs.writeFileSync(fixtureFile, JSON.stringify(state)); save();
  let app: Awaited<ReturnType<typeof server>> | undefined;
  try {
    app = await server(3191, { FMDOC_TEST_DRIVE_FIXTURE: fixtureFile, GOOGLE_DRIVE_ROOT_FOLDER_ID: "", GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL: "", GOOGLE_DRIVE_PRIVATE_KEY: "", NOTION_API_KEY: `exam-only-fixture-token-${randomUUID()}`, NOTION_ROOT_PAGE_IDS: outside }, true);
    for (const path of ["/learning/exam/", "/learning/exam/?_rsc"]) assert.equal((await app.raw(path, { headers: { RSC: "1" } })).status, 307);
    for (const path of ["/api/learning/exam/chapter/", "/api/learning/exam/", `/api/learning/exam/media/114/${image}/`]) assert.equal((await app.raw(path)).status, 401);
    assert.equal((await app.raw("/api/learning/exam/sync/", { method: "POST", headers: { Origin: app.base } })).status, 401);
    const html = await (await app.request("/learning/exam/")).text();
    assert.match(html, /每日練習/); assert.match(html, /每日練習設定/); assert.match(html, /錯題複習/); assert.doesNotMatch(html, /每日預設 20 題，累積自己的複習節奏|exam-only-fixture-token|測試甲/);
    assert.match(html, /第 21 章 類流感/);
    const chapter = await app.request("/api/learning/exam/chapter/");
    assert.equal(chapter.status, 404);
    assert.match(chapter.headers.get("cache-control") || "", /no-store/);

    const bankResponse = await app.request("/api/learning/exam/"); assert.equal(bankResponse.status, 200);
    assert.match(bankResponse.headers.get("cache-control")!, /no-store/); assert.match(bankResponse.headers.get("x-robots-tag")!, /noindex/);
    const bank = await bankResponse.json(); assert.equal(bank.questions.length, 2); assert.equal(bank.questions[0].source.pageId, questions); assert.deepEqual(bank.questions.map((q: { id: string }) => q.id), ["114-1", "114-2"]);
    assert.equal(bank.reports[0].imported, 2); assert.deepEqual(bank.reports[0].missing, [3]); assert.ok(bank.reports[0].quarantined);
    assert.doesNotMatch(JSON.stringify(bank), /expired-test-url|exam-only-fixture-token/);
    const media = await app.request(`/api/learning/exam/media/114/${image}/`);
    assert.equal(media.status, 302); assert.equal(media.headers.get("location"), "https://example.com/newly-refreshed-test-image");
    assert.equal((await app.request(`/api/learning/exam/media/114/${outside}/`)).status, 404);
    assert.equal((await app.request(`/api/learning/exam/media/115/${image}/`)).status, 404);
    state.blocks[image].parent = { page_id: outside }; save();
    assert.equal((await app.request(`/api/learning/exam/media/114/${image}/`)).status, 404);
    state.blocks[image].parent = { page_id: questions }; save();
    assert.equal((await app.request("/api/learning/exam/sync/", { method: "POST", headers: { Origin: "https://evil.example" } })).status, 403);
    assert.equal((await app.request("/api/learning/exam/sync/?root=outside", { method: "POST", headers: { Origin: app.base } })).status, 400);
    const sync = () => app!.request("/api/learning/exam/sync/", { method: "POST", headers: { Origin: app!.base } });
    assert.equal((await sync()).status, 200); assert.equal((await sync()).status, 429);
    state.offset += 610000; state.notionFail = true; save();
    const stale = await app.request("/api/learning/exam/"); assert.equal(stale.status, 200); assert.equal((await stale.json()).questions.length, 2);
    // A complete empty root after a deletion is published, rather than kept as
    // a successful non-empty bank forever. Personal state is only in the browser.
    state.offset += 610000; state.notionFail = false; state.children[examRootId] = []; save();
    await sync(); let removed;
    for (let i = 0; i < 25; i++) { removed = await (await app.request("/api/learning/exam/")).json(); if (!removed.questions.length) break; await delay(100); }
    assert.equal(removed.questions.length, 0);
    assert.doesNotMatch(await (await app.request("/sitemap.xml")).text(), /\/learning\//);
    assert.equal((await app.request("/tools/egfr/")).status, 200);
  } finally { if (app) await app.close(); fs.unlinkSync(fixtureFile); fs.rmdirSync(dir); }
});

test("chapter data is read at request time only in an authenticated production deployment", async () => {
  const marker = randomUUID();
  const route = "/api/learning/exam/chapter/";
  const payload = JSON.stringify({ chapter_id: "21", title: marker, sections: [], mock: [] });
  for (const [target, value, expected] of [
    ["production", payload, 200], ["preview", payload, 404], ["production", "", 503], ["production", "{", 503],
  ] as const) {
    const site = await server(3198, { VERCEL: "1", VERCEL_ENV: target, FMDOC_CHAPTER_21_JSON: value });
    try {
      assert.equal((await site.raw("/learning/exam/")).status, 307);
      const anonymous = await site.raw(route);
      assert.equal(anonymous.status, 401);
      assert.ok(!(await anonymous.text()).includes(marker));
      const entry = await site.request("/learning/exam/");
      assert.equal(entry.status, 200);
      assert.ok(!(await entry.text()).includes(marker));
      const result = await site.request(route);
      assert.equal(result.status, expected);
      assert.match(result.headers.get("cache-control") || "", /no-store/);
      assert.equal((await result.text()).includes(marker), expected === 200);
    } finally { await site.close(); }
  }
});