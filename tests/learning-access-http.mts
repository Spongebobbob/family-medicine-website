import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createPasswordHash } from "../src/lib/learning-session.ts";

test("learning access protects HTML, RSC and metadata; login/logout leave public pages available", async () => {
  const password = randomBytes(24).toString("hex");
  const base = "http://127.0.0.1:3187";
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3187"], {
    env: { ...process.env, LEARNING_PASSWORD_HASH: createPasswordHash(password) }, stdio: "ignore", windowsHide: true,
  });
  const request = (url: string, init: RequestInit = {}) => fetch(base + url, { redirect: "manual", ...init });
  const post = (body: URLSearchParams, extra: Record<string, string> = {}) => request("/access/learning/session/", { method: "POST", headers: { Origin: base, ...extra }, body });
  try {
    let ready = false;
    for (let i = 0; i < 150; i++) {
      if (child.exitCode !== null) throw new Error("Test server exited");
      try { if ((await request("/access/learning/")).status === 200) { ready = true; break; } } catch {}
      await delay(200);
    }
    assert.ok(ready, "test server ready");
    for (const url of ["/learning/", "/learning/abdominal-ultrasound-20260827/", "/learning.rsc", "/learning/abdominal-ultrasound-20260827/index.txt"]) {
      for (const headers of [{}, { RSC: "1", "Next-Router-Prefetch": "1" }, { "x-middleware-subrequest": "src/proxy" }]) {
        const response = await request(url, { headers });
        assert.ok([303, 307, 308].includes(response.status), url);
        // A slash canonical redirect may precede the proxy; follow it once.
        const location = new URL(response.headers.get("location")!, base);
        const final = location.pathname.startsWith("/access/") ? response : await request(location.pathname, { headers });
        assert.match(final.headers.get("location") || "", /\/access\/learning\//, url);
        assert.doesNotMatch(await final.text(), /1DR9JHF|健檢腹部超音波/);
      }
    }
    const login = await request("/access/learning/");
    const html = await login.text();
    assert.match(html, /type="password"/);
    assert.doesNotMatch(html, /1DR9JHF|健檢腹部超音波/);
    assert.match(login.headers.get("cache-control") || "", /no-store/);
    const denied = await post(new URLSearchParams({ password: "incorrect" }));
    assert.equal(denied.status, 303);
    assert.match(denied.headers.get("location")!, /error=password/);
    assert.equal(denied.headers.get("set-cookie"), null);
    assert.equal((await post(new URLSearchParams({ password }), { Origin: "https://example.com" })).status, 403);
    assert.equal((await post(new URLSearchParams({ password: "x".repeat(3000) }))).status, 413);
    const granted = await post(new URLSearchParams({ password, next: "//example.com" }));
    assert.equal(granted.status, 303);
    assert.equal(new URL(granted.headers.get("location")!).pathname, "/learning/");
    const cookieHeader = granted.headers.get("set-cookie")!;
    assert.match(cookieHeader, /HttpOnly/i);
    assert.match(cookieHeader, /SameSite=strict/i);
    assert.doesNotMatch(cookieHeader, new RegExp(password));
    const cookie = cookieHeader.split(";")[0];
    for (const url of ["/learning/", "/learning/abdominal-ultrasound-20260827/"]) {
      const response = await request(url, { headers: { Cookie: cookie } });
      assert.equal(response.status, 200);
      assert.match(await response.text(), /健檢腹部超音波/);
      assert.match(response.headers.get("cache-control") || "", /no-store/);
    }
    const rsc = await request("/learning/?_rsc", { headers: { Cookie: cookie, RSC: "1" } });
    assert.equal(rsc.status, 200, `RSC location: ${rsc.headers.get("location")}`);
    assert.match(rsc.headers.get("cache-control") || "", /no-store/);
    const tampered = await request("/learning/", { headers: { Cookie: cookie + "tampered" } });
    assert.equal(tampered.status, 307);
    const logout = await post(new URLSearchParams({ action: "logout" }), { Cookie: cookie });
    assert.equal(logout.status, 303);
    assert.match(logout.headers.get("set-cookie")!, /Max-Age=0/);
    assert.equal((await request("/learning/")).status, 307);
    for (const url of ["/", "/articles/hyperuricemia/", "/tools/egfr/"]) assert.equal((await request(url)).status, 200, url);
    assert.equal((await request("/learning/not-a-resource/", { headers: { Cookie: cookie } })).status, 404);
    assert.match(await (await request("/robots.txt")).text(), /Disallow: \/learning/);
    assert.doesNotMatch(await (await request("/sitemap.xml")).text(), /\/learning\//);
    // No private catalogue is in public JS or prerendered HTML/RSC files.
    function inspect(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) inspect(file);
        else if (/\.(js|html|rsc)$/.test(file)) assert.doesNotMatch(fs.readFileSync(file, "utf8"), /1DR9JHFcvDR4JxV8iYmv2K78LSdH0roSZ/, file);
      }
    }
    inspect(".next/static");
    // Server JS legitimately contains metadata; inspect only static page payloads here.
    for (const file of fs.readdirSync(".next/server/app", { recursive: true }) as string[]) {
      if (/\.(html|rsc)$/.test(file)) assert.doesNotMatch(fs.readFileSync(path.join(".next/server/app", file), "utf8"), /1DR9JHFcvDR4JxV8iYmv2K78LSdH0roSZ/, file);
    }
    for (let i = 0; i < 9; i++) await post(new URLSearchParams({ password: "incorrect" }));
    const throttled = await post(new URLSearchParams({ password }));
    assert.match(throttled.headers.get("location")!, /error=limited/);
    assert.equal(throttled.headers.get("set-cookie"), null);
  } finally {
    const exited = once(child, "exit");
    child.kill();
    await exited;
  }
});

test("missing server secret closes learning access", async () => {
  const base = "http://127.0.0.1:3188";
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3188"], {
    env: { ...process.env, LEARNING_PASSWORD_HASH: "" }, stdio: "ignore", windowsHide: true,
  });
  try {
    let response: Response | undefined;
    for (let i = 0; i < 150; i++) {
      if (child.exitCode !== null) throw new Error("Test server exited");
      try { response = await fetch(base + "/access/learning/"); break; } catch {}
      await delay(200);
    }
    assert.ok(response);
    const html = await response.text();
    assert.doesNotMatch(html, /type="password"|1DR9JHF/);
    assert.equal((await fetch(base + "/learning/", { redirect: "manual" })).status, 307);
    const login = await fetch(base + "/access/learning/session/", { method: "POST", headers: { Origin: base }, body: new URLSearchParams({ password: "anything" }), redirect: "manual" });
    assert.equal(login.status, 503);
    assert.equal(login.headers.get("set-cookie"), null);
  } finally {
    const exited = once(child, "exit"); child.kill(); await exited;
  }
});
