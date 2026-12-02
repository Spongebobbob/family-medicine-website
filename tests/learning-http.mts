import { spawn } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import assert from "node:assert/strict";

async function server(port: number, env: Record<string, string>, preload = false) {
  const child = spawn(process.execPath, [...(preload ? ["--import", pathToFileURL(path.resolve("tests/fixtures/drive-preload.mjs")).href] : []), "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], { env: { ...process.env, ...env }, stdio: "ignore", windowsHide: true });
  const base = `http://127.0.0.1:${port}`;
  const request = (url: string, init: RequestInit = {}) => fetch(base + url, { redirect: "manual", ...init });
  let ready = false;
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null) throw new Error("Test server exited");
    try { if ((await request("/learning/")).status === 200) { ready = true; break; } } catch {}
    await delay(200);
  }
  if (!ready) { child.kill(); throw new Error("Test server not ready"); }
  return { base, request, close: async () => { const exited = once(child, "exit"); child.kill(); await exited; } };
}

test("public learning handles missing config, noindex, old URLs, request validation and rate limits without affecting public pages", async () => {
  const app = await server(3187, { GOOGLE_DRIVE_ROOT_FOLDER_ID: "", GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL: "", GOOGLE_DRIVE_PRIVATE_KEY: "" });
  try {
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
    assert.equal((await app.request("/access/learning/")).status, 308);
    assert.doesNotMatch(await (await app.request("/sitemap.xml")).text(), /\/learning\//);
    for (const url of ["/", "/articles/hyperuricemia/", "/tools/egfr/"]) assert.equal((await app.request(url)).status, 200, url);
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
