import { NextRequest, NextResponse } from "next/server";
import { examMediaUrl } from "@/lib/exam-source";
import { learningCookie, validSession } from "@/lib/learning-session";
export const runtime = "nodejs";
export const maxDuration = 300;
export async function GET(request: NextRequest, { params }: { params: Promise<{ year: string; blockId: string }> }) {
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
  if (!validSession(request.cookies.get(learningCookie)?.value, process.env.LEARNING_PASSWORD_HASH)) return NextResponse.json({ error: "請先登入學習資源。" }, { status: 401, headers });
  const { year, blockId } = await params;
  if (!/^\d{1,3}$/.test(year)) return new NextResponse(null, { status: 404, headers });
  try {
    const url = await examMediaUrl(Number(year), blockId);
    return url ? NextResponse.redirect(url, { status: 302, headers }) : new NextResponse(null, { status: 404, headers });
  } catch { return NextResponse.json({ error: "圖片暫時無法載入，請使用原始 Notion 來源。" }, { status: 502, headers }); }
}
