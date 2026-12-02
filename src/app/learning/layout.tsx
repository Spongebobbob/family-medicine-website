import "./learning.css";
import { requireLearningAccess } from "@/lib/learning-access";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function LearningLayout({ children }: { children: React.ReactNode }) {
  await requireLearningAccess();
  return <><div className="container learning-session"><form method="post" action="/access/learning/session/"><input type="hidden" name="action" value="logout" /><button className="button secondary" type="submit">登出學習資源</button></form></div>{children}</>;
}
