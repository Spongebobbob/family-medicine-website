import { localReplayEnabled, readLocalChapter } from "@/lib/exam-chapter-local";
import { NextRequest, NextResponse } from "next/server";
import { getExamBank } from "@/lib/exam-source";
import { learningCookie, validSession } from "@/lib/learning-session";
export const runtime = "nodejs";
export const maxDuration = 300;
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
  if (!validSession(request.cookies.get(learningCookie)?.value, process.env.LEARNING_PASSWORD_HASH)) return NextResponse.json({ error: "請先登入學習資源。" }, { status: 401, headers });
  if (localReplayEnabled()) {
    const snapshot = await readLocalChapter().then(data => data.local_bank).catch(() => undefined);
    if (!snapshot || !Array.isArray(snapshot.questions) || !Array.isArray(snapshot.reports))
      return NextResponse.json({ error: "本機唯讀題庫未就緒。" }, { status: 503, headers });
    return NextResponse.json(snapshot, { headers });
  }
  const bank = await getExamBank();
  return NextResponse.json(bank, { status: bank.questions.length || (!bank.error && !bank.partial) ? 200 : 503, headers });
}
