import { NextRequest, NextResponse } from "next/server";
import { getNotionRequest, getVerifiedNote } from "@/lib/learning-notion";
import { flatBlocks, notionId, safeNoteUrl } from "@/lib/learning-notion-model";
import { object } from "@/lib/learning-notion-api";
import { learningCookie, validSession } from "@/lib/learning-session";
export const runtime = "nodejs";
export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
export async function GET(request: NextRequest, { params }: { params: Promise<{ pageId: string; blockId: string }> }) {
  if (!validSession(request.cookies.get(learningCookie)?.value, process.env.LEARNING_PASSWORD_HASH)) return NextResponse.json({ error: "請先登入學習資源。" }, { status: 401, headers });
  const { pageId, blockId } = await params;
  try {
    const { note } = await getVerifiedNote(pageId);
    const blocks = note ? flatBlocks(note.blocks) : [];
    const block = blocks.find(block => block.id === notionId(blockId) && block.media);
    if (!block) return new NextResponse(null, { status: 404, headers });
    const read = (await getNotionRequest())!;
    let current = block.id; const seen = new Set<string>(); let media;
    while (current !== note!.id) {
      if (seen.has(current)) return new NextResponse(null, { status: 404, headers });
      seen.add(current);
      const known = blocks.find(item => item.id === current); if (!known) return new NextResponse(null, { status: 404, headers });
      const fresh = await read(`/blocks/${current}`);
      const parent = object(fresh.parent);
      if (fresh.archived || fresh.in_trash || notionId(String(parent.block_id || parent.page_id)) !== known.parentId) return new NextResponse(null, { status: 404, headers });
      if (current === block.id) media = object(fresh[String(fresh.type)]);
      current = known.parentId;
    }
    const url = safeNoteUrl(object(media?.file).url || object(media?.external).url);
    // Redirect only: no server-side fetching of arbitrary external attachment URLs.
    if (!url || new URL(url).protocol !== "https:") return NextResponse.json({ error: "附件暫時無法開啟，請使用 Notion 原文。" }, { status: 502, headers });
    return NextResponse.redirect(url, { status: 302, headers });
  } catch { return NextResponse.json({ error: "附件暫時無法載入，請稍後再試或開啟原文。" }, { status: 502, headers }); }
}
