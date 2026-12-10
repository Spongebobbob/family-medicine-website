import { localReplayEnabled } from "@/lib/exam-chapter-local";
import { NextRequest, NextResponse } from "next/server";
import { loadExamBank } from "@/lib/exam-source";
import { learningCookie, validSession } from "@/lib/learning-session";
import { SyncRateLimiter } from "@/lib/learning-sync";
export const runtime = "nodejs";
export const maxDuration = 300;
const limiter = new SyncRateLimiter();
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
  if (!validSession(request.cookies.get(learningCookie)?.value, process.env.LEARNING_PASSWORD_HASH)) return NextResponse.json({ error: "請先登入學習資源。" }, { status: 401, headers });
  if (localReplayEnabled()) return NextResponse.json({ error: "目前使用本機唯讀題庫。" }, { status: 405, headers });
  const origin = request.headers.get("origin"), host = request.headers.get("host");
  if (!origin || !host || !(origin === `https://${host}` || (!process.env.VERCEL && origin === `http://${host}`))) return NextResponse.json({ error: "無法驗證同步來源。" }, { status: 403, headers });
  if (Number(request.headers.get("content-length") || 0) > 0 || request.nextUrl.search) return NextResponse.json({ error: "題庫同步不接受參數。" }, { status: 400, headers });
  // Next can expose an empty ReadableStream for an otherwise body-less POST.
  // Reject actual bytes without buffering a caller-controlled payload.
  const reader = request.body?.getReader();
  if (reader) {
    let empty = false;
    for (let i = 0; i < 16; i++) {
      const chunk = await reader.read();
      if (chunk.done) { empty = true; break; }
      if (chunk.value.byteLength) break;
    }
    if (!empty) { await reader.cancel(); return NextResponse.json({ error: "題庫同步不接受參數。" }, { status: 400, headers }); }
  }
  const ip = process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for") || "unknown" : "local";
  if (!limiter.allow(ip)) return NextResponse.json({ error: "同步過於頻繁，請稍後再試。" }, { status: 429, headers: { ...headers, "Retry-After": "60" } });
  const bank = await loadExamBank(true);
  return NextResponse.json(bank, { status: bank.questions.length || (!bank.error && !bank.partial) ? 200 : 503, headers });
}
