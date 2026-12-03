import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ExamImportReport } from "../src/components/learning/exam-import-report";
import type { ExamBank } from "../src/lib/exam-model";

test("annual report counts conflicting question numbers once and separates duplicate copies and missing IDs", () => {
  const bank: ExamBank = { questions: [], partial: false, syncedAt: null, reports: [{ year: 113, title: "113", pageId: "00000000-0000-0000-0000-000000000001", imported: 120, quarantined: 4, unassignedRecords: 1, mergedDuplicates: 115, deduplicatedNumbers: [1, 2], missing: [125], warnings: [], syncedAt: "", issues: [
    { id: "one-a", year: 113, number: 3, reasons: ["原文內容不同"], raw: "第一個來源", sourceUrl: "https://www.notion.so/a" },
    { id: "one-b", year: 113, number: 3, reasons: ["答案衝突"], raw: "第二個來源", sourceUrl: "https://www.notion.so/b" },
    { id: "two-a", year: 113, number: 4, reasons: ["選項缺少"], raw: "第三個來源", sourceUrl: "https://www.notion.so/c" },
    { id: "two-b", year: 113, number: 4, reasons: ["選項缺少"], raw: "第四個來源", sourceUrl: "https://www.notion.so/d" },
    { id: "missing", year: 113, number: 125, reasons: ["缺題號"], raw: "", sourceUrl: "https://www.notion.so/e" },
    { id: "unlocated", year: 113, reasons: ["無法確認題號"], raw: "原始編號受損的片段", sourceUrl: "https://www.notion.so/f" },
  ] }] };
  const html = renderToStaticMarkup(createElement(ExamImportReport, { bank }));
  assert.match(html, /待確認 2 個題號/);
  assert.match(html, /缺題號 1 個/);
  assert.match(html, /合併 115 筆/);
  assert.match(html, /無法定位 1 筆/);
  assert.match(html, /兩者不可相加當成額外題數/);
  assert.equal((html.match(/<summary>第 3 題/g) || []).length, 1);
  assert.match(html, /核對原文 1/);
  assert.match(html, /核對原文 2/);
  assert.doesNotMatch(html, /隔離 4 筆|<summary>第 125 題/);
});
