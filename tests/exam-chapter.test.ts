import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { NextRequest } from "next/server";
import { GET } from "../src/app/api/learning/exam/chapter/route";
import { createSession, learningCookie } from "../src/lib/learning-session";
import { example } from "../src/lib/exam-chapter";

test("chapter mount requires a learning session and development opt-in", async () => {
  const home = await mkdtemp(join(tmpdir(), "exam-chapter-"));
  const keys = ["NODE_ENV", "USERPROFILE", "HOME", "LEARNING_PASSWORD_HASH", "FMDOC_LOCAL_CHAPTER", "VERCEL", "VERCEL_ENV", "FMDOC_CHAPTER_21_JSON"];
  const previous = keys.map(key => process.env[key]);
  const hash = "1".repeat(64) + ":" + "2".repeat(64);
  const request = (signed: boolean) => GET(new NextRequest("http://localhost/api/learning/exam/chapter/", {
    headers: signed ? { cookie: learningCookie + "=" + createSession(hash) } : {},
  }));
  try {
    delete process.env.VERCEL;
    Object.assign(process.env, { NODE_ENV: "development", USERPROFILE: home, HOME: home, LEARNING_PASSWORD_HASH: hash, FMDOC_LOCAL_CHAPTER: "1" });
    assert.equal((await request(false)).status, 401);
    assert.equal((await request(true)).status, 422);
    const dir = join(home, ".fmdoc-private");
    await mkdir(dir);
    const file = join(dir, "chapter-21.json");
    await writeFile(file, JSON.stringify({ ...example, title: "合成本機稿", local_bank: { questions: [] } }));
    assert.equal((await (await request(true)).json()).title, "合成本機稿");
    assert.equal((await request(false)).status, 401);
    assert.equal((await (await request(true)).json()).local_bank, undefined);
    const sentinel = "synthetic-" + Date.now();
    Object.assign(process.env, { VERCEL: "1", VERCEL_ENV: "production", FMDOC_CHAPTER_21_JSON: JSON.stringify({ ...example, title: sentinel }) });
    assert.equal((await request(true)).status, 404);
    Object.assign(process.env, { NODE_ENV: "production", VERCEL_ENV: "preview" });
    assert.equal((await request(true)).status, 404);
    process.env.VERCEL_ENV = "production";
    assert.equal((await request(false)).status, 401);
    const allowed = await request(true);
    assert.equal((await allowed.json()).title, sentinel);
    assert.match(allowed.headers.get("cache-control")!, /no-store/);
    for (const raw of ["", "{", "null", "{}", JSON.stringify({ ...example, local_bank: {} })]) {
      process.env.FMDOC_CHAPTER_21_JSON = raw;
      assert.equal((await request(true)).status, 503);
    }
    delete process.env.VERCEL;
    Object.assign(process.env, { NODE_ENV: "production" });
    assert.equal((await request(true)).status, 404);
  } finally {
    keys.forEach((key, i) => { if (previous[i] === undefined) delete process.env[key]; else process.env[key] = previous[i]; });
    await rm(home, { recursive: true, force: true });
  }
});
