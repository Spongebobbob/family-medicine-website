import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/layout";
import { ResourcePreview } from "@/components/learning/resource-preview";
import { ResourceCard } from "@/components/learning/resource-card";
import { getLearningResource, getLearningResources, learningCategories } from "@/lib/learning-catalog";
import { pageMetadata } from "@/lib/seo";
import { requireLearningAccess } from "@/lib/learning-access";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  await requireLearningAccess();
  const { id } = await params, resource = getLearningResource(id);
  if (!resource) return {};
  return { ...pageMetadata(resource.title, resource.description, `/learning/${id}/`, resource.example), keywords: resource.tags, robots: { index: false, follow: false } };
}
export default async function LearningResourcePage({ params }: { params: Promise<{ id: string }> }) {
  await requireLearningAccess();
  const { id } = await params, resource = getLearningResource(id);
  if (!resource) notFound();
  const category = learningCategories.find(category => category.id === resource.category)!;
  const related = getLearningResources().filter(item => item.id !== id && (item.category === resource.category || item.tags.some(tag => resource.tags.includes(tag)))).slice(0, 3);
  return <div className="container page-space learning-page">
    <Breadcrumbs items={[{ label: "學習資源", href: "/learning/" }, { label: resource.title }]} />
    <article className="learning-resource">
      <header className="learning-resource-header">
        <p className="eyebrow">{category.name} · {resource.fileType}{resource.example && " · 示範"}</p>
        <h1>{resource.title}</h1><p className="learning-resource-description">{resource.description}</p>
        <ul className="learning-tags" aria-label="資源標籤">{resource.tags.map(tag => <li key={tag}>{tag}</li>)}</ul>
        <dl className="learning-resource-details">
          <div><dt>上架日期</dt><dd><time dateTime={resource.publishedAt}>{resource.publishedAt}</time></dd></div>
          <div><dt>最後更新</dt><dd><time dateTime={resource.updatedAt}>{resource.updatedAt}</time></dd></div>
          {resource.fileSize && <div><dt>檔案大小</dt><dd>{resource.fileSize}</dd></div>}
          {resource.author && <div><dt>作者</dt><dd>{resource.author}</dd></div>}
          {resource.source && <div><dt>來源</dt><dd>{resource.source}</dd></div>}
        </dl>
        <div className="learning-resource-actions">{resource.downloadUrl ? <a className="button" href={resource.downloadUrl} target="_blank" rel="noopener noreferrer">下載檔案<span className="sr-only">（另開視窗）</span></a> : <button className="button" disabled>下載檔案（未提供）</button>}<Link className="button secondary" href="/learning/">返回學習資源</Link></div>
      </header>
      <ResourcePreview title={resource.title} embedUrl={resource.embedUrl} openUrl={resource.openUrl} example={resource.example} />
      {resource.copyrightNotice && <section className="learning-copyright" aria-labelledby="resource-copyright-title"><h2 id="resource-copyright-title">使用與著作權說明</h2><p>{resource.copyrightNotice}</p></section>}
    </article>
    {related.length > 0 && <section className="learning-result-section" aria-labelledby="related-learning-title"><h2 id="related-learning-title">相關學習資源</h2><div className="learning-grid">{related.map(item => <ResourceCard key={item.id} resource={item} categories={learningCategories} />)}</div></section>}
  </div>;
}
