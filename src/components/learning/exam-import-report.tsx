import type { ExamBank, ExamIssue, YearReport } from "@/lib/exam-model";
import { originalNote } from "@/lib/learning-notion-model";

export function groupExamIssues(report: YearReport) {
  const groups = new Map<string, ExamIssue[]>();
  for (const issue of report.issues) {
    if (issue.number && report.missing.includes(issue.number) && !issue.raw) continue;
    const key = issue.number && issue.number > 0 ? String(issue.number) : issue.id;
    groups.set(key, [...(groups.get(key) || []), issue]);
  }
  return [...groups.values()];
}

export function ExamImportReport({ bank }: { bank: ExamBank }) {
  return <section className="exam-import-report">
    <h2>年度匯入與待確認報告</h2>
    <p>完全一致的重複來源合併為一題；同號內容有差異或無法可靠解析時，才列入待確認。待確認數按不同題號計算，不按重複段落計算。</p>
    <p>系統不補寫缺漏、不判斷原始醫學答案是否正確。請依原始試卷核對 OCR 與答案，在 Notion 修正後同步。</p>
    {bank.error && <p role="status">{bank.error}</p>}
    {bank.reports.map(report => {
      const groups = groupExamIssues(report);
      const pending = groups.filter(group => group[0].number && group[0].number > 0).length;
      return <details key={report.year}>
        <summary>{report.year} 年：可練習 {report.imported} 題 · 待確認 {pending} 個題號 · 缺題號 {report.missing.length} 個{!!report.unassignedRecords && ` · 無法定位 ${report.unassignedRecords} 筆`}{report.error ? " · 讀取異常" : ""}</summary>
        <p><a href={originalNote(report.pageId)} target="_blank" rel="noreferrer">開啟年度原文</a>{report.syncedAt && <> · 同步於 {report.syncedAt.replace("T", " ").slice(0, 19)} UTC</>}</p>
        {report.error && <p className="exam-notice">{report.error}</p>}
        {!!report.mergedDuplicates && <p>已合併 {report.mergedDuplicates} 筆完全一致的重複來源，涉及 {report.deduplicatedNumbers?.length || 0} 個題號：{report.deduplicatedNumbers?.join("、")}。這些題目不列為待確認。</p>}
        {report.warnings.map(warning => <p key={warning}>{warning}</p>)}
        {!!report.missing.length && <p>缺少原始題號：{report.missing.join("、")}（原文未找到可辨識題號，未補寫）</p>}
        {!!report.unassignedRecords && <p>另有 {report.unassignedRecords} 筆原文片段無法確認題號，已排除抽題，全文與來源列於下方。這些片段可能對應上述缺題號，兩者不可相加當成額外題數。</p>}
        {groups.map(group => <details key={group[0].id}>
          <summary>{group[0].number && group[0].number > 0 ? `第 ${group[0].number} 題` : "未歸屬／無效題號內容"}：{[...new Set(group.flatMap(issue => issue.reasons))].join("；")}{group.length > 1 ? `（${group.length} 筆來源）` : ""}</summary>
          {group.map((issue, index) => <div key={issue.id}>
            <p><a href={issue.sourceUrl} target="_blank" rel="noreferrer">核對原文{group.length > 1 ? ` ${index + 1}` : ""}</a></p>
            {issue.raw && <pre>{issue.raw}</pre>}
          </div>)}
        </details>)}
      </details>;
    })}
  </section>;
}
