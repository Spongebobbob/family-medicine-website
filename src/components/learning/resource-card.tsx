import Link from "next/link";
import Image from "next/image";
import type { LearningCategory, LearningResource } from "@/lib/learning";

export function ResourceCard({ resource, categories }: { resource: LearningResource; categories: readonly LearningCategory[] }) {
  return <article className="learning-card">
    {resource.thumbnail && <Image className="learning-thumbnail" src={resource.thumbnail} alt="" width={640} height={360} loading="lazy" />}
    <div className="learning-card-body">
      <div className="learning-card-meta"><span>{resource.fileType}</span>{resource.example && <span className="learning-example-label">示範</span>}</div>
      <h3><Link href={`/learning/${resource.id}/`}>{resource.title}</Link></h3>
      <p className="learning-description">{resource.description}</p>
      <p className="learning-card-category">{categories.find(category => category.id === resource.category)?.name}</p>
      <ul className="learning-tags" aria-label={`${resource.title}標籤`}>{resource.tags.map(tag => <li key={tag}>{tag}</li>)}</ul>
      <p className="learning-card-date">更新於 <time dateTime={resource.updatedAt}>{resource.updatedAt}</time>{resource.fileSize && ` · ${resource.fileSize}`}</p>
      <div className="learning-card-actions">
        {resource.previewUrl ? <Link className="button" href={`/learning/${resource.id}/`}>線上預覽</Link> : <button className="button" disabled>線上預覽</button>}
        {resource.downloadUrl ? <a className="button secondary" href={resource.downloadUrl} target="_blank" rel="noopener noreferrer">下載<span className="sr-only">（另開視窗）</span></a> : <button className="button secondary" disabled>下載</button>}
      </div>
      {resource.example && <p className="learning-availability">示範資料，未提供檔案。可點選標題查看示範頁。</p>}
      {!resource.example && !resource.downloadUrl && <p className="learning-availability">此資源未提供下載連結。</p>}
    </div>
  </article>;
}
