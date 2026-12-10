import { defaultDailyGoal, maximumDailyQuestions, type DailyGoal, type Choice, type ExamAttempt, type ExamItem, type ExamProgress, type ExamQuestion, type ExamSession, type QuestionSnapshot } from "./exam-model";

const taipeiFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" });
export function taipeiDay(now: Date | string | number = new Date()) {
  const parts = taipeiFormatter.formatToParts(new Date(now));
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)!.value).join("-");
}
export function addDays(day: string, count: number) { const date = new Date(`${day}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + count); return date.toISOString().slice(0, 10); }
export function newProgress(deviceId: string): ExamProgress { return { schema: 1, deviceId, attempts: [], items: {}, snapshots: {}, daily: {}, active: "daily" }; }
export function validDailyGoal(goal: DailyGoal) { return Number.isInteger(goal.total) && goal.total >= 1 && goal.total <= maximumDailyQuestions && Number.isInteger(goal.wrongPercent) && goal.wrongPercent >= 0 && goal.wrongPercent <= 100; }
export function getDailyGoal(progress: Pick<ExamProgress, "dailySettings">): DailyGoal { return progress.dailySettings || defaultDailyGoal; }
export function dailyQuota(goal: DailyGoal) {
  if (!validDailyGoal(goal)) throw new Error("每日題數或錯題比例無效");
  const wrong = Math.round(goal.total * goal.wrongPercent / 100);
  return { total: goal.total, wrong, fresh: goal.total - wrong };
}
export function setDailyGoal(progress: ExamProgress, goal: DailyGoal, at: string): ExamProgress {
  if (!validDailyGoal(goal) || !Number.isFinite(Date.parse(at))) throw new Error("每日練習設定無效");
  const updatedAt = new Date(Math.max(Date.parse(at), progress.dailySettings ? Date.parse(progress.dailySettings.updatedAt) + 1 : 0)).toISOString();
  return { ...progress, dailySettings: { total: goal.total, wrongPercent: goal.wrongPercent, updatedAt } };
}
const blankItem = (version: string, at: string): ExamItem => ({ favorite: false, uncertain: false, note: "", updatedAt: at, version, changes: [] });
export function reconcileVersions(progress: ExamProgress, questions: ExamQuestion[], at: string): ExamProgress {
  const items = { ...progress.items }; let changed = false;
  const drafts = new Map(Object.values(progress.daily).flatMap(s => Object.entries(s.drafts)));
  if (progress.practice) for (const [id, draft] of Object.entries(progress.practice.drafts)) drafts.set(id, draft);
  for (const q of questions) {
    const item = items[q.id];
    const previous = item?.version || progress.attempts.findLast(a => a.questionId === q.id)?.version || drafts.get(q.id)?.version;
    if (previous && previous !== q.version) {
      items[q.id] = { ...(item || blankItem(previous, at)), version: q.version, updatedAt: at, changes: [...(item?.changes || []), { from: previous, to: q.version, at }] };
      changed = true;
    }
  }
  const versions = new Map(questions.map(q => [q.id, q.version]));
  const updateSession = (session: ExamSession): ExamSession => {
    let updated = false; const drafts = { ...session.drafts };
    for (const [id, draft] of Object.entries(drafts)) {
      const latest = versions.get(id);
      if (!draft.attemptId && draft.version && latest && draft.version !== latest) {
        drafts[id] = { startedAt: at, updatedAt: at, version: latest }; updated = true;
      }
    }
    if (updated) { changed = true; return { ...session, drafts, updatedAt: at }; }
    return session;
  };
  const daily = Object.fromEntries(Object.entries(progress.daily).map(([day, s]) => [day, updateSession(s)]));
  const practice = progress.practice ? updateSession(progress.practice) : undefined;
  return changed ? { ...progress, items, daily, practice } : progress;
}
export type QuestionProgress = { attempts: number; wrong: number; lastAnsweredAt?: string; streak: number; nextReview?: string; firstCorrect?: boolean; versionChanged: boolean; favorite: boolean; uncertain: boolean; note: string };
const groupCache = new WeakMap<ExamAttempt[], Map<string, ExamAttempt[]>>();
function groupedAttempts(attempts: ExamAttempt[]) {
  let groups = groupCache.get(attempts); if (groups) return groups;
  groups = new Map();
  for (const a of attempts) { const group = groups.get(a.questionId) || []; group.push(a); groups.set(a.questionId, group); }
  for (const group of groups.values()) group.sort((a, b) => a.answeredAt.localeCompare(b.answeredAt) || a.id.localeCompare(b.id));
  groupCache.set(attempts, groups); return groups;
}
export function questionProgress(progress: ExamProgress, q: Pick<ExamQuestion, "id" | "version">): QuestionProgress {
  const attempts = groupedAttempts(progress.attempts).get(q.id) || [];
  const item = progress.items[q.id], latestChange = item?.changes.at(-1);
  let streak = 0, nextReview: string | undefined, version = "", everWrong = false;
  for (const attempt of attempts) {
    if (version && attempt.version !== version) { streak = 0; nextReview = undefined; }
    version = attempt.version;
    if (!attempt.correct) { everWrong = true; streak = 0; nextReview = addDays(taipeiDay(attempt.answeredAt), 1); }
    else {
      streak++;
      if (everWrong || item?.changes.some(c => c.to === attempt.version)) nextReview = addDays(taipeiDay(attempt.answeredAt), [3, 7, 14, 30][Math.min(streak - 1, 3)]);
    }
  }
  const pendingChange = !!latestChange && (!attempts.length || attempts.at(-1)!.version !== q.version || attempts.at(-1)!.answeredAt < latestChange.at);
  if (pendingChange) { streak = 0; nextReview = taipeiDay(latestChange!.at); }
  return { attempts: attempts.length, wrong: attempts.filter(a => !a.correct).length, firstCorrect: attempts[0]?.correct, lastAnsweredAt: attempts.at(-1)?.answeredAt, streak, nextReview, versionChanged: pendingChange, favorite: !!item?.favorite, uncertain: !!item?.uncertain, note: item?.note || "" };
}
function hash(value: string) { let n = 2166136261; for (let i = 0; i < value.length; i++) { n ^= value.charCodeAt(i); n = Math.imul(n, 16777619); } return n >>> 0; }
function shuffled<T extends { id: string }>(items: T[], seed: string) { return [...items].sort((a, b) => hash(`${seed}:${a.id}`) - hash(`${seed}:${b.id}`) || a.id.localeCompare(b.id)); }
export function selectDaily(questions: ExamQuestion[], progress: ExamProgress, day: string) {
  const quota = dailyQuota(getDailyGoal(progress));
  const summaries = new Map(questions.map(q => [q.id, questionProgress(progress, q)]));
  const fresh = shuffled(questions.filter(q => !summaries.get(q.id)!.attempts), `${progress.deviceId}:${day}:new`);
  const due = shuffled(questions.filter(q => { const s = summaries.get(q.id)!; return s.wrong > 0 && !!s.nextReview && s.nextReview <= day; }), `${progress.deviceId}:${day}:due`);
  const chosen = [...fresh.slice(0, quota.fresh), ...due.slice(0, quota.wrong)];
  const add = (pool: ExamQuestion[]) => { for (const q of pool) if (chosen.length < quota.total && !chosen.some(c => c.id === q.id)) chosen.push(q); };
  add(fresh);
  const reviews = shuffled(questions.filter(q => summaries.get(q.id)!.attempts > 0), `${progress.deviceId}:${day}:review`).sort((a, b) => {
    const x = summaries.get(a.id)!, y = summaries.get(b.id)!;
    return (x.nextReview || "9999").localeCompare(y.nextReview || "9999");
  });
  add([...due, ...reviews]);
  return shuffled(chosen, `${progress.deviceId}:${day}:order`).map(q => q.id);
}
export function ensureDaily(progress: ExamProgress, questions: ExamQuestion[], now: string): ExamProgress {
  const day = taipeiDay(now);
  if (progress.daily[day] || !questions.length) return progress;
  const goal = getDailyGoal(progress);
  const session: ExamSession = { id: `daily-${day}`, mode: "daily", ids: selectDaily(questions, progress, day), cursor: 0, drafts: {}, createdAt: now, dailyGoal: { total: goal.total, wrongPercent: goal.wrongPercent } };
  return { ...progress, daily: { ...progress.daily, [day]: session } };
}
export function choosePractice(questions: ExamQuestion[], progress: ExamProgress, mode: ExamSession["mode"], seed: string, year?: number, order: "due" | "wrong" = "due") {
  let candidates = questions.filter(q => year === undefined || q.year === year);
  const summaries = new Map(candidates.map(q => [q.id, questionProgress(progress, q)]));
  if (mode === "wrong") candidates = candidates.filter(q => summaries.get(q.id)!.wrong > 0);
  if (mode === "favorites") candidates = candidates.filter(q => summaries.get(q.id)!.favorite);
  if (mode === "year") return [...candidates].sort((a, b) => b.year - a.year || a.number - b.number).map(q => q.id);
  candidates = shuffled(candidates, seed);
  if (mode === "wrong") candidates.sort((a, b) => order === "wrong" ? summaries.get(b.id)!.wrong - summaries.get(a.id)!.wrong : (summaries.get(a.id)!.nextReview || "9999").localeCompare(summaries.get(b.id)!.nextReview || "9999"));
  return candidates.map(q => q.id);
}
export function currentSession(progress: ExamProgress, day: string) { return progress.active === "practice" ? progress.practice : progress.daily[day]; }
export function putSession(progress: ExamProgress, session: ExamSession, day: string): ExamProgress {
  return session.mode === "daily" ? { ...progress, daily: { ...progress.daily, [day]: session } } : { ...progress, practice: session };
}
export function selectChoice(progress: ExamProgress, day: string, question: ExamQuestion, choice: Choice, now: string) {
  const session = currentSession(progress, day); if (!session || session.ids[session.cursor] !== question.id || session.drafts[question.id]?.attemptId || !question.options.some(o => o.key === choice)) return progress;
  const draft = session.drafts[question.id] || { startedAt: now };
  return putSession(progress, { ...session, updatedAt: now, drafts: { ...session.drafts, [question.id]: { ...draft, selected: choice, updatedAt: now, version: question.version } } }, day);
}
export function recordAnswer(progress: ExamProgress, day: string, question: ExamQuestion, at: string, attemptId: string): ExamProgress {
  const session = currentSession(progress, day), draft = session?.drafts[question.id];
  if (!session || session.ids[session.cursor] !== question.id || !draft?.selected || draft.attemptId || (draft.version && draft.version !== question.version) || progress.attempts.some(a => a.id === attemptId)) return progress;
  const next = appendExamAnswer(progress, question, draft.selected, draft.startedAt, at, attemptId);
  return putSession(next, { ...session, updatedAt: at, drafts: { ...session.drafts, [question.id]: { ...draft, attemptId, updatedAt: at } } }, day);
}
export function appendExamAnswer(progress: ExamProgress, question: ExamQuestion, selected: Choice, startedAt: string, at: string, attemptId: string): ExamProgress {
  if (progress.attempts.some(a => a.id === attemptId) || !question.options.some(option => option.key === selected)) return progress;
  const snapshot: QuestionSnapshot = { id: question.id, year: question.year, number: question.number, stem: question.stem, options: question.options, answer: question.answer, explanation: question.explanation, version: question.version, source: question.source };
  const attempt: ExamAttempt = { id: attemptId, questionId: question.id, version: question.version, selected: selected, correctAnswer: question.answer, correct: selected === question.answer, answeredAt: at, durationMs: Math.max(0, Date.parse(at) - Date.parse(startedAt)) };
  const item = progress.items[question.id] || blankItem(question.version, at);
  return { ...progress, items: { ...progress.items, [question.id]: { ...item, version: question.version, updatedAt: at } }, snapshots: { ...progress.snapshots, [`${question.id}@${question.version}`]: progress.snapshots[`${question.id}@${question.version}`] || snapshot }, attempts: [...progress.attempts, attempt] };
}
export function learningStats(progress: ExamProgress, questions: ExamQuestion[], today: string) {
  const current = new Set(questions.map(q => q.id)), practiced = new Set(progress.attempts.map(a => a.questionId));
  const byDay = new Map<string, ExamAttempt[]>();
  for (const a of progress.attempts) { const day = taipeiDay(a.answeredAt), group = byDay.get(day) || []; group.push(a); byDay.set(day, group); }
  const dates = new Set(byDay.keys());
  const first = new Map<string, ExamAttempt>();
  for (const attempt of [...progress.attempts].sort((a, b) => a.answeredAt.localeCompare(b.answeredAt) || a.id.localeCompare(b.id))) if (!first.has(attempt.questionId)) first.set(attempt.questionId, attempt);
  let streak = 0, day = dates.has(today) ? today : addDays(today, -1);
  while (dates.has(day)) { streak++; day = addDays(day, -1); }
  const todayAttempts = byDay.get(today) || [];
  return { today: new Set(todayAttempts.map(a => a.questionId)).size, practiced: practiced.size, attempts: progress.attempts.length, firstAccuracy: first.size ? [...first.values()].filter(a => a.correct).length / first.size : null, accuracy: progress.attempts.length ? progress.attempts.filter(a => a.correct).length / progress.attempts.length : null, completed: [...practiced].filter(id => current.has(id)).length, total: current.size, due: questions.filter(q => { const s = questionProgress(progress, q); return !!s.nextReview && s.nextReview <= today; }).length, wrongDue: questions.filter(q => { const s = questionProgress(progress, q); return s.wrong > 0 && !!s.nextReview && s.nextReview <= today; }).length, streak, years: [...new Set(questions.map(q => q.year))].sort((a, b) => b - a).map(year => { const qs = questions.filter(q => q.year === year); return { year, total: qs.length, completed: qs.filter(q => practiced.has(q.id)).length }; }), days: Array.from({ length: 30 }, (_, i) => { const day = addDays(today, i - 29), attempts = byDay.get(day) || []; return { day, questions: new Set(attempts.map(a => a.questionId)).size, attempts: attempts.length }; }) };
}
