import { examStorageKey, maximumDailyQuestions, type DailyGoal, type DailySettings, type Choice, type ExamAttempt, type ExamDraft, type ExamItem, type ExamProgress, type ExamSession, type QuestionSnapshot } from "./exam-model";
import { newProgress, validDailyGoal } from "./exam-progress";

const questionId = /^\d{1,3}-[1-9]\d{0,3}$/;
const versionId = /^[a-f0-9]{64}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const identifier = /^[A-Za-z0-9_-]{1,128}$/;
const choice = (v: unknown): v is Choice => typeof v === "string" && /^[A-E]$/.test(v);
function obj(v: unknown): Record<string, unknown> { if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("備份結構無效"); return v as Record<string, unknown>; }
function text(v: unknown, max: number) { if (typeof v !== "string" || v.length > max) throw new Error("備份文字欄位無效"); return v; }
function iso(v: unknown) { const s = text(v, 30); if (!datePattern.test(s) || !Number.isFinite(Date.parse(s))) throw new Error("備份日期無效"); return s; }
function id(v: unknown) { const s = text(v, 128); if (!identifier.test(s)) throw new Error("備份識別碼無效"); return s; }
function qid(v: unknown) { const s = text(v, 24); if (!questionId.test(s)) throw new Error("備份題號無效"); return s; }
function version(v: unknown) { const s = text(v, 64); if (!versionId.test(s)) throw new Error("備份題目版本無效"); return s; }
function list(v: unknown, max: number) { if (!Array.isArray(v) || v.length > max) throw new Error("備份清單無效或過大"); return v; }
function record(v: unknown, max: number) { const entries = Object.entries(obj(v)); if (entries.length > max) throw new Error("備份資料過大"); return entries; }
function flag(v: unknown) { if (typeof v !== "boolean") throw new Error("備份狀態無效"); return v; }
function nonnegative(v: unknown, max: number) { if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > max) throw new Error("備份數值無效"); return v; }
function dailyGoal(v: unknown): DailyGoal {
  const value = obj(v), goal = { total: nonnegative(value.total, maximumDailyQuestions), wrongPercent: nonnegative(value.wrongPercent, 100) };
  if (!validDailyGoal(goal)) throw new Error("備份每日練習設定無效");
  return goal;
}
function session(v: unknown): ExamSession {
  const s = obj(v), mode = s.mode;
  if (!["daily", "random", "year", "wrong", "favorites"].includes(String(mode))) throw new Error("備份練習模式無效");
  const ids = list(s.ids, 20000).map(qid); if (new Set(ids).size !== ids.length) throw new Error("備份題組有重複題號");
  const drafts: Record<string, ExamDraft> = {};
  for (const [key, value] of record(s.drafts, 20000)) {
    qid(key); if (!ids.includes(key)) throw new Error("備份草稿不屬於題組");
    const draft = obj(value);
    if (draft.selected !== undefined && !choice(draft.selected)) throw new Error("備份選項無效");
    drafts[key] = { startedAt: iso(draft.startedAt), version: draft.version === undefined ? undefined : version(draft.version), updatedAt: draft.updatedAt === undefined ? undefined : iso(draft.updatedAt), selected: draft.selected as Choice | undefined, attemptId: draft.attemptId === undefined ? undefined : id(draft.attemptId) };
  }
  const cursor = nonnegative(s.cursor, ids.length); if (!Number.isInteger(cursor)) throw new Error("備份題目位置無效");
  const goal = s.dailyGoal === undefined ? undefined : dailyGoal(s.dailyGoal);
  if (goal && (mode !== "daily" || ids.length > goal.total)) throw new Error("備份每日題組與目標不符");
  return { id: id(s.id), mode: mode as ExamSession["mode"], ids, drafts, cursor, createdAt: iso(s.createdAt), updatedAt: s.updatedAt === undefined ? undefined : iso(s.updatedAt), dailyGoal: goal };
}
/** Strict allow-list reconstruction; imported JSON never supplies object prototypes or executable HTML. */
export function parseProgress(raw: string): ExamProgress {
  if (raw.length > 15 * 1024 * 1024) throw new Error("備份超過 15 MB，未匯入");
  const data = obj(JSON.parse(raw)); if (data.schema !== 1) throw new Error("不支援此備份版本，原有紀錄未變更");
  const progress = newProgress(id(data.deviceId));
  const snapshots: Record<string, QuestionSnapshot> = {};
  for (const [key, value] of record(data.snapshots, 30000)) {
    const s = obj(value), question = qid(s.id), v = version(s.version);
    if (key !== `${question}@${v}`) throw new Error("備份題目快照與版本不符");
    const options = list(s.options, 5).map(value => { const o = obj(value); if (!choice(o.key)) throw new Error("備份選項無效"); return { key: o.key, text: text(o.text, 50000) }; });
    if (options.length < 4 || !"ABCDE".slice(0, options.length).split("").every(key => options.some(o => o.key === key)) || new Set(options.map(o => o.key)).size !== options.length || !choice(s.answer) || !options.some(o => o.key === s.answer)) throw new Error("備份選項或答案不完整");
    const year = nonnegative(s.year, 999), number = nonnegative(s.number, 9999);
    if (`${year}-${number}` !== question) throw new Error("備份年度題號不符");
    const source = obj(s.source), url = text(source.url, 2000);
    if (!/^https:\/\/(?:www\.)?notion\.so\//.test(url)) throw new Error("備份原文來源無效");
    const answerUrl = source.answerUrl === undefined ? undefined : text(source.answerUrl, 2000);
    if (answerUrl && !/^https:\/\/(?:www\.)?notion\.so\//.test(answerUrl)) throw new Error("備份答案來源無效");
    snapshots[key] = { id: question, year, number, version: v, stem: text(s.stem, 100000), options, answer: s.answer, explanation: text(s.explanation, 100000), source: { pageId: text(source.pageId, 36), blockId: text(source.blockId, 36), url, answerUrl } };
  }
  const attempts: ExamAttempt[] = [], seen = new Set<string>();
  for (const value of list(data.attempts, 100000)) {
    const a = obj(value), key = id(a.id), question = qid(a.questionId), v = version(a.version), snapshot = snapshots[`${question}@${v}`];
    if (seen.has(key) || !snapshot || !choice(a.selected) || !choice(a.correctAnswer) || a.correctAnswer !== snapshot.answer || !snapshot.options.some(o => o.key === a.selected) || a.correct !== (a.selected === a.correctAnswer)) throw new Error("備份作答紀錄不一致");
    seen.add(key); attempts.push({ id: key, questionId: question, version: v, selected: a.selected, correctAnswer: a.correctAnswer, correct: a.correct as boolean, answeredAt: iso(a.answeredAt), durationMs: nonnegative(a.durationMs, 366 * 86400000) });
  }
  const items: Record<string, ExamItem> = {};
  for (const [key, value] of record(data.items, 30000)) {
    qid(key); const item = obj(value);
    items[key] = { favorite: flag(item.favorite), uncertain: flag(item.uncertain), note: text(item.note, 20000), version: version(item.version), updatedAt: iso(item.updatedAt), changes: list(item.changes, 1000).map(value => { const c = obj(value); return { from: version(c.from), to: version(c.to), at: iso(c.at) }; }) };
  }
  const daily: Record<string, ExamSession> = {};
  for (const [key, value] of record(data.daily, 20000)) {
    if (!dayPattern.test(key) || new Date(`${key}T00:00:00Z`).toISOString().slice(0, 10) !== key) throw new Error("備份每日日期無效");
    const s = session(value); if (s.mode !== "daily" || s.ids.length > (s.dailyGoal?.total ?? 5) || s.id !== `daily-${key}`) throw new Error("備份每日題組無效"); daily[key] = s;
  }
  const practice = data.practice === undefined ? undefined : session(data.practice);
  if (practice?.mode === "daily" || !["daily", "practice"].includes(String(data.active))) throw new Error("備份練習狀態無效");
  for (const s of [...Object.values(daily), ...(practice ? [practice] : [])]) for (const [key, draft] of Object.entries(s.drafts)) {
    if (draft.attemptId && !attempts.some(a => a.id === draft.attemptId && a.questionId === key)) throw new Error("備份確認答案與作答紀錄不符");
  }
  let dailySettings: DailySettings | undefined;
  if (data.dailySettings !== undefined) { const value = obj(data.dailySettings); dailySettings = { ...dailyGoal(value), updatedAt: iso(value.updatedAt) }; }
  return { ...progress, attempts, snapshots, items, daily, practice, active: data.active as "daily" | "practice", dailySettings };
}
function mergeSession(a: ExamSession, b: ExamSession): ExamSession {
  // Same-day question IDs/order come from the earliest saved assignment.
  const first = a.createdAt < b.createdAt || (a.createdAt === b.createdAt && a.ids.join() <= b.ids.join()) ? a : b;
  const other = first === a ? b : a, drafts = { ...first.drafts };
  for (const key of first.ids) {
    const x = first.drafts[key], y = other.drafts[key];
    if (!y) continue;
    if (!x || (!x.attemptId && (y.attemptId || (x.updatedAt || x.startedAt) < (y.updatedAt || y.startedAt)))) drafts[key] = y;
  }
  const newest = (a.updatedAt || a.createdAt) >= (b.updatedAt || b.createdAt) ? a : b;
  return { ...first, drafts, cursor: first.ids.join() === other.ids.join() ? newest.cursor : first.cursor, updatedAt: newest.updatedAt };
}
function snapshotContent(s: QuestionSnapshot) {
  return JSON.stringify({ stem: s.stem.replace(/\s+/g, ""), options: s.options.map(o => ({ key: o.key, text: o.text.replace(/\s+/g, "") })), answer: s.answer, explanation: s.explanation.replace(/\s+/g, "") });
}
export function canonicalProgress(progress: ExamProgress) {
  return JSON.stringify(progress, (_key, value) => value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value);
}
export function mergeProgress(local: ExamProgress, incoming: ExamProgress): ExamProgress {
  const attempts = new Map(local.attempts.map(a => [a.id, a]));
  for (const a of incoming.attempts) {
    const old = attempts.get(a.id);
    if (old && JSON.stringify(old) !== JSON.stringify(a)) throw new Error("相同紀錄 ID 的內容衝突，未覆寫原有資料");
    attempts.set(a.id, a);
  }
  const snapshots = { ...local.snapshots };
  for (const [key, value] of Object.entries(incoming.snapshots)) {
    if (snapshots[key] && snapshotContent(snapshots[key]) !== snapshotContent(value)) throw new Error("同版本題目快照衝突，未覆寫原有資料");
    if (!snapshots[key]) snapshots[key] = value;
  }
  const items = { ...local.items };
  for (const [key, value] of Object.entries(incoming.items)) {
    const old = items[key];
    if (!old) { items[key] = value; continue; }
    const newest = value.updatedAt > old.updatedAt ? value : old;
    const changes = [...new Map([...old.changes, ...value.changes].map(c => [`${c.from}:${c.to}:${c.at}`, c])).values()].sort((a, b) => a.at.localeCompare(b.at));
    // A later note/favorite edit from an older tab must not roll back the last
    // observed source version, whose timeline is separate from personal edits.
    items[key] = { ...newest, version: changes.at(-1)?.to || newest.version, changes };
  }
  const daily = { ...local.daily };
  for (const [day, s] of Object.entries(incoming.daily)) daily[day] = daily[day] ? mergeSession(daily[day], s) : s;
  const a = local.dailySettings, b = incoming.dailySettings;
  const settingOrder = a && b ? Date.parse(a.updatedAt) - Date.parse(b.updatedAt) || a.total - b.total || a.wrongPercent - b.wrongPercent : 0;
  const dailySettings = !a ? b : !b ? a : settingOrder >= 0 ? a : b;
  return { ...local, attempts: [...attempts.values()].sort((a, b) => a.answeredAt.localeCompare(b.answeredAt) || a.id.localeCompare(b.id)), snapshots, items, daily, dailySettings };
}
export type StoragePort = Pick<Storage, "getItem" | "setItem">;
export function loadProgress(storage: StoragePort, deviceId: string) {
  const raw = storage.getItem(examStorageKey);
  return raw ? parseProgress(raw) : newProgress(deviceId);
}
/** Read-before-write preserves another tab's answers; storage events reconcile races. */
export function saveProgress(storage: StoragePort, progress: ExamProgress) {
  const raw = storage.getItem(examStorageKey);
  const merged = raw ? mergeProgress(progress, parseProgress(raw)) : progress;
  const serialized = canonicalProgress(merged);
  if (serialized !== raw) storage.setItem(examStorageKey, serialized);
  return merged;
}
