import { Breadcrumbs } from "@/components/layout";
import { ExamApp } from "@/components/learning/exam-app";
import { pageMetadata } from "@/lib/seo";
import "./exam.css";
export const metadata = { ...pageMetadata("家專考古題練習", "家庭醫學科專科醫師考試：每日練習預設 20 題，可調整新題與錯題比例，保留個人學習紀錄。", "/learning/exam/"), robots: { index: false, follow: false } };
export default function ExamPage() {
  return <div className="container page-space learning-page exam-page"><Breadcrumbs items={[{ label: "學習資源", href: "/learning/" }, { label: "家專考古題" }]} /><header><h1>家專考古題練習</h1><p>每日預設 20 題，累積自己的複習節奏。</p></header><ExamApp /></div>;
}
