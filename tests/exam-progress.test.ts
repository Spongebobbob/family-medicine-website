import test from "node:test";
import assert from "node:assert/strict";
import { examStorageKey, type Choice, type ExamProgress, type ExamQuestion } from "../src/lib/exam-model";
import { addDays, choosePractice, dailyQuota, ensureDaily, getDailyGoal, learningStats, newProgress, questionProgress, reconcileVersions, recordAnswer, selectChoice, selectDaily, setDailyGoal, taipeiDay } from "../src/lib/exam-progress";
import { loadProgress, mergeProgress, parseProgress, saveProgress } from "../src/lib/exam-storage";
const at = "2026-12-03T02:00:00.000Z";
const day = "2026-12-03";
const q = (n: number): ExamQuestion => ({ id: `114-${n}`, year: 114, number: n, stem: `純格式測試題目 ${n}`, options: ["A", "B", "C", "D"].map(key => ({ key: key as Choice, text: `原始選項 ${key}` })), answer: "D", explanation: "", assets: [], source: { pageId: "00000000-0000-0000-0000-000000000001", blockId: "00000000-0000-0000-0000-000000000002", url: "https://www.notion.so/00000000000000000000000000000001" }, version: "1".repeat(64) });
let counter = 0;
function answer(p: ExamProgress, question: ExamQuestion, selected: Choice, time = at) {
  const s = { id: `practice-${++counter}`, mode: "random" as const, ids: [question.id], cursor: 0, drafts: {}, createdAt: time };
  p = { ...p, active: "practice", practice: s };
  p = selectChoice(p, taipeiDay(time), question, selected, time);
  return recordAnswer(p, taipeiDay(time), question, new Date(Date.parse(time) + 12000).toISOString(), `attempt-${counter}`);
}
class MemoryStorage {
  data = new Map<string, string>();
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { this.data.set(key, value); }
}

test("Taipei days, leap years and midnight boundaries do not use device timezone", () => {
  assert.equal(taipeiDay("2026-12-02T15:59:59Z"), "2026-12-02");
  assert.equal(taipeiDay("2026-12-02T16:00:00Z"), "2026-12-03");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});
test("daily assignment defaults to fifteen unattempted and five due wrong questions, stable IDs and ordering", () => {
  const questions = Array.from({ length: 40 }, (_, i) => q(i + 1));
  let p = newProgress("device-unit-test");
  for (const question of questions.slice(0, 8)) p = answer(p, question, "A", "2026-12-01T02:00:00.000Z");
  const ids = selectDaily(questions, p, day);
  assert.equal(ids.length, 20); assert.equal(new Set(ids).size, 20);
  assert.equal(ids.filter(id => Number(id.split("-")[1]) <= 8).length, 5);
  assert.equal(ids.filter(id => Number(id.split("-")[1]) > 8).length, 15);
  assert.deepEqual(selectDaily([...questions].reverse(), p, day), ids);
  p = ensureDaily(p, questions, at);
  const original = p.daily[day].ids;
  assert.deepEqual(ensureDaily(p, [...questions, q(99)], "2026-12-03T10:00:00.000Z").daily[day].ids, original);
  assert.equal(ensureDaily(p, questions, "2026-12-03T16:00:00.000Z").daily["2026-12-04"].ids.length, 20);
});
test("missing due wrong questions are replaced by new questions, then other reviews without duplicates", () => {
  const questions = Array.from({ length: 8 }, (_, i) => q(i + 1));
  assert.equal(selectDaily(questions, newProgress("device"), day).length, 8);
  let p = newProgress("device"); for (const question of questions.slice(0, 7)) p = answer(p, question, "D");
  const ids = selectDaily(questions, p, day);
  assert.equal(ids.length, 8); assert.ok(ids.includes(q(8).id)); assert.equal(new Set(ids).size, 8);
  assert.equal(selectDaily([q(1), q(2)], p, day).length, 2);
});
test("selecting is not answering; confirmation is exactly once and preserves elapsed time and selection", () => {
  const question = q(1); let p = ensureDaily(newProgress("device"), [question], at);
  assert.equal(recordAnswer(p, day, question, at, "unselected"), p);
  p = selectChoice(p, day, question, "A", at);
  assert.equal(p.attempts.length, 0);
  p = recordAnswer(p, day, question, "2026-12-03T02:00:15.000Z", "confirmed");
  assert.equal(p.attempts[0].selected, "A"); assert.equal(p.attempts[0].durationMs, 15000); assert.equal(p.attempts[0].correct, false);
  assert.equal(recordAnswer(p, day, question, at, "double-click"), p);
  assert.equal(selectChoice(p, day, question, "D", at), p);
});
test("wrong answers schedule tomorrow, correct reviews advance 3/7/14/30 days and another wrong resets", () => {
  const question = q(1); let p = answer(newProgress("device"), question, "A");
  assert.equal(questionProgress(p, question).nextReview, "2026-12-04");
  for (const [time, due, streak] of [["2026-12-04", "2026-12-07", 1], ["2026-12-07", "2026-12-14", 2], ["2026-12-14", "2026-12-28", 3], ["2026-12-28", "2027-01-27", 4]] as const) {
    p = answer(p, question, "D", `${time}T02:00:00.000Z`);
    assert.equal(questionProgress(p, question).nextReview, due); assert.equal(questionProgress(p, question).streak, streak);
  }
  p = answer(p, question, "B", "2026-12-29T02:00:00.000Z");
  assert.equal(questionProgress(p, question).nextReview, "2026-12-30"); assert.equal(questionProgress(p, question).streak, 0); assert.equal(questionProgress(p, question).wrong, 2);
});
test("version updates retain old judgments/snapshots, flag change and schedule renewed review", () => {
  const old = q(1), updated = { ...old, stem: "新版格式測試題幹", version: "2".repeat(64), answer: "B" as Choice };
  let p = answer(newProgress("device"), old, "A");
  p = reconcileVersions(p, [updated], "2026-12-04T02:00:00.000Z");
  assert.equal(questionProgress(p, updated).versionChanged, true); assert.equal(questionProgress(p, updated).nextReview, "2026-12-04");
  p = answer(p, updated, "B", "2026-12-04T03:00:00.000Z");
  assert.equal(p.attempts[0].correctAnswer, "D"); assert.equal(p.attempts[0].correct, false);
  assert.equal(p.snapshots[`${old.id}@${old.version}`].stem, old.stem);
  assert.equal(questionProgress(p, updated).streak, 1); assert.equal(questionProgress(p, updated).nextReview, "2026-12-07");
  assert.equal(learningStats(p, [updated], "2026-12-04").firstAccuracy, 0);
  assert.equal(learningStats(p, [updated], "2026-12-04").accuracy, .5);
});
test("unconfirmed drafts are cleared when the source version changes, daily IDs remain unchanged", () => {
  const old = q(1), updated = { ...old, version: "2".repeat(64) };
  let p = ensureDaily(newProgress("device"), [old], at);
  p = selectChoice(p, day, old, "A", at);
  p = reconcileVersions(p, [updated], "2026-12-03T03:00:00.000Z");
  assert.deepEqual(p.daily[day].ids, [old.id]); assert.equal(p.daily[day].drafts[old.id].selected, undefined);
});
test("completion statistics count distinct questions, first attempts and Taipei streaks", () => {
  const questions = [q(1), q(2), q(3)]; let p = answer(newProgress("device"), questions[0], "A", "2026-12-01T02:00:00.000Z");
  p = answer(p, questions[0], "D", "2026-12-02T02:00:00.000Z");
  p = answer(p, questions[0], "D"); p = answer(p, questions[1], "D");
  const stats = learningStats(p, questions, day);
  assert.equal(stats.completed, 2); assert.equal(stats.total, 3); assert.equal(stats.attempts, 4); assert.equal(stats.practiced, 2); assert.equal(stats.today, 2);
  assert.equal(stats.firstAccuracy, .5); assert.equal(stats.accuracy, .75); assert.equal(stats.streak, 3); assert.equal(stats.days.length, 30);
  assert.equal(learningStats(p, questions, "2026-12-04").streak, 3);
  assert.equal(learningStats(p, questions, "2026-12-05").streak, 0);
});
test("wrong-only and favorites queues respect sorting, source order and year selection", () => {
  const qs = [q(1), q(2), q(3)]; let p = answer(newProgress("device"), qs[0], "A");
  p = answer(p, qs[1], "A"); p = answer(p, qs[1], "A");
  p.items[qs[2].id] = { favorite: true, uncertain: true, note: "私人筆記", updatedAt: at, version: qs[2].version, changes: [] };
  assert.deepEqual(choosePractice(qs, p, "wrong", "seed", undefined, "wrong"), [qs[1].id, qs[0].id]);
  assert.deepEqual(choosePractice(qs, p, "favorites", "seed"), [qs[2].id]);
  assert.deepEqual(choosePractice([...qs].reverse(), p, "year", "seed", 114), qs.map(q => q.id));
  assert.equal(choosePractice(qs, p, "year", "seed", 113).length, 0);
  const older = { ...q(1), id: "113-1", year: 113 };
  assert.deepEqual(choosePractice([older, ...qs], p, "year", "seed"), [...qs.map(q => q.id), older.id]);
});
test("storage reload/export/import preserves daily order, partial answers, notes and history across bank changes", () => {
  const store = new MemoryStorage(), qs = [q(1), q(2), q(3)]; let p = ensureDaily(newProgress("device"), qs, at);
  const current = qs.find(q => q.id === p.daily[day].ids[0])!;
  p = selectChoice(p, day, current, "B", at); p = saveProgress(store, p);
  const restored = loadProgress(store, "different-device-id"); assert.deepEqual(JSON.parse(JSON.stringify(restored.daily[day])), JSON.parse(JSON.stringify(p.daily[day]))); assert.equal(restored.attempts.length, 0);
  p = recordAnswer(restored, day, current, "2026-12-03T02:00:12.000Z", "answer-saved");
  p.items[current.id].note = "<script>個人筆記會作文字顯示</script>"; p.items[current.id].favorite = true;
  p = saveProgress(store, p);
  const imported = parseProgress(JSON.stringify(p));
  assert.equal(imported.items[current.id].favorite, true); assert.equal(imported.items[current.id].note, p.items[current.id].note);
  assert.equal(imported.attempts.length, 1); assert.deepEqual(imported.daily[day].ids, p.daily[day].ids);
  assert.equal(ensureDaily(imported, [q(99)], at).daily[day].ids.length, 3);
});
test("read-before-write merges another tab's attempts without reverting changed choices or cursor", () => {
  const store = new MemoryStorage(), question = q(1); let p = ensureDaily(newProgress("device"), [question, q(2)], at);
  const current = p.daily[day].ids[0] === question.id ? question : q(2);
  p = saveProgress(store, selectChoice(p, day, current, "A", at));
  p = saveProgress(store, selectChoice(p, day, current, "B", "2026-12-03T02:00:01.000Z"));
  assert.equal(p.daily[day].drafts[current.id].selected, "B");
  const other = answer(loadProgress(store, "ignored"), q(99), "D");
  saveProgress(store, other);
  p.daily[day].cursor = 1; p.daily[day].updatedAt = "2026-12-03T02:01:00.000Z"; p = saveProgress(store, p);
  p.daily[day].cursor = 0; p.daily[day].updatedAt = "2026-12-03T02:02:00.000Z"; p = saveProgress(store, p);
  assert.equal(p.daily[day].cursor, 0); assert.ok(p.attempts.some(a => a.questionId === q(99).id));
});
test("invalid, inconsistent or hostile imports fail before stored data is changed", () => {
  const p = answer(newProgress("device"), q(1), "A"), store = new MemoryStorage(); saveProgress(store, p);
  const before = store.getItem(examStorageKey);
  const bad = JSON.parse(JSON.stringify(p)); bad.attempts[0].correct = true;
  for (const input of ["invalid-json", JSON.stringify({ schema: 999 }), JSON.stringify(bad), JSON.stringify({ ...p, items: { constructor: {} } }), JSON.stringify({ ...p, attempts: [...p.attempts, ...p.attempts] })]) assert.throws(() => parseProgress(input));
  assert.equal(store.getItem(examStorageKey), before);
  const conflicting = JSON.parse(JSON.stringify(p)); conflicting.attempts[0].durationMs++;
  assert.throws(() => mergeProgress(p, conflicting));
  const quota = { getItem: () => null, setItem: () => { throw new Error("quota"); } };
  assert.throws(() => saveProgress(quota, p));
});

test("a newer personal note from an older tab cannot roll back observed question versions", () => {
  const old = q(1), updated = { ...old, version: "2".repeat(64), answer: "B" as Choice };
  const original = answer(newProgress("device"), old, "A");
  const current = reconcileVersions(original, [updated], "2026-12-04T02:00:00.000Z");
  const stale = JSON.parse(JSON.stringify(original)) as ExamProgress;
  stale.items[old.id].note = "另一分頁較新的筆記"; stale.items[old.id].updatedAt = "2026-12-04T03:00:00.000Z";
  const merged = mergeProgress(current, stale);
  assert.equal(merged.items[old.id].version, updated.version);
  assert.equal(merged.items[old.id].note, "另一分頁較新的筆記");
  assert.equal(reconcileVersions(merged, [updated], "2026-12-04T04:00:00.000Z"), merged);
  assert.equal(merged.attempts[0].correctAnswer, "D");
});

test("custom daily totals and percentages include 0/100 percent and round whole-question quotas", () => {
  const qs = Array.from({ length: 240 }, (_, i) => q(i + 1)); let p = newProgress("custom-goal-device");
  for (const question of qs.slice(0, 120)) p = answer(p, question, "A", "2026-12-01T02:00:00.000Z");
  for (const [total, wrongPercent, wrong] of [[20, 25, 5], [30, 50, 15], [7, 40, 3], [1, 0, 0], [1, 100, 1], [100, 0, 0], [100, 100, 100]]) {
    const updated = setDailyGoal(p, { total, wrongPercent }, at), ids = selectDaily(qs, updated, day);
    assert.equal(ids.length, total); assert.equal(new Set(ids).size, total);
    assert.equal(ids.filter(id => Number(id.split("-")[1]) <= 120).length, wrong);
    assert.deepEqual(selectDaily([...qs].reverse(), updated, day), ids);
  }
  assert.deepEqual(dailyQuota({ total: 7, wrongPercent: 40 }), { total: 7, wrong: 3, fresh: 4 });
});

test("insufficient due wrong questions use fresh replacements and do not pull tomorrow's wrong reviews early", () => {
  const qs = Array.from({ length: 40 }, (_, i) => q(i + 1)); let p = newProgress("due-replacements");
  for (const question of qs.slice(0, 3)) p = answer(p, question, "A", "2026-12-01T02:00:00.000Z");
  for (const question of qs.slice(3, 6)) p = answer(p, question, "A", at);
  const ids = selectDaily(qs, p, day);
  assert.equal(ids.length, 20);
  assert.equal(ids.filter(id => Number(id.split("-")[1]) <= 3).length, 3);
  assert.equal(ids.filter(id => Number(id.split("-")[1]) > 6).length, 17);
  assert.equal(ids.some(id => [4, 5, 6].includes(Number(id.split("-")[1]))), false);
});

test("changing a goal preserves today's questions, confirmed answers and cursor; next Taipei day uses the new goal", () => {
  const qs = Array.from({ length: 40 }, (_, i) => q(i + 1));
  for (const legacy of [false, true]) {
    let p = ensureDaily(newProgress("preserved-goal-device"), qs, at);
    if (legacy) { p.daily[day].ids = p.daily[day].ids.slice(0, 5); delete p.daily[day].dailyGoal; }
    const first = qs.find(q => q.id === p.daily[day].ids[0])!;
    p = recordAnswer(selectChoice(p, day, first, "D", at), day, first, at, `saved-${legacy}`);
    p.daily[day].cursor = 1;
    const original = JSON.parse(JSON.stringify(p.daily[day]));
    const oldBackup = parseProgress(JSON.stringify(p));
    assert.deepEqual(getDailyGoal(oldBackup), { total: 20, wrongPercent: 25 });
    p = setDailyGoal(p, { total: 8, wrongPercent: 50 }, "2026-12-03T03:00:00.000Z");
    p = ensureDaily(parseProgress(JSON.stringify(p)), qs, "2026-12-03T15:59:59.000Z");
    assert.deepEqual(JSON.parse(JSON.stringify(p.daily[day])), original);
    assert.equal(p.attempts.length, 1); assert.equal(p.daily[day].cursor, 1);
    p = ensureDaily(p, qs, "2026-12-03T16:00:00.000Z");
    assert.equal(p.daily["2026-12-04"].ids.length, 8);
    assert.deepEqual(p.daily["2026-12-04"].dailyGoal, { total: 8, wrongPercent: 50 });
    assert.deepEqual(JSON.parse(JSON.stringify(p.daily[day])), original);
  }
});

test("daily settings survive reload and backup merge without stale tabs or older imports resetting them", () => {
  const store = new MemoryStorage(), qs = Array.from({ length: 25 }, (_, i) => q(i + 1));
  const original = ensureDaily(newProgress("settings-storage"), qs, at);
  const a = setDailyGoal(original, { total: 30, wrongPercent: 40 }, at);
  saveProgress(store, a);
  assert.equal(loadProgress(store, "ignored").dailySettings?.total, 30);
  const latest = setDailyGoal(loadProgress(store, "ignored"), { total: 15, wrongPercent: 0 }, "2026-12-03T03:00:00.000Z");
  saveProgress(store, latest); saveProgress(store, a); saveProgress(store, original);
  const restored = loadProgress(store, "ignored"), imported = parseProgress(JSON.stringify(restored));
  assert.deepEqual(imported.dailySettings, latest.dailySettings);
  assert.deepEqual(imported.daily[day].dailyGoal, { total: 20, wrongPercent: 25 });
  assert.deepEqual(mergeProgress(a, latest).dailySettings, mergeProgress(latest, a).dailySettings);
  const sameTime = setDailyGoal(original, { total: 25, wrongPercent: 20 }, at);
  assert.deepEqual(mergeProgress(a, sameTime).dailySettings, mergeProgress(sameTime, a).dailySettings);
  const future = setDailyGoal(original, { total: 40, wrongPercent: 50 }, "2027-01-01T00:00:00.000Z");
  const edited = setDailyGoal(future, { total: 10, wrongPercent: 20 }, at);
  assert.equal(mergeProgress(future, edited).dailySettings?.total, 10);
  const withoutMillis = { ...a, dailySettings: { ...a.dailySettings!, updatedAt: "2026-12-03T02:00:00Z" } };
  const withMillis = setDailyGoal(a, { total: 9, wrongPercent: 10 }, "2026-12-03T02:00:00.001Z");
  assert.equal(mergeProgress(withoutMillis, withMillis).dailySettings?.total, 9);
});

test("invalid daily preferences or oversized daily backups fail without changing stored progress", () => {
  const p = ensureDaily(newProgress("valid-settings"), Array.from({ length: 25 }, (_, i) => q(i + 1)), at);
  for (const goal of [{ total: 0, wrongPercent: 25 }, { total: 101, wrongPercent: 25 }, { total: 20.5, wrongPercent: 25 }, { total: 20, wrongPercent: -1 }, { total: 20, wrongPercent: 101 }, { total: 20, wrongPercent: 2.5 }, { total: NaN, wrongPercent: 25 }]) {
    assert.throws(() => setDailyGoal(p, goal, at));
    assert.throws(() => parseProgress(JSON.stringify({ ...p, dailySettings: { ...goal, updatedAt: at } })));
  }
  const noSnapshot = JSON.parse(JSON.stringify(p)); delete noSnapshot.daily[day].dailyGoal;
  assert.throws(() => parseProgress(JSON.stringify(noSnapshot)));
  const oversized = JSON.parse(JSON.stringify(p)); oversized.daily[day].dailyGoal.total = 10;
  assert.throws(() => parseProgress(JSON.stringify(oversized)));
  assert.equal(p.dailySettings, undefined); assert.equal(p.daily[day].ids.length, 20);
});
