import { NextRequest, NextResponse } from "next/server";
import { loadDriveCatalog } from "@/lib/learning-drive";
import { SyncCooldown, SyncRateLimiter } from "@/lib/learning-sync";
import { learningCookie, validSession } from "@/lib/learning-session";

export const runtime = "nodejs";
export const maxDuration = 60;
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
    const state = await loadDriveCatalog(true);
    return NextResponse.json(state, { status: !state.configured ? 503 : state.error ? 502 : 200, headers });
  } catch (error) {
    if (error instanceof SyncCooldown) return NextResponse.json({ error: "最近已同步或嘗試同步，請稍後再試。" }, { status: 429, headers: { ...headers, "Retry-After": String(error.retryAfter) } });
    return NextResponse.json({ error: "同步失敗，畫面中的既有資料已保留。請稍後再試。" }, { status: 502, headers });
  }
}
