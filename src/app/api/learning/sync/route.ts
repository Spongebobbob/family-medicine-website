import { NextRequest, NextResponse } from "next/server";
import { loadNotionCatalog } from "@/lib/learning-notion";
import { loadDriveCatalog } from "@/lib/learning-drive";
import { SyncCooldown, SyncRateLimiter } from "@/lib/learning-sync";
import { learningCookie, validSession } from "@/lib/learning-session";

export const runtime = "nodejs";
export const maxDuration = 300;
const limiter = new SyncRateLimiter();
const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };
export async function POST(request: NextRequest) {
  if (!validSession(request.cookies.get(learningCookie)?.value, process.env.LEARNING_PASSWORD_HASH)) return NextResponse.json({ error: "請先登入學習資源。" }, { status: 401, headers });
  const origin = request.headers.get("origin"), host = request.headers.get("host");
  if (!origin || !host || !(origin === `https://${host}` || (!process.env.VERCEL && origin === `http://${host}`))) return NextResponse.json({ error: "無法驗證同步請求來源。" }, { status: 403, headers });
  if (request.headers.get("content-length") && Number(request.headers.get("content-length")) > 0) return NextResponse.json({ error: "同步不接受參數。" }, { status: 400, headers });
  const ip = process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for") || "unknown" : "local";
  if (!limiter.allow(ip)) return NextResponse.json({ error: "同步過於頻繁，請稍後再試。" }, { status: 429, headers: { ...headers, "Retry-After": "60" } });
  try {
    const [driveResult, notionResult] = await Promise.allSettled([loadDriveCatalog(true), loadNotionCatalog(true)]);
    const notion = notionResult.status === "fulfilled" ? notionResult.value : { catalog: null, configured: true, error: "Notion 同步失敗，請稍後再試。" };
    if (!notion.configured && driveResult.status === "rejected") throw driveResult.reason;
    // SWR may finish a refresh while the other source is still synchronizing.
    // A source-local cooldown must not discard its now-fresh complete snapshot.
    const state = driveResult.status === "fulfilled" ? driveResult.value : driveResult.reason instanceof SyncCooldown ? await loadDriveCatalog() : { ...await loadDriveCatalog(), error: "Google Drive 同步失敗，請稍後再試。" };
    if (!notion.configured) return NextResponse.json({ ...state, notion }, { status: !state.configured ? 503 : state.error ? 502 : 200, headers });
    const available = !!state.catalog || !!notion.catalog;
    return NextResponse.json({ ...state, notion }, { status: available ? 200 : !state.configured && !notion.configured ? 503 : 502, headers });
  } catch (error) {
    if (error instanceof SyncCooldown) return NextResponse.json({ error: "最近已同步或嘗試同步，請稍後再試。" }, { status: 429, headers: { ...headers, "Retry-After": String(error.retryAfter) } });
    return NextResponse.json({ error: "同步失敗，畫面中的既有資料已保留。請稍後再試。" }, { status: 502, headers });
  }
}
