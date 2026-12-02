import { notFound, permanentRedirect } from "next/navigation";
// Preserve the first published resource URL without maintaining a second catalogue.
export default async function LegacyLearningPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id === "abdominal-ultrasound-20260827") permanentRedirect("/learning/file/1DR9JHFcvDR4JxV8iYmv2K78LSdH0roSZ/");
  notFound();
}
