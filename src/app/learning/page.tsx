import Link from "next/link";
import { Breadcrumbs } from "@/components/layout";
import { DriveResourceBrowser } from "@/components/learning/drive-resource-browser";
import { getNotionCatalog } from "@/lib/learning-notion";
import { getDriveCatalog } from "@/lib/learning-drive";
import { pageMetadata } from "@/lib/seo";
export const metadata = { ...pageMetadata("醫學學習資源", "醫學生、住院醫師及醫療專業人員的教材與筆記，依分類瀏覽及搜尋最新學習資源。", "/learning/"), robots: { index: false, follow: false } };
export const maxDuration = 300;
export default async function LearningPage() {
  const [state, notion] = await Promise.all([getDriveCatalog(), getNotionCatalog()]);
  return <div className="container page-space learning-page"><Breadcrumbs items={[{ label: "學習資源" }]} /><header className="learning-intro"><h1>醫學學習資源</h1></header><section className="learning-result-section"><h2><Link href="/learning/exam/">家專考古題練習 →</Link></h2></section><DriveResourceBrowser initial={state} notionInitial={notion} /></div>;
}
