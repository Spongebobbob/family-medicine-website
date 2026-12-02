import { Breadcrumbs } from "@/components/layout";
import { ResourceBrowser } from "@/components/learning/resource-browser";
import { getLearningResources, learningCategories } from "@/lib/learning-catalog";
import { pageMetadata } from "@/lib/seo";
import { requireLearningAccess } from "@/lib/learning-access";

export const metadata = { ...pageMetadata("醫學學習資源", "提供醫學生、住院醫師及醫療專業人員使用的學習資源入口，依分類、標籤及檔案格式尋找教材與筆記。", "/learning/"), robots: { index: false, follow: false } };

export default async function LearningPage() {
  await requireLearningAccess();
  return <div className="container page-space learning-page">
    <Breadcrumbs items={[{ label: "學習資源" }]} />
    <header className="learning-intro"><p className="eyebrow">CLINICAL LEARNING RESOURCES</p><h1>醫學學習資源</h1><p>為醫學生、住院醫師及醫療專業人員整理的學習入口。從臨床技能到實證研究，依主題尋找教材與筆記。</p><p className="learning-audience">本專區為專業學習用途，與一般民眾的健康衛教文章分開呈現。</p></header>
    <ResourceBrowser resources={getLearningResources()} categories={learningCategories} />
  </div>;
}
