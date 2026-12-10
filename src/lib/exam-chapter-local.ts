import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExamBank } from "./exam-model";
import type { Chapter } from "./exam-chapter";

export const localChapterEnabled = () => process.env.NODE_ENV === "development" && !process.env.VERCEL && process.env.FMDOC_LOCAL_CHAPTER === "1";
export const localReplayEnabled = () => localChapterEnabled() && process.env.FMDOC_LOCAL_EXAM_REPLAY === "1";

export async function readLocalChapter(): Promise<Chapter & { local_bank?: ExamBank }> {
  const raw = await readFile(join(homedir(), ".fmdoc-private", "chapter-21.json"), "utf8");
  return JSON.parse(raw.replace(/^\uFEFF/, ""));
}
