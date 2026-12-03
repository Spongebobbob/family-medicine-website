import type { NoteBlock } from "./learning-notion-model";
export const examRootId = "3db38bef-6531-8099-8e42-e619dce4c925";
/** Owner-selected original annual pages; their edited child copies are not authoritative. */
export const examAnnualPageIds: Readonly<Record<number, string>> = {
  113: "3db38bef-6531-809c-a2a0-c20e8c5a5218",
  109: "3db38bef-6531-80cd-bee6-fb4ab749e6b2",
};
export const examStorageKey = "fmdoc.exam.progress.v1";
export type DailyGoal = { total: number; wrongPercent: number };
export const defaultDailyGoal: Readonly<DailyGoal> = Object.freeze({ total: 20, wrongPercent: 25 });
export const maximumDailyQuestions = 100;
export type DailySettings = DailyGoal & { updatedAt: string };
export type Choice = "A" | "B" | "C" | "D" | "E";
export type ExamAsset = { pageId: string; block: NoteBlock; position: "stem" | Choice | "explanation" };
export type ExamQuestion = { id: string; year: number; number: number; stem: string; options: { key: Choice; text: string }[]; answer: Choice; explanation: string; assets: ExamAsset[]; source: { pageId: string; blockId: string; url: string; answerUrl?: string; duplicates?: { pageId: string; blockId: string; url: string }[] }; version: string };
export type ExamIssue = { id: string; year: number; number?: number; reasons: string[]; raw: string; sourceUrl: string };
export type YearReport = { year: number; title: string; pageId: string; imported: number; quarantined: number; quarantinedRecords?: number; unassignedRecords?: number; mergedDuplicates?: number; deduplicatedNumbers?: number[]; missing: number[]; issues: ExamIssue[]; warnings: string[]; syncedAt: string; error?: string };
export type ExamBank = { questions: ExamQuestion[]; reports: YearReport[]; syncedAt: string | null; error?: string; partial: boolean };
export const emptyExamBank: ExamBank = { questions: [], reports: [], syncedAt: null, partial: false };
export type QuestionSnapshot = Pick<ExamQuestion, "id" | "year" | "number" | "stem" | "options" | "answer" | "explanation" | "version" | "source">;
export type ExamAttempt = { id: string; questionId: string; version: string; selected: Choice; correctAnswer: Choice; correct: boolean; answeredAt: string; durationMs: number };
export type ExamItem = { favorite: boolean; uncertain: boolean; note: string; updatedAt: string; version: string; changes: { from: string; to: string; at: string }[] };
export type ExamDraft = { selected?: Choice; attemptId?: string; startedAt: string; updatedAt?: string; version?: string };
export type ExamSession = { id: string; mode: "daily" | "random" | "year" | "wrong" | "favorites"; ids: string[]; cursor: number; drafts: Record<string, ExamDraft>; createdAt: string; updatedAt?: string; dailyGoal?: DailyGoal };
export type ExamProgress = { schema: 1; deviceId: string; attempts: ExamAttempt[]; items: Record<string, ExamItem>; snapshots: Record<string, QuestionSnapshot>; daily: Record<string, ExamSession>; practice?: ExamSession; active: "daily" | "practice"; dailySettings?: DailySettings };
