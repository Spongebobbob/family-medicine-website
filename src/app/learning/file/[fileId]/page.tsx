import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/layout";
import { ResourcePreview } from "@/components/learning/resource-preview";
import { getVerifiedDriveFile } from "@/lib/learning-drive";
import { driveIdPattern, formatFileSize } from "@/lib/learning-drive-model";
import { pageMetadata } from "@/lib/seo";
export const maxDuration = 60;
type Props = { params: Promise<{ fileId: string }> };
export async function generateMetadata({ params }: Props) {
  const { fileId } = await params;
  if (!driveIdPattern.test(fileId)) return {};
  const { file } = await getVerifiedDriveFile(fileId);
  return file ? { ...pageMetadata(file.title, file.description || "醫學學習資源", `/learning/file/${fileId}/`), robots: { index: false, follow: false } } : {};
}
export default async function LearningFilePage({ params }: Props) {
  const { fileId } = await params;
  if (!driveIdPattern.test(fileId)) notFound();
  const { state, file, unavailable } = await getVerifiedDriveFile(fileId);
  if (!file) {
    if (!unavailable) notFound();
    return <div className="container page-space learning-page"><h1>學習資源暫時無法載入</h1><p>目前無法確認檔案狀態，請稍後再試。</p><Link href="/learning/" className="text-link">返回學習資源</Link></div>;
  }
  const catalog = state.catalog!;
  const trail = file.pathIds.filter(id => id !== catalog.rootId).map(id => ({ label: catalog.folders.find(folder => folder.id === id)!.name, href: `/learning/folder/${id}/` }));
  return <div className="container page-space learning-page">
    <Breadcrumbs items={[{ label: "學習資源", href: "/learning/" }, ...trail, { label: file.title }]} />
    <article className="learning-resource">
      <header className="learning-resource-header">
        <p className="eyebrow">{file.fileType}{formatFileSize(file.size) && ` · ${formatFileSize(file.size)}`}</p>
        <h1>{file.title}</h1>
        {file.description && <p className="learning-resource-description learning-drive-description">{file.description}</p>}
        <dl className="learning-resource-details">
          <div><dt>建立時間</dt><dd><time dateTime={file.createdAt}>{file.createdAt.slice(0, 10)}</time></dd></div>
          <div><dt>最後更新</dt><dd><time dateTime={file.updatedAt}>{file.updatedAt.slice(0, 10)}</time></dd></div>
        </dl>
      </header>
      <ResourcePreview key={file.id} title={file.title} embedUrl={file.previewUrl} openUrl={file.openUrl} />
      <div className="learning-resource-actions">
        {file.downloadUrl ? <a className="button" href={file.downloadUrl} target="_blank" rel="noopener noreferrer">{file.mimeType.startsWith("application/vnd.google-apps.") ? "匯出下載" : "下載檔案"}<span className="sr-only">（另開視窗）</span></a> : <p>此檔案未提供下載；可於 Google Drive 檢視可用選項。</p>}
        <Link className="button secondary" href="/learning/">返回學習資源</Link>
      </div>
    </article>
  </div>;
}
