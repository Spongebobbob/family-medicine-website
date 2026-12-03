import Link from "next/link";
import { NotionAnchors } from "@/components/learning/notion-anchors";
import { examRootId } from "@/lib/exam-model";
import { notFound, redirect } from "next/navigation";
import { Breadcrumbs } from "@/components/layout";
import { NotionContent, NotionToc } from "@/components/learning/notion-content";
import { getVerifiedNote } from "@/lib/learning-notion";
import { noteHref, originalNote } from "@/lib/learning-notion-model";
import { pageMetadata } from "@/lib/seo";
import "katex/dist/katex.min.css";
export const maxDuration = 300;
export async function generateMetadata({ params }: { params: Promise<{ pageId: string }> }) {
  const { pageId } = await params, { note } = await getVerifiedNote(pageId);
  return { ...pageMetadata(note?.title || "Notion 學習筆記", "醫學學習筆記", noteHref(pageId)), robots: { index: false, follow: false } };
}
export default async function NotionPage({ params }: { params: Promise<{ pageId: string }> }) {
  const { pageId } = await params;
  if (pageId.replaceAll("-", "").toLowerCase() === examRootId.replaceAll("-", "")) redirect("/learning/exam/");
  const { state, note, unavailable } = await getVerifiedNote(pageId);
  if (!note) {
    if (!unavailable) notFound();
    return <div className="container page-space learning-page"><h1>Notion 筆記暫時無法載入</h1><p>{state.error || "請稍後再試。"}</p><Link href="/learning/">返回學習資源</Link></div>;
  }
  const parents = note.pathIds.slice(0, -1).map(id => state.catalog!.notes.find(n => n.id === id)!).filter(Boolean);
  return <div className="container page-space learning-page"><Breadcrumbs items={[{ label: "學習資源", href: "/learning/" }, ...parents.map(parent => ({ label: parent.title, href: noteHref(parent.id) })), { label: note.title }]} /><article className="notion-article"><NotionAnchors /><header><h1>{note.title}</h1><p className="learning-last-sync">更新於 <time dateTime={note.updatedAt}>{note.updatedAt.slice(0, 10)}</time></p></header><div id="note-toc"><NotionToc blocks={note.blocks} /></div><NotionContent blocks={note.blocks} pageId={note.id} pageIds={state.catalog!.notes.map(note => note.id)} /><footer className="learning-resource-actions"><a href={originalNote(note.id)} target="_blank" rel="noreferrer" className="button secondary">在 Notion 開啟原文</a><Link href="/learning/" className="button secondary">返回學習資源</Link></footer></article></div>;
}
