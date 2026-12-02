import Link from "next/link";
import { formatFileSize, type DriveCatalog, type DriveResource } from "@/lib/learning-drive-model";

export function DriveResourceCard({ file, catalog }: { file: DriveResource; catalog: DriveCatalog }) {
  const folder = catalog.folders.find(folder => folder.id === file.folderId);
  return <article className="learning-card"><div className="learning-card-body">
    <p className="learning-card-meta">{file.fileType}{formatFileSize(file.size) && ` · ${formatFileSize(file.size)}`}</p>
    <h3><Link href={`/learning/file/${file.id}/`}>{file.title}</Link></h3>
    {file.description && <p className="learning-description">{file.description}</p>}
    {folder && <p className="learning-card-category"><Link href={folder.id === catalog.rootId ? "/learning/" : `/learning/folder/${folder.id}/`}>{folder.name}</Link></p>}
    <p className="learning-card-date">更新於 <time dateTime={file.updatedAt}>{file.updatedAt.slice(0, 10)}</time></p>
    <div className="learning-card-actions"><Link className="button" href={`/learning/file/${file.id}/`}>檢視資源</Link>{file.downloadUrl && <a className="button secondary" href={file.downloadUrl} target="_blank" rel="noopener noreferrer">下載<span className="sr-only">（另開視窗）</span></a>}</div>
  </div></article>;
}
