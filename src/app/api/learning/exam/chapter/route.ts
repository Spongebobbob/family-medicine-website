import { localChapterEnabled, readLocalChapter } from "@/lib/exam-chapter-local";
import { NextRequest, NextResponse } from "next/server";
import { example, type Chapter } from "@/lib/exam-chapter";
import { learningCookie, validSession } from "@/lib/learning-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
  if (!validSession(request.cookies.get(learningCookie)?.value, process.env.LEARNING_PASSWORD_HASH))
    return NextResponse.json({ error: "請登入學習資源。" }, { status: 401, headers });
  let chapter = example;
  const deployed = process.env.VERCEL === "1";
  const production = deployed && process.env.NODE_ENV === "production" && process.env.VERCEL_ENV === "production";
  if ((deployed || process.env.NODE_ENV === "production") && !production) return NextResponse.json({ error: "章節未開放。" }, { status: 404, headers });
  if (production || localChapterEnabled()) {
    try {
      const data: Chapter = production ? JSON.parse(process.env.FMDOC_CHAPTER_21_JSON || "") : await readLocalChapter();
      if (production && Object.keys(data).some(key => !["chapter_id", "title", "sections", "mock"].includes(key))) throw new Error();
      if (data.chapter_id !== "21" || typeof data.title !== "string" ||
        !Array.isArray(data.sections) || !data.sections.every(s => typeof s.section_id === "string" && typeof s.heading === "string" && typeof s.body === "string" &&
          (s.sources === undefined || (Array.isArray(s.sources) && s.sources.every(ref => typeof ref.label === "string" && typeof ref.url === "string" && URL.canParse(ref.url) && new URL(ref.url).protocol === "https:"))) &&
          Array.isArray(s.past_questions) && s.past_questions.every(q => (q.kind === undefined || q.kind === "cross") && (q.feedback === undefined || typeof q.feedback === "string") && typeof q.question_id === "string" && typeof q.source === "string" && q.source.trim())) ||
        !Array.isArray(data.mock) || !data.mock.every(q => typeof q.stem === "string" && typeof q.explanation === "string" &&
          Array.isArray(q.options) && q.options.length >= 2 && q.options.every(o => typeof o === "string") && Number.isInteger(q.correct) && q.correct >= 0 && q.correct < q.options.length))
        throw new Error();
      chapter = { chapter_id: data.chapter_id, title: data.title, sections: data.sections, mock: data.mock };
    } catch {
      return NextResponse.json({ error: "章節資料暫時無法讀取。" }, { status: production ? 503 : 422, headers });
    }
  }
  return NextResponse.json(chapter, { headers });
}
