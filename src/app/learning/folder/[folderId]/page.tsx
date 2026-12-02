import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/layout";
import { DriveResourceBrowser } from "@/components/learning/drive-resource-browser";
import { getDriveCatalog } from "@/lib/learning-drive";
import { driveIdPattern } from "@/lib/learning-drive-model";
import { pageMetadata } from "@/lib/seo";
export const maxDuration = 60;
type Props = { params: Promise<{ folderId: string }> };
export async function generateMetadata({ params }: Props) {
  const { folderId } = await params;
  if (!driveIdPattern.test(folderId)) return {};
  const { catalog } = await getDriveCatalog();
  const folder = catalog?.folders.find(folder => folder.id === folderId);
  return folder ? { ...pageMetadata(folder.name, "醫學學習資源分類", `/learning/folder/${folderId}/`), robots: { index: false, follow: false } } : {};
}
export default async function LearningFolderPage({ params }: Props) {
  const { folderId } = await params;
  if (!driveIdPattern.test(folderId)) notFound();
  const state = await getDriveCatalog();
  const folder = state.catalog?.folders.find(folder => folder.id === folderId);
  if (state.catalog && !folder) notFound();
  return <div className="container page-space learning-page"><Breadcrumbs items={[{ label: "學習資源", href: "/learning/" }, { label: folder?.name || "資源分類" }]} /><header className="learning-intro"><h1>{folder?.name || "資源分類"}</h1>{folder && <p>共 {folder.count} 份學習檔案，包含下層分類。</p>}</header><DriveResourceBrowser initial={state} folderId={folderId} /></div>;
}
