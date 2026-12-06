import test from "node:test";
import assert from "node:assert/strict";
import { createElement, act } from "react";
import { Window } from "happy-dom";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { examStorageKey, type ExamBank, type ExamQuestion } from "../src/lib/exam-model";
import { parseProgress } from "../src/lib/exam-storage";
import { taipeiDay } from "../src/lib/exam-progress";

test("exam UI hides answers, confirms exactly once, saves real LocalStorage and resumes after remount", async () => {
  // In-memory component DOM, not a browser automation channel or live user page.
  const win = new Window({ url: "https://fmdoc-component.test/learning/exam/" });
  for (const name of ["document", "navigator", "Node", "HTMLElement", "HTMLInputElement", "HTMLTextAreaElement", "Event", "MouseEvent", "InputEvent", "StorageEvent", "File", "localStorage"]) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: (win as unknown as Record<string, unknown>)[name] });
  Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: win });
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", { configurable: true, value: true });
  Object.defineProperty(win.navigator, "locks", { configurable: true, value: { request: async (_name: string, callback: () => unknown) => callback() } });
  const { createRoot } = await import("react-dom/client");
  const { ExamApp } = await import("../src/components/learning/exam-app");
  const questions: ExamQuestion[] = Array.from({ length: 30 }, (_, i) => ({ id: `114-${i + 1}`, year: 114, number: i + 1, stem: `純合成介面測試題目 ${i + 1}`, options: ["A", "B", "C", "D"].map(key => ({ key: key as "A" | "B" | "C" | "D", text: `合成選項${key}` })), answer: "D", explanation: "", assets: [], source: { pageId: "00000000-0000-0000-0000-000000000001", blockId: "00000000-0000-0000-0000-000000000002", url: "https://www.notion.so/00000000000000000000000000000001" }, version: "1".repeat(64) }));
  const bank: ExamBank = { questions, reports: [{ year: 114, pageId: questions[0].source.pageId, title: "114", imported: 30, quarantined: 0, missing: [], issues: [], warnings: [], syncedAt: new Date().toISOString() }], syncedAt: new Date().toISOString(), partial: false };
  const originalFetch = globalThis.fetch;
  const originalCreateUrl = URL.createObjectURL, originalRevokeUrl = URL.revokeObjectURL, originalAnchorClick = win.HTMLAnchorElement.prototype.click;
  const originalScroll = win.HTMLElement.prototype.scrollIntoView;
  const scrolls: { text: string; className: string }[] = [];
  win.HTMLElement.prototype.scrollIntoView = function () { scrolls.push({ text: this.textContent || "", className: this.className }); };
  globalThis.fetch = async () => Response.json(bank);
  const router = { refresh() {}, push() {}, replace() {}, back() {}, forward() {}, prefetch: async () => {} } as unknown as AppRouterInstance;
  const container = document.createElement("div"); document.body.append(container);
  let root = createRoot(container);
  const mount = async () => { await act(async () => { root.render(createElement(AppRouterContext.Provider, { value: router }, createElement(ExamApp))); await new Promise(resolve => setTimeout(resolve, 25)); }); };
  const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 25)); });
  const saved = () => parseProgress(localStorage.getItem(examStorageKey)!);
  const button = (label: string) => [...container.querySelectorAll("button")].find(b => b.textContent === label)!;
  try {
    await mount(); await settle();
    const day = taipeiDay(), assignment = [...saved().daily[day].ids], firstId = assignment[0];
    bank.questions.find(q => q.id === assignment[1])!.explanation = "原文提供的合成解析，必須保留。";
    bank.questions.find(q => q.id === assignment[2])!.assets = [{ position: "explanation", pageId: questions[0].source.pageId, block: { id: "00000000-0000-0000-0000-000000000003", parentId: questions[0].source.pageId, type: "table", text: [], children: [{ id: "00000000-0000-0000-0000-000000000004", parentId: "00000000-0000-0000-0000-000000000003", type: "table_row", text: [], children: [], cells: [[{ text: "只有表格的合成解析", annotations: {} }]] }] } }];
    assert.equal(assignment.length, 20); assert.ok(container.querySelector(".exam-stem"));
    const heading = container.querySelector(".exam-daily-heading")!;
    assert.doesNotMatch(heading.textContent!, /Asia\/Taipei|今日目標|新題|到期錯題/);
    assert.match(heading.textContent!, /完成 0／20 題/);
    const bottom = container.querySelector(".exam-bottom-controls")!;
    assert.equal(container.querySelector(".exam-app")!.lastElementChild, bottom);
    assert.ok(bottom.querySelector(".exam-nav")); assert.ok(bottom.querySelector(".exam-daily-settings"));
    assert.equal(heading.querySelector(".exam-daily-settings"), null);
    assert.equal(container.querySelector<HTMLInputElement>("#exam-daily-total")!.value, "20");
    assert.equal(container.querySelector<HTMLInputElement>("#exam-daily-ratio")!.value, "25");
    assert.equal(container.querySelectorAll(".exam-option.correct, .exam-option.incorrect").length, 0);
    assert.equal(container.querySelector("#exam-personal-note"), null);
    assert.equal(button("確認答案").disabled, true); assert.doesNotMatch(container.textContent!, /尚無解析/);
    await act(async () => { container.querySelector<HTMLInputElement>('input[type="radio"][value="A"]')!.click(); }); await settle();
    assert.equal(button("確認答案").disabled, false); assert.equal(saved().attempts.length, 0);
    await act(async () => { button("確認答案").click(); }); await settle();
    assert.equal(saved().attempts.length, 1); assert.equal(saved().attempts[0].correct, false);
    assert.equal(container.querySelectorAll(".exam-option.correct").length, 1); assert.equal(container.querySelectorAll(".exam-option.incorrect").length, 1);
    assert.doesNotMatch(container.textContent!, /尚無解析/);
    assert.equal(container.querySelector(".exam-result h3"), null);
    assert.equal(scrolls.length, 0);
    await act(async () => { container.querySelector<HTMLButtonElement>(".exam-personal button")!.click(); }); await settle();
    assert.equal(saved().items[firstId].favorite, true);
    const textarea = container.querySelector<HTMLTextAreaElement>("#exam-personal-note")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(textarea, "此為合成個人筆記 <script>不執行</script>");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    }); await settle();
    assert.match(saved().items[firstId].note, /合成個人筆記/); assert.equal(container.querySelector("script"), null);
    await act(async () => { button("下一題").click(); }); await settle();
    assert.equal(saved().daily[day].cursor, 1);
    assert.equal(scrolls.at(-1)?.className, "exam-practice");
    assert.ok(scrolls.at(-1)?.text.includes(bank.questions.find(q => q.id === assignment[1])!.stem));
    assert.equal(document.activeElement, container.querySelector(".exam-stem"));
    assert.equal(container.querySelector(".exam-explanation"), null);
    const changeNumber = async (id: string, value: string) => {
      const input = container.querySelector<HTMLInputElement>(`#${id}`)!;
      await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); }); await settle();
    };
    await changeNumber("exam-daily-total", "0");
    assert.equal(button("儲存每日設定").disabled, true); assert.equal(saved().dailySettings, undefined);
    await changeNumber("exam-daily-total", "7"); await changeNumber("exam-daily-ratio", "40");
    assert.match(container.textContent!, /每日 7 題：優先 4 題新題、3 題到期錯題/);
    await act(async () => { button("儲存每日設定").click(); }); await settle();
    assert.equal(saved().dailySettings?.total, 7); assert.equal(saved().dailySettings?.wrongPercent, 40);
    assert.deepEqual(saved().daily[day].ids, assignment); assert.equal(saved().daily[day].cursor, 1); assert.equal(saved().attempts.length, 1);
    assert.deepEqual(saved().daily[day].dailyGoal, { total: 20, wrongPercent: 25 });
    assert.match(container.textContent!, /設定已保存在此瀏覽器/);
    await act(async () => root.unmount()); root = createRoot(container); await mount(); await settle();
    assert.deepEqual(saved().daily[day].ids, assignment); assert.equal(saved().daily[day].cursor, 1);
    assert.equal(saved().attempts.length, 1); assert.match(container.textContent!, /第 2／20 題/);
    assert.equal(container.querySelector<HTMLInputElement>("#exam-daily-total")!.value, "7");
    assert.equal(container.querySelector<HTMLInputElement>("#exam-daily-ratio")!.value, "40");
    // The rendered source changes, but historical results and the day's queue do not.
    const changed = bank.questions.find(q => q.id === firstId)!;
    changed.version = "2".repeat(64); changed.answer = "B"; changed.stem = "純合成新版題幹";
    await act(async () => { button("同步題庫").click(); }); await settle();
    assert.deepEqual(saved().daily[day].ids, assignment); assert.equal(saved().attempts[0].correctAnswer, "D");
    assert.ok(saved().items[firstId].changes.length); assert.match(container.textContent!, /版本更新/);
    let exported: Blob | undefined;
    URL.createObjectURL = blob => { exported = blob as Blob; return "blob:component-test-export"; };
    URL.revokeObjectURL = () => {};
    win.HTMLAnchorElement.prototype.click = () => {};
    await act(async () => { button("匯出 JSON 備份").click(); });
    assert.ok(exported);
    const backup = parseProgress(await exported.text());
    assert.equal(backup.attempts.length, 1); assert.equal(backup.attempts[0].correctAnswer, "D");
    assert.equal(backup.dailySettings?.total, 7); assert.equal(backup.dailySettings?.wrongPercent, 40);
    backup.items[firstId].note = "匯入備份的合成筆記"; backup.items[firstId].favorite = false; backup.items[firstId].updatedAt = new Date(Date.now() + 50).toISOString();
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const importFile = async (raw: string) => {
      Object.defineProperty(input, "files", { configurable: true, value: [new File([raw], "test-backup.json", { type: "application/json" })] });
      await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); }); await settle();
    };
    await importFile(JSON.stringify(backup));
    assert.equal(saved().items[firstId].note, "匯入備份的合成筆記"); assert.equal(saved().items[firstId].favorite, false);
    assert.equal(saved().attempts.length, 1); assert.deepEqual(saved().daily[day].ids, assignment);
    const beforeInvalid = localStorage.getItem(examStorageKey);
    await importFile("{}");
    assert.equal(localStorage.getItem(examStorageKey), beforeInvalid); assert.match(container.textContent!, /未匯入，原有資料保留/);
    // The saved future goal does not shorten today's queue, and finishing the
    // entire daily assignment never prevents an additional practice round.
    for (let i = 1; i < assignment.length; i++) {
      await act(async () => { container.querySelector<HTMLInputElement>('input[type="radio"][value="D"]')!.click(); }); await settle();
      await act(async () => { button("確認答案").click(); }); await settle();
      if (i === 1) assert.equal(container.querySelector(".exam-explanation")!.textContent, "原文提供的合成解析，必須保留。");
      if (i === 2) { assert.equal(container.querySelector(".exam-result h3")!.textContent, "解析"); assert.match(container.querySelector(".exam-result .notion-table")!.textContent!, /只有表格的合成解析/); }
      await act(async () => { button(i + 1 === assignment.length ? "完成本次練習" : "下一題").click(); }); await settle();
    }
    assert.equal(saved().attempts.length, 20); assert.match(container.textContent!, /本次練習完成/);
    await act(async () => { button("追加練習").click(); }); await settle();
    await act(async () => { button("開始練習").click(); }); await settle();
    await act(async () => { container.querySelector<HTMLInputElement>('input[type="radio"][value="D"]')!.click(); }); await settle();
    await act(async () => { button("確認答案").click(); }); await settle();
    assert.equal(saved().attempts.length, 21); assert.equal(saved().dailySettings?.total, 7);
    // A saved wrong-answer note must not reveal hints in a new review attempt,
    // even after selecting an option or restoring an unfinished attempt.
    await act(async () => { button("錯題複習").click(); }); await settle();
    await act(async () => { button("開始練習").click(); }); await settle();
    const noteBeforeReview = saved().items[firstId].note;
    assert.ok(noteBeforeReview);
    assert.equal(saved().practice?.ids[0], firstId);
    assert.equal(container.querySelector("#exam-personal-note"), null);
    assert.equal(container.innerHTML.includes(noteBeforeReview), false);
    await act(async () => { container.querySelector<HTMLInputElement>('input[type="radio"][value="B"]')!.click(); }); await settle();
    assert.equal(container.querySelector("#exam-personal-note"), null);
    await act(async () => root.unmount()); root = createRoot(container); await mount(); await settle();
    assert.equal(container.querySelector("#exam-personal-note"), null);
    assert.equal(container.innerHTML.includes(noteBeforeReview), false);
    const beforeReviewAnswer = saved().attempts.length;
    await act(async () => { button("確認答案").click(); }); await settle();
    assert.equal(saved().attempts.length, beforeReviewAnswer + 1);
    assert.equal(container.querySelector<HTMLTextAreaElement>("#exam-personal-note")!.value, noteBeforeReview);
    assert.equal(saved().items[firstId].note, noteBeforeReview);
  } finally { await act(async () => root.unmount()); globalThis.fetch = originalFetch; URL.createObjectURL = originalCreateUrl; URL.revokeObjectURL = originalRevokeUrl; win.HTMLAnchorElement.prototype.click = originalAnchorClick; win.HTMLElement.prototype.scrollIntoView = originalScroll; await win.happyDOM.close(); }
});
