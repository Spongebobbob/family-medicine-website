import { NextRequest, NextResponse } from "next/server";
import { accessConfigured, checkPassword, createSession, learningCookie, learningUsername, safeLearningPath, sessionSeconds } from "@/lib/learning-session";

export const runtime = "nodejs";
const attempts = new Map<string, { count: number; until: number }>();

function limited(key: string) {
  const now = Date.now();
  for (const [ip, entry] of attempts) if (entry.until <= now) attempts.delete(ip);
  const entry = attempts.get(key);
  if (entry) { entry.count++; return entry.count > 8; }
  // Bounded, best-effort per-instance throttling. Not a distributed rate limiter.
  if (attempts.size >= 500) return true;
  attempts.set(key, { count: 1, until: now + 10 * 60 * 1000 });
  return false;
}

export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  // Next's local server may use an internal hostname in request.url. Compare
  // Origin against the browser-facing Host; production accepts HTTPS only.
  if (!origin || !host || !(origin === `https://${host}` || (!process.env.VERCEL && origin === `http://${host}`))) return new NextResponse("Forbidden", { status: 403, headers });
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return new NextResponse("Unsupported content type", { status: 415, headers });
  // Stream with a limit instead of trusting the caller's Content-Length.
  const reader = request.body?.getReader();
  if (!reader) return new NextResponse("Bad request", { status: 400, headers });
  let body = "", size = 0;
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 2048) { await reader.cancel(); return new NextResponse("Request too large", { status: 413, headers }); }
    body += decoder.decode(value, { stream: true });
  }
  body += decoder.decode();
  const form = new URLSearchParams(body);
  const login = new URL("/access/learning/", origin);
  const secure = origin.startsWith("https:");
  const options = { httpOnly: true, secure, sameSite: "strict" as const, path: "/" };
  if (form.get("action") === "logout") {
    const response = NextResponse.redirect(login, { status: 303, headers });
    response.cookies.set(learningCookie, "", { ...options, maxAge: 0 });
    return response;
  }
  const hash = process.env.LEARNING_PASSWORD_HASH;
  if (!accessConfigured(hash)) return new NextResponse("Learning access is temporarily unavailable", { status: 503, headers });
  const next = safeLearningPath(form.get("next"));
  login.searchParams.set("next", next);
  // Vercel sets x-vercel-forwarded-for; do not trust a caller-supplied X-Forwarded-For.
  const key = process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for") || "unknown" : "local";
  if (limited(key)) {
    login.searchParams.set("error", "limited");
    return NextResponse.redirect(login, { status: 303, headers: { ...headers, "Retry-After": "600" } });
  }
  const correctPassword = checkPassword(form.get("password") || "", hash);
  if (form.get("username") !== learningUsername || !correctPassword) {
    login.searchParams.set("error", "password");
    return NextResponse.redirect(login, { status: 303, headers });
  }
  attempts.delete(key);
  const response = NextResponse.redirect(new URL(next, origin), { status: 303, headers });
  response.cookies.set(learningCookie, createSession(hash), { ...options, maxAge: sessionSeconds });
  return response;
}
