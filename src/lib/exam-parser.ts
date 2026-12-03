import { createHash } from "node:crypto";
import { originalNote, type NoteBlock, type NotionCatalog, type NotionNote } from "./learning-notion-model";
import { examAnnualPageIds, type Choice, type ExamAsset, type ExamIssue, type ExamQuestion, type YearReport } from "./exam-model";

type Token = { text: string; pageId: string; blockId: string; asset?: NoteBlock };
const letters = "ABCDE";
export function yearFromTitle(title: string): number | null {
  const m = /^(?:民國\s*)?(\d{3,4})(?:\s*(?:年|家專|考古|題|年度).*)?$/.exec(title.normalize("NFKC").trim());
  if (!m) return null;
  const n = Number(m[1]), year = n >= 1912 ? n - 1911 : n;
  return year > 0 && year < 1000 ? year : null;
}
function tokens(note: NotionNote): Token[] {
  const out: Token[] = [], stack = [...note.blocks].reverse();
  while (stack.length) {
    const b = stack.pop()!;
    if (b.type === "child_page") continue;
    const text = b.text.map(t => t.text).join("");
    if (b.media || b.type === "table") out.push({ text: "", pageId: note.id, blockId: b.id, asset: b });
    else {
      if (text) out.push({ text, pageId: note.id, blockId: b.id });
      if (!["paragraph", "heading_1", "heading_2", "heading_3", "bulleted_list_item", "numbered_list_item", "quote", "toggle", "callout", "divider", "table_of_contents"].includes(b.type)) out.push({ text: `\n〔未支援內容 ${b.type}〕\n`, pageId: note.id, blockId: b.id });
      stack.push(...[...b.children].reverse());
    }
  }
  return out;
}
/** Normalize structural glyphs only; medical prose is retained verbatim. */
function structural(text: string) { return text.replace(/[（]/g, "(").replace(/[）]/g, ")").replace(/[．]/g, ".").replace(/[Ａ-Ｅａ-ｅ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)); }
function anchor(pageId: string, blockId: string) { return `${originalNote(pageId)}#${blockId.replaceAll("-", "")}`; }
type Candidate = { number: number; answer?: string; raw: string; pageId: string; blockId: string; assets: { offset: number; block: NoteBlock; pageId: string }[]; reasons: string[] };
function splitCandidates(note: NotionNote): { candidates: Candidate[]; orphans: ExamIssue[] } {
  const parts = tokens(note); let text = "";
  const positions: { start: number; token: Token }[] = [];
  for (const token of parts) { positions.push({ start: text.length, token }); text += token.asset ? "\n\uFFF0\n" : token.text + "\n"; }
  const normalized = structural(text);
  // Answer-prefixed boundaries may occur inline. Bare numbers must start a line;
  // decimals and parenthesized sub-statements are not question boundaries.
  const header = /(?:\(+\s*(?<answer>[A-Za-z?？])\s*\)+\s*(?<answered>\d{1,3})\s*[.、](?:(?!\d)|(?=\d{1,3}\s*歲))|^[ \t]*(?<openAnswer>[A-Za-z?？©①-⑳�])[ \t]*\)[ \t]*(?<openNumber>\d{1,3})[ \t]*(?:[.、](?:(?!\d)|(?=\d{1,3}\s*歲))|(?=\n))|^[ \t]*(?<bare>\d{1,3})[ \t]*[.、](?:(?!\d)|(?=\d{1,3}\s*歲))|^[ \t]*(?<splitPrefix>[1-9]\d?)[ \t]*\n[ \t]*(?<splitSuffix>\d)[ \t]*[.、](?:(?!\d)|(?=\d{1,3}\s*歲)))/gm;
  const numberOf = (m: RegExpMatchArray) => Number(m.groups!.answered || m.groups!.openNumber || m.groups!.bare || m.groups!.splitPrefix + m.groups!.splitSuffix);
  const initial = [...normalized.matchAll(header)];
  const matches = initial.filter((m, i) => {
    // A numbered sub-statement inside an explicitly answered question is not a
    // new question: require both the preceding stem and next sequential header.
    if (!m.groups!.bare || !i) return true;
    const previous = initial.slice(0, i).findLast(item => !!(item.groups!.answered || item.groups!.openNumber));
    const next = initial.slice(i + 1).find(item => !!(item.groups!.answered || item.groups!.openNumber));
    if (!previous || !next || numberOf(m) > numberOf(previous) || numberOf(next) !== numberOf(previous) + 1) return true;
    const between = normalized.slice(previous.index! + previous[0].length, m.index);
    return /\(\s*[A-Ea-e]\s*\)/.test(between);
  });
  const candidates: Candidate[] = [];
  const tokenAt = (offset: number) => positions.findLast(p => p.start <= offset)?.token || { pageId: note.id, blockId: note.id, text: "" };
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i], end = matches[i + 1]?.index ?? text.length, source = tokenAt(m.index! + m[0].search(/\S/));
    const from = m.index! + m[0].length;
    const untrimmed = text.slice(from, end), trimOffset = untrimmed.length - untrimmed.trimStart().length;
    const raw = untrimmed.trim();
    const reasons: string[] = [];
    const number = numberOf(m), answer = m.groups!.answer || m.groups!.openAnswer;
    if (answer && !/^[A-Ea-e]$/.test(answer)) reasons.push("答案標記無法辨識，需核對原文");
    if (m.groups!.splitPrefix && (!candidates.length || number <= candidates.at(-1)!.number || number > candidates.at(-1)!.number + 3)) reasons.push("分行題號缺乏連續序列，需核對原始題號");
    if (/\([A-Ea-e]\)\s*[A-Za-z]\d+[.、]|�|〔未支援內容/.test(structural(raw))) reasons.push("OCR 或區塊格式異常，需核對原文");
    if (/^\s*\d\s*$/m.test(raw)) reasons.push("存在拆散的題號或游離數字，無法可靠分題");
    candidates.push({ number, answer: answer?.toUpperCase(), raw, pageId: source.pageId, blockId: source.blockId, reasons, assets: positions.filter(p => p.token.asset && p.start >= from && p.start < end).map(p => ({ offset: p.start - from - trimOffset, block: p.token.asset!, pageId: p.token.pageId })) });
  }
  const prefix = text.slice(0, matches[0]?.index ?? text.length).replaceAll("\uFFF0", "").trim();
  const orphans: ExamIssue[] = [];
  // A short year heading is harmless. Other unattached material is reported,
  // rather than silently appended to an unrelated question.
  if (prefix && !/^(?:\s*\d{3,4}\s*(?:年|家專|考古|題目|年度|專科醫師|筆試|試題|\s)*){1,4}$/.test(prefix) && prefix.length > 30) orphans.push({ id: `${note.id}-unassigned`, year: 0, reasons: ["題號之前存在未歸屬內容，請確認是否缺少題號"], raw: prefix, sourceUrl: originalNote(note.id) });
  return { candidates, orphans };
}
export function parseExamYear(catalog: NotionCatalog, year: number, title: string, pageId: string): { questions: ExamQuestion[]; report: YearReport } {
  const annualOnly = examAnnualPageIds[year] === pageId;
  if (annualOnly) catalog = { ...catalog, notes: catalog.notes.filter(note => note.id === pageId) };
  const keys = new Map<number, { answers: string[]; url: string; flagged: boolean; excluded?: boolean }>();
  const answerPages = new Set(catalog.notes.filter(n => /^(?:(?:民國)?\d{3,4}(?:年|年度)?\s*)?(?:參考)?(?:答案|解答)(?:\s|$)/.test(n.title.normalize("NFKC").trim())).flatMap(n => catalog.notes.filter(child => child.pathIds.includes(n.id)).map(child => child.id)));
  const issues: ExamIssue[] = [], warnings: string[] = [];
  if (annualOnly) warnings.push(`依管理者指定，以 ${year} 年度頁面本身為準；不採用「題目／答案」子頁的整理內容或答案。`);
  for (const note of catalog.notes.filter(n => answerPages.has(n.id))) {
    const text = structural(tokens(note).map(t => t.asset?.type === "table" ? t.asset.children.map(row => row.cells?.map(c => c.map(r => r.text).join("")).join(" ")).join("\n") : t.text).join("\n"));
    const re = /(?<![\dA-Za-z])(\d{1,3})\s*[.、:：)]?\s*\(?([A-Ea-e])\)?([*＊/／、或A-Ea-e]*)(?=$|\s|\d{1,3}[.、])/gm;
    for (const m of text.matchAll(re)) {
      const n = Number(m[1]), previous = keys.get(n), answer = m[2].toUpperCase();
      keys.set(n, { answers: [...(previous?.answers || []), answer], url: originalNote(note.id), flagged: !!previous?.flagged || /[*＊/／、或A-Ea-e]/.test(m[3]), excluded: previous?.excluded });
    }
    for (const m of text.matchAll(/(?<!\d)(\d{1,3})\s*[.、:：]\s*(?:刪除|刪題|送分|不計分)/g)) {
      const n = Number(m[1]), previous = keys.get(n);
      keys.set(n, { answers: previous?.answers || [], url: originalNote(note.id), flagged: true, excluded: true });
    }
  }
  const all: Candidate[] = [];
  for (const note of catalog.notes.filter(n => !answerPages.has(n.id))) {
    const parsed = splitCandidates(note); all.push(...parsed.candidates);
    issues.push(...parsed.orphans.map(issue => ({ ...issue, year })));
  }
  const grouped = new Map<number, Candidate[]>();
  for (const candidate of all) grouped.set(candidate.number, [...(grouped.get(candidate.number) || []), candidate]);
  const parsedQuestions = new Map<Candidate, ExamQuestion>(), invalid = new Map<Candidate, ExamIssue>();
  for (const c of all) {
    const reasons = [...c.reasons], normalized = structural(c.raw), key = keys.get(c.number);
    const answers = new Set([...(c.answer ? [c.answer] : []), ...(key?.answers || [])]);
    if (key?.excluded) reasons.push("原始答案表註記刪除或送分，未納入抽題");
    else if (answers.size !== 1 || key?.flagged) reasons.push(answers.size > 1 ? "正確答案互相衝突" : "正確答案缺失或有註記，需人工確認");
    const answer = [...answers][0];
    const explanation = /(?:^|\n)\s*(?:解析|詳解|解說)\s*[:：]?\s*/m.exec(normalized);
    const choiceEnd = explanation?.index ?? normalized.length;
    const body = normalized.slice(0, choiceEnd);
    let markers = [...body.matchAll(/\(\s*([A-Ea-e])\s*\)|(?:^|[\s])([A-Ea-e])\s*[.、)](?!\d)/gm)];
    const parenthesized = markers.filter(m => !!m[1]);
    const parentKeys = parenthesized.map(m => m[1].toUpperCase());
    // In combination questions, bare A./B. statements belong to the stem when
    // an unambiguous complete (A)-(D/E) answer set follows. Never shuffle them.
    if ([4, 5].includes(parenthesized.length) && new Set(parentKeys).size === parenthesized.length && letters.slice(0, parenthesized.length).split("").every(key => parentKeys.includes(key))) markers = parenthesized;
    const optionKeys = markers.map(m => (m[1] || m[2]).toUpperCase());
    if (![4, 5].includes(markers.length) || !letters.slice(0, markers.length).split("").every(k => optionKeys.includes(k)) || new Set(optionKeys).size !== markers.length) reasons.push("選項缺漏、重複或標記不明確");
    const stemEnd = markers[0]?.index ?? choiceEnd;
    const stem = c.raw.slice(0, stemEnd).replaceAll("\uFFF0", "").trim();
    if (!stem || stem.length < 5) reasons.push("題幹缺失或無法辨識");
    const options = markers.map((m, i) => ({ key: optionKeys[i] as Choice, text: c.raw.slice(m.index! + m[0].length, markers[i + 1]?.index ?? choiceEnd).replaceAll("\uFFF0", "").trim() }));
    if (options.some(option => !option.text)) reasons.push("選項內容為空");
    if (answer && !optionKeys.includes(answer)) reasons.push("答案不在原始選項中");
    if (/[\uFFFD\u25A1]/.test(c.raw)) reasons.push("含無法辨識的 OCR 字元");
    if (!c.number) reasons.push("題號無效");
    if (reasons.length) { invalid.set(c, { id: `${year}-${c.number}-${invalid.size}`, year, number: c.number, reasons: [...new Set(reasons)], raw: c.raw.replaceAll("\uFFF0", "〔圖片／表格〕"), sourceUrl: anchor(c.pageId, c.blockId) }); continue; }
    const assets: ExamAsset[] = c.assets.map(asset => {
      let position: ExamAsset["position"] = "stem";
      if (asset.offset >= choiceEnd) position = "explanation";
      else for (let i = 0; i < markers.length; i++) if (asset.offset >= markers[i].index!) position = optionKeys[i] as Choice;
      return { pageId: asset.pageId, block: asset.block, position };
    });
    const q: ExamQuestion = { id: `${year}-${c.number}`, year, number: c.number, stem, options, answer: answer as Choice, explanation: explanation ? c.raw.slice(explanation.index + explanation[0].length).replaceAll("\uFFF0", "").trim() : "", assets, source: { pageId: c.pageId, blockId: c.blockId, url: anchor(c.pageId, c.blockId), answerUrl: key?.url }, version: "" };
    q.version = createHash("sha256").update(JSON.stringify({ stem: q.stem.replace(/\s+/g, ""), options: q.options.map(o => ({ ...o, text: o.text.replace(/\s+/g, "") })), answer: q.answer, explanation: q.explanation.replace(/\s+/g, ""), assets: assets.map(a => ({ id: a.block.id, block: a.block, pageUpdatedAt: catalog.notes.find(n => n.id === a.pageId)?.updatedAt })) })).digest("hex");
    if (q.options.length === 5 && !warnings.includes("五選項題保留原始 E 選項，不刪減或重排")) warnings.push("五選項題保留原始 E 選項，不刪減或重排");
    parsedQuestions.set(c, q);
  }
  const questions: ExamQuestion[] = [], deduplicatedNumbers: number[] = []; let mergedDuplicates = 0;
  // Only merge fully valid copies whose stem, ordered options, answer,
  // explanation and assets agree. No preferred-source or majority guessing.
  const contentText = (text: string) => text.replace(/\s+/g, " ").trim().replace(/(?<![A-Za-z0-9]) | (?![A-Za-z0-9])/g, "");
  const contentKey = (q: ExamQuestion) => JSON.stringify({ stem: contentText(q.stem), options: q.options.map(o => ({ ...o, text: contentText(o.text) })).sort((a, b) => a.key.localeCompare(b.key)), answer: q.answer, explanation: contentText(q.explanation), assets: q.assets.map(a => ({ position: a.position, block: a.block })) });
  for (const [number, candidates] of grouped) {
    const valid = candidates.map(c => parsedQuestions.get(c));
    if (valid.every((q): q is ExamQuestion => !!q) && new Set(valid.map(contentKey)).size === 1) {
      const first = valid[0];
      if (valid.length > 1) {
        mergedDuplicates += valid.length - 1; deduplicatedNumbers.push(number);
        first.source.duplicates = valid.slice(1).map(q => ({ pageId: q.source.pageId, blockId: q.source.blockId, url: q.source.url }));
      }
      questions.push(first); continue;
    }
    for (const [index, c] of candidates.entries()) {
      const issue = invalid.get(c) || { id: `${year}-${number}-conflict-${index}`, year, number, reasons: [], raw: c.raw.replaceAll("\uFFF0", "〔圖片／表格〕"), sourceUrl: anchor(c.pageId, c.blockId) };
      if (candidates.length > 1) issue.reasons.push("同號來源內容或格式無法確認一致，需核對各來源");
      issues.push(issue);
    }
  }
  const observed = new Set([...grouped.keys(), ...keys.keys()]);
  const maximum = Math.min(999, Math.max(0, ...observed)), missing = Array.from({ length: maximum }, (_, i) => i + 1).filter(n => !grouped.has(n));
  for (const n of missing) issues.push({ id: `${year}-${n}-missing`, year, number: n, reasons: ["原始題號缺題；未補寫"], raw: "", sourceUrl: originalNote(pageId) });
  if (!all.length) issues.push({ id: `${year}-no-questions`, year, reasons: ["沒有可識別的文字題目，可能為圖片或未支援版面"], raw: "", sourceUrl: originalNote(pageId) });
  const rejected = issues.filter(i => i.raw);
  return { questions: questions.sort((a, b) => a.number - b.number), report: { year, title, pageId, imported: questions.length, quarantined: new Set(rejected.filter(i => i.number && i.number > 0).map(i => i.number)).size, quarantinedRecords: rejected.length, unassignedRecords: rejected.filter(i => !i.number || i.number < 1).length, mergedDuplicates, deduplicatedNumbers: deduplicatedNumbers.sort((a, b) => a - b), missing, issues, warnings, syncedAt: catalog.syncedAt } };
}
