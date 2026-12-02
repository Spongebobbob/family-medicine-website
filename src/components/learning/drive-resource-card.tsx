import Link from "next/link";
import type { DriveResource } from "@/lib/learning-drive-model";

export function DriveResourceCard({ file }: { file: DriveResource }) {
  return <article className="learning-card"><div className="learning-card-body">
    <h3><Link href={`/learning/file/${file.id}/`}>{file.title}</Link></h3>
    {file.description && <p className="learning-description">{file.description}</p>}
  </div></article>;
}
