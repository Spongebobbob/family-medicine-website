import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { learningCookie, safeLearningPath, validSession } from "./learning-session";

export async function requireLearningAccess(path = "/learning/") {
  const token = (await cookies()).get(learningCookie)?.value;
  if (!validSession(token, process.env.LEARNING_PASSWORD_HASH)) {
    redirect(`/access/learning/?next=${encodeURIComponent(safeLearningPath(path))}`);
  }
}
