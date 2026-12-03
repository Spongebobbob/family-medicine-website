import test from "node:test";
import assert from "node:assert/strict";
import { parseExamYear, yearFromTitle } from "../src/lib/exam-parser";
import { type NoteBlock, type NotionCatalog, type NotionNote } from "../src/lib/learning-notion-model";
import { examAnnualPageIds } from "../src/lib/exam-model";
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const paragraph = (n: number, text: string): NoteBlock => ({ id: id(n), parentId: id(1), type: "paragraph", text: [{ text, annotations: {} }], children: [] });
const note = (n: number, title: string, blocks: NoteBlock[]): NotionNote => ({ id: id(n), parentId: null, pathIds: [id(1), id(n)], title, blocks, searchText: "", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-03T00:00:00Z" });
const catalog = (...notes: NotionNote[]): NotionCatalog => ({ roots: [id(1)], notes, syncedAt: "2026-12-03T00:00:00Z" });
const q = (n: number, prefix = "（D）", options = "（A）甲選項（B）乙選項（C）丙選項（D）丁選項") => `${prefix}${n}. 以下為格式測試題幹，請依原文作答？\n${options}`;
const parse = (text: string) => parseExamYear(catalog(note(1, "114", [paragraph(10, text)])), 114, "114", id(1));

test("exam parser preserves original medical-free test prose, same-line choices, case and bracket variants", () => {
  const result = parse(`${q(1)}\n${q(2, "(c)")}\n${q(3, "（（Ｂ）")}`);
  assert.deepEqual(result.questions.map(q => [q.id, q.answer]), [["114-1", "D"], ["114-2", "C"], ["114-3", "B"]]);
  assert.deepEqual(result.questions[0].options.map(o => o.text), ["甲選項", "乙選項", "丙選項", "丁選項"]);
  assert.equal(result.report.issues.length, 0);
  assert.match(result.questions[0].source.url, /^https:\/\/www.notion.so\//);
});
test("separate answer pages parse every adjacent key, retain E, and never silently reorder options", () => {
  const questionNote = note(1, "105", [paragraph(10, `${q(1, "", "(A)甲 (C)丙 (B)乙 (D)丁 (E)戊")}\n${q(2, "")}\n${q(3, "")}`)]);
  const answers = note(2, "105答案", [paragraph(20, "1.E   2.B   3.D")]);
  const result = parseExamYear(catalog(questionNote, answers), 105, "105", id(1));
  assert.equal(result.questions.length, 3);
  assert.deepEqual(result.questions.map(q => q.answer), ["E", "B", "D"]);
  assert.deepEqual(result.questions[0].options.map(o => o.key), ["A", "C", "B", "D", "E"]);
  assert.ok(result.report.warnings.length); assert.equal(result.questions[1].source.answerUrl, `https://www.notion.so/${id(2).replaceAll("-", "")}`);
});
test("duplicates, missing numbers, conflicting or annotated keys and incomplete options are quarantined", () => {
  const result = parseExamYear(catalog(note(1, "114", [paragraph(10, `${q(1)}\n${q(1).replace("題幹", "不同題幹")}\n${q(3)}\n${q(4, "")}\n${q(5, "(A)", "(A)甲(B)乙(D)丁")}`)]), note(2, "答案", [paragraph(20, "3.B 4.C*")])), 114, "114", id(1));
  assert.equal(result.questions.length, 0);
  assert.deepEqual(result.report.missing, [2]);
  assert.ok(result.report.issues.some(i => i.reasons.some(r => r.includes("同號"))));
  assert.ok(result.report.issues.some(i => i.reasons.some(r => r.includes("衝突"))));
  assert.ok(result.report.issues.some(i => i.reasons.some(r => r.includes("註記"))));
  assert.ok(result.report.issues.some(i => i.reasons.some(r => r.includes("選項"))));
});

test("identical copies merge only after full validation and retain every original source", () => {
  const result = parseExamYear(catalog(note(1, "113", [paragraph(10, q(1))]), note(2, "題目", [paragraph(20, q(1, ""))]), note(3, "答案", [paragraph(30, "1.D")])), 113, "113", id(1));
  assert.equal(result.questions.length, 1);
  assert.equal(result.questions[0].id, "113-1");
  assert.equal(result.questions[0].source.pageId, id(1));
  assert.equal(result.questions[0].source.duplicates?.[0].pageId, id(2));
  assert.equal(result.questions[0].version, parse(q(1)).questions[0].version);
  assert.equal(result.report.mergedDuplicates, 1);
  assert.deepEqual(result.report.deduplicatedNumbers, [1]);
  assert.equal(result.report.quarantined, 0);
  assert.equal(result.report.issues.length, 0);
});

test("owner-selected 113 and 109 annual pages never mix in edited child questions or child answer keys", () => {
  for (const year of [113, 109]) {
    const rootId = examAnnualPageIds[year];
    const root = { ...note(1, String(year), [paragraph(10, `${q(1)}\n${q(2, "")}`)]), id: rootId, pathIds: [rootId] };
    const child = note(2, "題目", [paragraph(20, `${q(1, "(B)").replace("題幹", "子頁更改後題幹")}\n${q(3)}`)]);
    const answer = note(3, "答案", [paragraph(30, "1.B 2.C 3.D")]);
    const result = parseExamYear(catalog(root, child, answer), year, String(year), rootId);
    assert.deepEqual(result.questions.map(q => [q.number, q.answer]), [[1, "D"]]);
    assert.equal(result.questions[0].source.pageId, rootId);
    assert.equal(result.questions[0].source.answerUrl, undefined);
    assert.deepEqual(result.report.missing, []);
    assert.ok(result.report.issues.some(i => i.number === 2 && i.reasons.some(r => r.includes("答案缺失"))));
    assert.ok(result.report.warnings.some(w => w.includes("年度頁面本身為準")));
  }
});

test("conflicting answers, explanations, word boundaries, option content or malformed copies never merge", () => {
  for (const changed of [q(1, "(B)"), q(1) + "\n解析：另外提供的原始說明。", q(1).replace("甲選項", "不完整甲選項"), q(1, "(D)", "(A)甲(C)丙(B)乙(D)丁"), q(1, "(D)", "(A)甲(B)乙(D)丁")]) {
    const result = parse(`${q(1)}\n${changed}`);
    assert.equal(result.questions.length, 0);
    assert.equal(result.report.quarantined, 1);
    assert.equal(result.report.quarantinedRecords, 2);
    assert.equal(result.report.mergedDuplicates, 0);
  }
  assert.equal(parse(q(1).replace("以下為", "notable ") + "\n" + q(1).replace("以下為", "not able ")).questions.length, 0);
});

test("missing opening answer brackets and no-space age stems are structural, not guessed medical edits", () => {
  const result = parseExamYear(catalog(note(1, "111", [paragraph(10, "79. 以下為第一個合成格式題幹？\n(A)甲(B)乙(C)丙(D)丁\n80．45 歲測試個案的原始題幹？\n(A)甲(B)乙(C)丙(D)丁\n8\n1．55歲測試個案的下一原始題幹？\n(A)甲(B)乙(C)丙(D)丁\nD）82. 以下為缺左括號的格式題幹？\n(A)甲(B)乙(C)丙(D)丁")]), note(2, "答案", [paragraph(20, "79.B 80.C 81.A 82.D")])), 111, "111", id(1));
  assert.deepEqual(result.questions.map(q => q.number), [79, 80, 81, 82]);
  assert.equal(result.questions[1].stem, "45 歲測試個案的原始題幹？");
  assert.equal(result.questions[2].stem, "55歲測試個案的下一原始題幹？");
  assert.equal(result.report.quarantined, 0);
  const threeDigits = parseExamYear(catalog(note(1, "111", [paragraph(10, `${q(101)}\n10\n2. 以下為完整數字被分行的原始題幹？\n(A)甲(B)乙(C)丙(D)丁`)]), note(2, "答案", [paragraph(20, "102.A")])), 111, "111", id(1));
  assert.deepEqual(threeDigits.questions.map(q => q.number), [101, 102]);
});

test("numbered stem sub-statements do not create a false duplicate or split away the question", () => {
  const result = parse(`(B)107. 以下為包含條件的原始題幹？\n1. 條件第一項。\n2. 條件第二項。\n3. 條件第三項的原始內容。\n(A)甲(B)乙(C)丙(D)丁\n${q(108)}`);
  assert.deepEqual(result.questions.map(q => q.number), [107, 108]);
  assert.match(result.questions[0].stem, /3\. 條件第三項/);
  const age = parse(`(B)83.48 歲測試個案，以下條件何者符合？\n1. 第一個原始條件。\n2. 第二個原始條件。\n(A)甲(B)乙(C)丙(D)丁\nB）84. 下一個原始題幹？\n(A)甲(B)乙(C)丙(D)丁`);
  assert.deepEqual(age.questions.map(q => q.number), [83, 84]);
  assert.match(age.questions[0].stem, /^48 歲/);
  assert.match(age.questions[0].stem, /2\. 第二個原始條件/);
  const singleItem = parse(`${q(3)}\n(D)123. 以下為原文中的一份完整條件？\n3. 這是題內的原始第三點。\n(A)甲(B)乙(C)丙(D)丁\n${q(124)}`);
  assert.deepEqual(singleItem.questions.map(q => q.number), [3, 123, 124]);
  assert.match(singleItem.questions[1].stem, /3\. 這是題內/);
});

test("equivalent labelled options merge without changing the retained source order or English word boundaries", () => {
  const first = q(1, "(D)", "(A)甲選項 (C)丙選項 (B)乙選項 (D)丁選項");
  const result = parse(`${first}\n${q(1).replace("甲選項", "甲 選項")}`);
  assert.equal(result.questions.length, 1);
  assert.deepEqual(result.questions[0].options.map(o => o.key), ["A", "C", "B", "D"]);
  assert.equal(result.questions[0].version, parse(first).questions[0].version);
  assert.equal(result.report.mergedDuplicates, 1);
  const combination = parse("(D)1. 以下為原文使用圈號的組合格式題？\n①條件甲 ②條件乙 ③條件丙\n(A)①②(B)②③(C)①③(D)①②③");
  assert.equal(combination.questions.length, 1);
  assert.match(combination.questions[0].stem, /①條件甲/);
  assert.equal(combination.questions[0].options[0].text, "①②");
});
test("clear split OCR question numbers can be read without changing prose; uncertain splits are flagged", () => {
  const text = `${q(10)}\n1\n1． 以下為分行題號測試？\n(A)甲(B)乙(C)丙(D)丁\n${q(12)}`;
  const result = parseExamYear(catalog(note(1, "112", [paragraph(10, text)]), note(2, "答案", [paragraph(20, "11.B")])), 112, "112", id(1));
  assert.deepEqual(result.questions.map(q => q.number), [10, 11, 12]);
  const uncertain = parse("1\n1. 以下為無前文可核對題號？\n(A)甲(B)乙(C)丙(D)丁");
  assert.equal(uncertain.questions.length, 0); assert.ok(uncertain.report.issues.some(i => i.reasons.some(r => r.includes("分行題號"))));
});
test("tables and images keep their original question/option placement; explanations are only original text", () => {
  const image: NoteBlock = { id: id(30), parentId: id(1), type: "image", text: [], children: [], media: true };
  const table: NoteBlock = { id: id(31), parentId: id(1), type: "table", text: [], children: [{ id: id(32), parentId: id(31), type: "table_row", text: [], children: [], cells: [[{ text: "原表格", annotations: {} }]] }] };
  const result = parseExamYear(catalog(note(1, "114", [paragraph(10, "（D）1. 以下為圖片與表格題目？"), image, paragraph(11, "(A)甲(B)乙"), table, paragraph(12, "(C)丙(D)丁\n解析：原始解析內容。\n" + q(2))])), 114, "114", id(1));
  assert.equal(result.questions.length, 2); assert.equal(result.questions[0].explanation, "原始解析內容。");
  assert.equal(result.questions[1].explanation, "");
  assert.deepEqual(result.questions[0].assets.map(a => [a.block.type, a.position]), [["image", "stem"], ["table", "B"]]);
});
test("clinical decimals/sub-statements are not question headers and serious marker damage is not guessed", () => {
  const result = parse(q(1, "(B)", "(A)數值 1.5 與 0.9 (B)甲 (C)乙 (D)丙"));
  assert.equal(result.questions.length, 1);
  for (const text of [q(1, "(F)"), q(1).replace("（C）", "（©）"), q(1).replace("甲選項", "�不可辨識"), q(1, "")]) assert.equal(parse(text).questions.length, 0);
});
test("substantive stem/answer changes produce a new version; whitespace-only changes do not", () => {
  const a = parse(q(1)).questions[0], same = parse(q(1).replace("以下為", "以下為  ")).questions[0];
  assert.notEqual(a.version, parse(q(1, "(B)")).questions[0].version);
  assert.notEqual(a.version, parse(q(1).replace("題幹", "新版題幹")).questions[0].version);
  assert.equal(a.version, parse(q(1)).questions[0].version);
  assert.equal(a.version, same.version);
});
test("year discovery accepts future ROC years and explicit Gregorian years without hardcoding 105-114", () => {
  for (const [title, year] of [["114", 114], ["民國115年考古題", 115], ["2025年度", 114], ["116家專考古", 116]] as const) assert.equal(yearFromTitle(title), year);
  for (const title of ["答案", "題目", "2026-12-03", "101個練習方法"]) assert.equal(yearFromTitle(title), null);
});

test("explicitly deleted or all-credit answer keys override a conflicting inline answer by quarantining it", () => {
  for (const annotation of ["刪除", "刪題", "送分", "不計分"]) {
    const result = parseExamYear(catalog(note(1, "108", [paragraph(10, q(1))]), note(2, "108答案", [paragraph(20, `1.${annotation}`)])), 108, "108", id(1));
    assert.equal(result.questions.length, 0);
    assert.ok(result.report.issues[0].reasons.some(reason => reason.includes("刪除或送分")));
  }
});

test("combination statements keep bare A/B labels in the stem and retain the bracketed answer order", () => {
  const result = parse("(D)1. 以下兩個合成條件何者符合？\nA. 條件甲 B. 條件乙\n(A) A+B (C)只有B (B)只有A (D)皆非");
  assert.equal(result.questions.length, 1);
  assert.match(result.questions[0].stem, /A\. 條件甲 B\. 條件乙/);
  assert.deepEqual(result.questions[0].options.map(o => o.key), ["A", "C", "B", "D"]);
  assert.equal(result.questions[0].options[0].text, "A+B");
});

test("plain-number stem lists and damaged numeric option fragments never steal earlier question IDs", () => {
  const text = `${q(1, "")}\n${q(2, "")}\n27. 以下為含有原始列點的合成題幹？\n1. 條件甲\n2. 條件乙\n3. 條件丙\n(A)甲(B)乙(C)丙(D)丁\n${q(28, "")}\n50. 以下為原始選項標記受損的合成題幹？\n1. 4%\n(B)14%(C)24%(D)34%\n${q(51, "")}\n72. 以下為原始數字選項受損的合成題幹？\n(A)2小時\n2. 5小時\n(C)3小時\n3. 5小時\n${q(73, "")}`;
  const result = parseExamYear(catalog(note(1, "105", [paragraph(10, text)]), note(2, "答案", [paragraph(20, "1.D 2.D 27.D 28.D 50.D 51.D 72.D 73.D")])), 105, "105", id(1));
  assert.ok(result.questions.some(q => q.number === 1));
  assert.ok(result.questions.some(q => q.number === 2));
  assert.match(result.questions.find(q => q.number === 27)!.stem, /1\. 條件甲/);
  assert.ok(result.report.issues.some(i => i.number === 50));
  assert.ok(result.report.issues.some(i => i.number === 72));
  assert.equal(result.questions.some(q => [50, 72].includes(q.number)), false);
  assert.equal(result.report.issues.some(i => [1, 2].includes(i.number || 0)), false);
});

test("inline next-number headers need complete surrounding option sets and an actual question stem", () => {
  const text = `${q(12, "")}13．從事這份合成資料的核對時，下列何者符合條件？\n(A)甲(B)乙(C)丙(D)丁\n${q(14, "")}`;
  const result = parseExamYear(catalog(note(1, "107", [paragraph(10, text)]), note(2, "答案", [paragraph(20, "12.D 13.C 14.A")])), 107, "107", id(1));
  assert.deepEqual(result.questions.map(q => q.number), [12, 13, 14]);
  assert.equal(result.questions[1].stem, "從事這份合成資料的核對時，下列何者符合條件？");
  const decimal = parse(q(1, "(D)", "(A)甲(B)乙(C)丙(D)數字 1.5 與 2.5，不是題號"));
  assert.equal(decimal.questions.length, 1);
  const skipped = parseExamYear(catalog(note(1, "107", [paragraph(10, `${q(12, "")}14. 以下為不同的合成題幹？\n(A)甲(B)乙(C)丙(D)丁`)]), note(2, "答案", [paragraph(20, "12.D 14.A")])), 107, "107", id(1));
  assert.equal(skipped.questions.length, 0);
});

test("visible unmatched option letters can be recognized without rewriting prose or filling missing letters", () => {
  const result = parse("(C)1. 以下為括號格式異常的合成題幹？\n(A)甲選項\n(B)乙選項\n(C丙選項（原始附註）\n(D)丁選項");
  assert.equal(result.questions.length, 1);
  assert.equal(result.questions[0].options[2].text, "丙選項（原始附註）");
  assert.ok(result.report.warnings.some(w => w.includes("缺右括號")));
  const english = parse("(D)1. 以下為英文選項格式測試題幹？\n(A)Alpha\n(B)Beta\n(C)Gamma\n(DOne original choice");
  assert.equal(english.questions[0].options[3].text, "One original choice");
  for (const bad of ["(C型條件)", "(©丙選項", "(Dopamine", "沒有選項字母的段落"]) {
    assert.equal(parse(`(C)1. 以下為不可推測選項字母的合成題幹？\n(A)甲\n(B)乙\n${bad}\n(D)丁`).questions.length, 0);
  }
});

test("bounded damaged prefix runs remain unlocated instead of duplicating early IDs or inventing later IDs", () => {
  const root = note(1, "111", [paragraph(10, `${q(2, "")}\n${q(11, "")}\n${q(2, "").replace("題幹", "受損片段甲題幹")}\n${q(3, "").replace("題幹", "受損片段乙題幹")}\n${q(14, "").replace("14.", "1\n4.")}`)]);
  const result = parseExamYear(catalog(root, note(2, "答案", [paragraph(20, "2.D 11.D 12.A 13.B 14.C")])), 111, "111", id(1));
  assert.deepEqual(result.questions.map(q => q.number), [2, 11, 14]);
  assert.equal(result.report.unassignedRecords, 2);
  assert.equal(result.report.quarantined, 0);
  assert.ok(result.report.missing.includes(12)); assert.ok(result.report.missing.includes(13));
  const unlocated = result.report.issues.filter(i => i.reasons.some(r => r.includes("前綴遺失")));
  assert.equal(unlocated.length, 2);
  assert.ok(unlocated.every(i => i.number === undefined && /原始印字題號：[23]\./.test(i.raw)));
  assert.ok(unlocated[0].raw.includes("受損片段甲"));
  for (const middle of [[2], [2, 4]]) {
    const bad = parseExamYear(catalog(note(1, "111", [paragraph(10, `${q(2, "")}\n${q(11, "")}\n${middle.map(n => q(n, "").replace("題幹", "不同題幹")).join("\n")}\n${q(middle.length === 1 ? 13 : 14, "")}`)]), note(2, "答案", [paragraph(20, "2.D 4.D 11.D 13.D 14.D")])), 111, "111", id(1));
    assert.equal(bad.report.unassignedRecords, 0);
    assert.ok(bad.report.issues.some(i => i.number === 2 && i.reasons.some(r => r.includes("同號"))));
  }
});
