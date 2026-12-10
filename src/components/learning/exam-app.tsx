"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { emptyExamBank, examRootId, examStorageKey, type ExamBank, type ExamProgress, type ExamSession } from "@/lib/exam-model";
import { appendExamAnswer, choosePractice, currentSession, ensureDaily, getDailyGoal, learningStats, putSession, questionProgress, reconcileVersions, recordAnswer, selectChoice, setDailyGoal, taipeiDay } from "@/lib/exam-progress";
import { canonicalProgress, loadProgress, mergeProgress, parseProgress, saveProgress } from "@/lib/exam-storage";
import { originalNote } from "@/lib/learning-notion-model";
import { ExamAssets } from "./exam-assets";
import { ExamImportReport } from "./exam-import-report";
import { ExamDailySettings } from "./exam-daily-settings";

import { ExamChapter } from "./exam-chapter";
type View = "chapter" | "daily" | "random" | "year" | "wrong" | "favorites" | "stats" | "report";
const views: { id: View; label: string }[] = [{ id: "chapter", label: "第 21 章 類流感" }, { id: "daily", label: "每日練習" }, { id: "random", label: "隨機練習" }, { id: "year", label: "歷屆試題" }, { id: "wrong", label: "錯題複習" }, { id: "favorites", label: "收藏題目" }, { id: "stats", label: "學習統計" }, { id: "report", label: "匯入報告" }];
const percent = (value: number | null) => value === null ? "尚無紀錄" : `${(value * 100).toFixed(1)}%`;
function download(raw: string, filename: string) {
  const url = URL.createObjectURL(new Blob([raw], { type: "application/json" })), anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename; document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function PersonalNote({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState(value), [previous, setPrevious] = useState(value);
  if (previous !== value) { setPrevious(value); setDraft(value); }
  return <textarea id="exam-personal-note" value={draft} maxLength={20000} onChange={event => { setDraft(event.target.value); onChange(event.target.value); }} rows={4} />;
}
export function ExamApp() {
  const [bank, setBank] = useState<ExamBank>(emptyExamBank), [loading, setLoading] = useState(true), [bankMessage, setBankMessage] = useState("");
  const [progress, setProgress] = useState<ExamProgress | null>(null), [ready, setReady] = useState(false), [storageMessage, setStorageMessage] = useState("");
  const [view, setView] = useState<View>("daily"), [year, setYear] = useState(""), [quantity, setQuantity] = useState(10), [wrongOrder, setWrongOrder] = useState<"due" | "wrong">("due");
  const [day, setDay] = useState(""), [importMessage, setImportMessage] = useState("");
  const ref = useRef<ExamProgress | null>(null), queue = useRef<Promise<boolean>>(Promise.resolve(true)), inFlight = useRef(false), fileRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const practiceRef = useRef<HTMLElement>(null), questionRef = useRef<HTMLHeadingElement>(null);
  const pendingQuestionScroll = useRef<{ sessionId: string; cursor: number } | null>(null);
  const router = useRouter();
  const commit = useCallback((update: (p: ExamProgress) => ExamProgress) => {
    const apply = () => {
      if (!ref.current) return false;
      const next = update(ref.current); if (next === ref.current) return true;
      let saved = next, durable = true;
      try { saved = saveProgress(localStorage, next); setStorageMessage(""); }
      catch { durable = false; setStorageMessage("無法保存至此裝置。新紀錄暫存於本頁，請立即匯出備份；重新整理可能遺失尚未保存的部分。"); }
      ref.current = saved; setProgress(saved); return durable;
    };
    queue.current = queue.current.then(async () => {
      return navigator.locks ? await navigator.locks.request(examStorageKey, apply) : apply();
    }).catch(() => { setStorageMessage("學習紀錄無法更新，請先匯出備份。"); return false; });
    return queue.current;
  }, []);
  const refresh = useCallback(async (manual: boolean) => {
    if (inFlight.current) return; inFlight.current = true; setLoading(true); setBankMessage("");
    try {
      const response = await fetch(manual ? "/api/learning/exam/sync/" : "/api/learning/exam/", { method: manual ? "POST" : "GET", cache: "no-store", signal: AbortSignal.timeout(280000) });
      if (response.status === 401) { router.replace("/access/learning/?next=%2Flearning%2Fexam%2F"); return; }
      const result = await response.json() as ExamBank & { error?: string };
      if (Array.isArray(result.questions) && Array.isArray(result.reports)) {
        setBank(previous => result.syncedAt || !previous.questions.length ? result : { ...previous, reports: result.reports, partial: true, error: result.error || "同步失敗，保留畫面中的既有題目。" });
      }
      setBankMessage(result.error || (result.partial ? "部分年度仍在更新或無法讀取，請查看匯入報告。" : response.ok && manual ? "題庫同步完成，個人作答紀錄已保留。" : !response.ok ? "無法取得題庫，請稍後再試。" : ""));
    } catch { setBankMessage("題庫暫時無法更新，已保留畫面中的題目及個人紀錄。"); }
    finally { inFlight.current = false; setLoading(false); }
  }, [router]);
  useEffect(() => {
    let alive = true;
    void Promise.resolve().then(() => {
      if (!alive) return;
      setDay(taipeiDay());
      try {
        const p = loadProgress(localStorage, crypto.randomUUID()); ref.current = p; setProgress(p);
        if (p.active === "practice" && p.practice) setView(p.practice.mode);
      } catch { setStorageMessage("此裝置的紀錄無法讀取，未覆寫原始資料。請先匯出原始備份，再匯入有效的 JSON 備份修復。"); }
      setReady(true);
    });
    const updateDay = () => setDay(taipeiDay());
    const timer = setInterval(updateDay, 30000);
    window.addEventListener("focus", updateDay); document.addEventListener("visibilitychange", updateDay);
    const storage = (event: StorageEvent) => {
      if (event.key !== examStorageKey || !event.newValue || !ref.current) return;
      try {
        const incoming = parseProgress(event.newValue), local = ref.current;
        const merged = mergeProgress(local, incoming), durable = mergeProgress(incoming, local);
        // Only repair missing domain events; preserve the writing tab's active view.
        const serialized = canonicalProgress(durable);
        if (serialized !== canonicalProgress(incoming)) localStorage.setItem(examStorageKey, serialized);
        ref.current = merged; setProgress(merged);
      }
      catch { setStorageMessage("另一分頁的紀錄無法合併，已保留目前紀錄，請匯出備份。"); }
    };
    window.addEventListener("storage", storage);
    return () => { alive = false; clearInterval(timer); window.removeEventListener("focus", updateDay); document.removeEventListener("visibilitychange", updateDay); window.removeEventListener("storage", storage); };
  }, []);
  useEffect(() => { void Promise.resolve().then(() => refresh(false)); }, [refresh]);
  useEffect(() => {
    if (!bank.syncedAt) return;
    const timer = setInterval(() => { if (document.visibilityState === "visible" && Date.now() - Date.parse(bank.syncedAt!) >= 600000) void refresh(false); }, 60000);
    return () => clearInterval(timer);
  }, [bank.syncedAt, refresh]);
  useEffect(() => {
    if (!ready || !day || !bank.questions.length) return;
    void commit(p => ensureDaily(reconcileVersions(p, bank.questions, new Date().toISOString()), bank.questions, new Date().toISOString()));
  }, [bank.questions, commit, day, ready]);
  const session = progress && ["daily", "random", "year", "wrong", "favorites"].includes(view) ? view === "daily" ? progress.daily[day] : progress.practice?.mode === view ? progress.practice : undefined : undefined;
  const question = session ? bank.questions.find(q => q.id === session.ids[session.cursor]) : undefined;
  const draft = question && session?.drafts[question.id];
  useEffect(() => {
    if (!question || !session || draft) return;
    const id = question.id, sessionId = session.id;
    void commit(p => {
      const s = currentSession(p, day); if (!s || s.id !== sessionId || s.drafts[id]) return p;
      const now = new Date().toISOString();
      return putSession(p, { ...s, drafts: { ...s.drafts, [id]: { startedAt: now, updatedAt: now, version: question.version } } }, day);
    });
  }, [commit, day, draft, question, session, progress?.active]);
  const stats = useMemo(() => progress && day ? learningStats(progress, bank.questions, day) : null, [progress, bank.questions, day]);
  const revisedQuestions = useMemo(() => progress ? bank.questions.filter(q => questionProgress(progress, q).versionChanged) : [], [progress, bank.questions]);
  const summary = progress && question ? questionProgress(progress, question) : null;
  const answer = draft?.attemptId ? progress?.attempts.find(a => a.id === draft.attemptId) : undefined;
  const oldSnapshot = answer ? progress?.snapshots[`${answer.questionId}@${answer.version}`] : undefined;
  const shown = oldSnapshot || question;
  const changedSinceAnswer = !!answer && answer.version !== question?.version;
  const explanationAssets = !changedSinceAnswer && question ? question.assets.filter(a => a.position === "explanation") : [];
  const hasExplanation = !!shown?.explanation.trim() || explanationAssets.length > 0;
  useEffect(() => {
    const pending = pendingQuestionScroll.current;
    if (!pending || pending.sessionId !== session?.id || pending.cursor !== session.cursor) return;
    pendingQuestionScroll.current = null;
    // Wait for the new question DOM, including the asynchronous storage commit,
    // before moving the viewport away from the previous question's options.
    const frame = window.requestAnimationFrame(() => {
      (questionRef.current || practiceRef.current)?.focus({ preventScroll: true });
      practiceRef.current?.scrollIntoView?.({ block: "start", behavior: "instant" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [session?.id, session?.cursor]);
  function switchView(next: View) {
    setView(next);
    if (next === "daily") void commit(p => ({ ...p, active: "daily" }));
    else if (["random", "year", "wrong", "favorites"].includes(next) && ref.current?.practice?.mode === next) void commit(p => ({ ...p, active: "practice" }));
  }
  function startPractice() {
    if (!ref.current || !["random", "year", "wrong", "favorites"].includes(view)) return;
    const now = new Date().toISOString(), mode = view as ExamSession["mode"];
    void commit(p => {
      const ids = choosePractice(bank.questions, p, mode, crypto.randomUUID(), year ? Number(year) : undefined, wrongOrder);
      const practice: ExamSession = { id: crypto.randomUUID(), mode, ids: mode === "random" ? ids.slice(0, quantity) : ids, cursor: 0, drafts: {}, createdAt: now, updatedAt: now };
      return { ...p, active: "practice", practice };
    });
  }
  function move(delta: number) {
    if (!session) return;
    void commit(p => {
      const s = currentSession(p, day); if (s?.id !== session.id) return p;
      const cursor = Math.max(0, Math.min(s.ids.length, s.cursor + delta));
      if (cursor === s.cursor) return p;
      pendingQuestionScroll.current = { sessionId: s.id, cursor };
      return putSession(p, { ...s, cursor, updatedAt: new Date().toISOString() }, day);
    });
  }
  function setItem(update: Partial<{ favorite: boolean; uncertain: boolean; note: string }>) {
    if (!question) return;
    void commit(p => ({ ...p, items: { ...p.items, [question.id]: { ...(p.items[question.id] || { favorite: false, uncertain: false, note: "", version: question.version, changes: [] }), ...update, updatedAt: new Date().toISOString() } } }));
  }
  async function importBackup(file: File | undefined) {
    if (!file) return;
    try {
      if (file.size > 15 * 1024 * 1024) throw new Error("備份超過 15 MB");
      const incoming = parseProgress(await file.text());
      if (!ref.current) {
        if (!window.confirm("目前紀錄無法讀取。請先匯出原始備份；確定以這份已驗證的備份修復嗎？")) return;
        localStorage.setItem(examStorageKey, JSON.stringify(incoming)); ref.current = incoming; setProgress(incoming); setStorageMessage("");
      } else if (!await commit(p => mergeProgress(p, incoming))) { setImportMessage("備份尚未完成保存，請查看儲存提示並匯出備份。"); return; }
      await commit(p => ensureDaily(reconcileVersions(p, bank.questions, new Date().toISOString()), bank.questions, new Date().toISOString()));
      setImportMessage("備份已合併，歷史作答、筆記及收藏已保留。");
    } catch (error) { setImportMessage(`未匯入，原有資料保留：${error instanceof Error ? error.message : "備份無效"}`); }
    finally { if (fileRef.current) fileRef.current.value = ""; }
  }
  function exportBackup() {
    try { const raw = ref.current ? JSON.stringify(ref.current, null, 2) : localStorage.getItem(examStorageKey); if (!raw) { setImportMessage("尚無可匯出的紀錄。"); return; } download(raw, `fmdoc-exam-${day || "backup"}.json`); }
    catch { setImportMessage("無法匯出，請確認此瀏覽器允許本機儲存與下載。"); }
  }
  const dailyDone = progress?.daily[day]?.ids.filter(id => !!progress.daily[day].drafts[id]?.attemptId).length || 0;
  const configuredGoal = getDailyGoal({ dailySettings: progress?.dailySettings });
  const todaySession = progress?.daily[day];
  return <div ref={contentRef} className="exam-app">
    {view === "chapter" && <ExamChapter questions={bank.questions} canAnswer={ready && !!progress && !loading} onAnswer={(q, choice, startedAt, id) => commit(p => appendExamAnswer(p, q, choice, startedAt, new Date().toISOString(), id))} />}
    {storageMessage && <p className="exam-notice" role="alert">{storageMessage}</p>}
    {bankMessage && <p className="exam-notice" role="status">{bankMessage}</p>}
    {!!revisedQuestions.length && <p className="exam-notice">有 {revisedQuestions.length} 題版本更新，原有作答結果保留。<button type="button" className="learning-reset" onClick={() => setView("stats")}>查看並複習新版</button></p>}
    {view === "daily" && <section className="exam-daily-heading"><h2>每日練習</h2><p>{day || "載入日期中…"}{todaySession && <> · 完成 {dailyDone}／{todaySession.ids.length} 題</>}</p>{todaySession?.dailyGoal && todaySession.ids.length < todaySession.dailyGoal.total && <p>目前可用題目共 {todaySession.ids.length} 題，已保留實際可用題組。</p>}</section>}
    {["random", "year", "wrong", "favorites"].includes(view) && <section className="exam-setup"><h2>{views.find(v => v.id === view)?.label}</h2><div className="exam-controls"><label>年度<select value={year} onChange={e => setYear(e.target.value)}><option value="">全部年度</option>{bank.reports.map(report => <option key={report.year} value={report.year}>{report.year} 年 · {report.imported} 題</option>)}</select></label>{view === "random" && <label>題數<select value={quantity} onChange={e => setQuantity(Number(e.target.value))}>{[5, 10, 20].map(n => <option key={n}>{n}</option>)}</select></label>}{view === "wrong" && <label>錯題排序<select value={wrongOrder} onChange={e => setWrongOrder(e.target.value as "due" | "wrong")}><option value="due">到期時間</option><option value="wrong">答錯次數</option></select></label>}<button className="button" type="button" disabled={!ready || !progress || loading || !bank.questions.length} onClick={startPractice}>{session ? "開始新一輪" : "開始練習"}</button></div>{view === "year" && <p>保留原始題號順序；選取年度後按「開始練習」。</p>}{view === "wrong" && <p>包含曾答錯的題目；答錯後隔天複習，後續答對依序延長至 3、7、14、30 天。</p>}</section>}
    {loading && !bank.questions.length && <p role="status">正在同步題庫，首次讀取可能需要較長時間…</p>}
    {!loading && !bank.questions.length && view !== "report" && <p>目前沒有可練習的題目。請查看「匯入報告」，確認頁面授權與題目格式。</p>}
    {ready && progress && session && ["daily", "random", "year", "wrong", "favorites"].includes(view) && <section ref={practiceRef} tabIndex={-1} className="exam-practice" aria-label="作答區">
      {session.cursor >= session.ids.length ? <div className="exam-complete"><h2>{session.ids.length ? "本次練習完成" : "目前沒有符合條件的題目"}</h2><p>紀錄已保留，可以前往隨機練習繼續作答。</p><button type="button" className="button secondary" onClick={() => switchView("random")}>追加練習</button>{session.ids.length > 0 && <button type="button" className="learning-reset" onClick={() => move(-1)}>查看上一題</button>}</div> : !question ? <div className="exam-notice"><p>題目 {session.ids[session.cursor]} 已不在可用題庫中，可能已刪除或列入待確認。原題組與歷史紀錄未被替換。</p><button type="button" className="button secondary" onClick={() => move(1)}>跳過此題</button></div> : shown && <>
        <div className="exam-question-meta"><span>{question.year} 年 · 原始第 {question.number} 題</span><span>第 {session.cursor + 1}／{session.ids.length} 題</span></div>
        {summary?.versionChanged && <p className="exam-notice">此題版本已變更，歷史結果保留，新版已排入複習。</p>}
        {changedSinceAnswer && <p className="exam-notice">以下顯示當時作答的版本；請另外開始練習新版題目。</p>}
        <h2 ref={questionRef} tabIndex={-1} className="exam-stem">{shown.stem}</h2>
        {!changedSinceAnswer && <ExamAssets assets={question.assets.filter(a => a.position === "stem")} year={question.year} />}
        <fieldset className="exam-options" disabled={!!answer || !ready || loading}><legend className="sr-only">選擇答案</legend>{shown.options.map(option => <label key={option.key} className={answer ? option.key === shown.answer ? "exam-option correct" : option.key === answer.selected ? "exam-option incorrect" : "exam-option" : draft?.selected === option.key ? "exam-option selected" : "exam-option"}><span><input type="radio" name={`answer-${session.id}-${question.id}`} value={option.key} checked={(answer?.selected || draft?.selected) === option.key} onChange={() => void commit(p => selectChoice(p, day, question, option.key, new Date().toISOString()))} /> <strong>{option.key}</strong></span><span className="exam-option-text">{option.text}{!changedSinceAnswer && <ExamAssets assets={question.assets.filter(a => a.position === option.key)} year={question.year} />}{answer && option.key === shown.answer && <strong className="exam-answer-label">正確答案</strong>}{answer && !answer.correct && option.key === answer.selected && <strong className="exam-answer-label">你的選擇（答錯）</strong>}</span></label>)}</fieldset>
        {!answer ? <button className="button" type="button" disabled={!draft?.selected || loading} onClick={() => void commit(p => recordAnswer(p, day, question, new Date().toISOString(), crypto.randomUUID()))}>確認答案</button> : <div className="exam-result" role="status"><p><strong>{answer.correct ? "答對了" : "答錯了"}</strong> · 正確答案 {shown.answer} · 作答經過 {Math.round(answer.durationMs / 1000)} 秒</p>{hasExplanation && <><h3>解析</h3>{!!shown.explanation.trim() && <p className="exam-explanation">{shown.explanation}</p>}<ExamAssets assets={explanationAssets} year={question.year} /></>}{summary?.nextReview && <p>下次複習：{summary.nextReview}</p>}<button className="button" type="button" onClick={() => move(1)}>{session.cursor + 1 === session.ids.length ? "完成本次練習" : "下一題"}</button></div>}
        <p className="exam-question-meta">累積作答 {summary?.attempts} 次 · 答錯 {summary?.wrong} 次 · 連續答對 {summary?.streak} 次</p><div className="exam-personal"><button type="button" className="button secondary" aria-pressed={summary?.favorite} onClick={() => setItem({ favorite: !summary?.favorite })}>{summary?.favorite ? "已收藏" : "收藏題目"}</button><label className="exam-uncertain"><input type="checkbox" checked={!!summary?.uncertain} onChange={e => setItem({ uncertain: e.target.checked })} /> 標記不確定</label>{answer ? <><label className="exam-note-label" htmlFor="exam-personal-note">個人筆記</label><PersonalNote key={question.id} value={summary?.note || ""} onChange={note => setItem({ note })} /></> : <p className="exam-note-label">個人筆記於確認答案後顯示。</p>}</div>
        <p className="exam-source"><a href={shown.source.url} target="_blank" rel="noreferrer">原始 Notion 來源</a>{answer && shown.source.answerUrl && <> · <a href={shown.source.answerUrl} target="_blank" rel="noreferrer">原始答案</a></>}</p>
        {session.cursor > 0 && <button className="learning-reset" type="button" onClick={() => move(-1)}>上一題</button>}
        {answer && <details className="exam-history"><summary>此題歷史作答（{summary?.attempts} 次；答錯 {summary?.wrong} 次）</summary>{progress.attempts.filter(a => a.questionId === question.id).slice().reverse().map(a => <div key={a.id}><p>{a.answeredAt.replace("T", " ").slice(0, 19)} UTC · 選 {a.selected} · {a.correct ? "答對" : "答錯"} · 當時答案 {a.correctAnswer}</p><details><summary>查看當時題目與版本 {a.version.slice(0, 8)}</summary><p>{progress.snapshots[`${a.questionId}@${a.version}`]?.stem}</p>{progress.snapshots[`${a.questionId}@${a.version}`]?.options.map(o => <p key={o.key}>{o.key} · {o.text}</p>)}</details></div>)}</details>}
      </>}
    </section>}
    {view === "stats" && stats && <section className="exam-statistics"><h2>學習統計</h2><dl className="exam-stat-grid">{[["今日完成題數（不重複）", stats.today], ["累積已練習題數", stats.practiced], ["累積作答次數", stats.attempts], ["首次作答正確率", percent(stats.firstAccuracy)], ["整體正確率", percent(stats.accuracy)], ["到期錯題數", stats.wrongDue], ["到期複習題數（含版本更新）", stats.due], ["連續學習天數", stats.streak], ["目前題庫完成進度", `${stats.completed}／${stats.total}（${stats.total ? (stats.completed / stats.total * 100).toFixed(1) : 0}%）`]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>{!!revisedQuestions.length && <div><h3>版本更新待複習</h3><p>共 {revisedQuestions.length} 題。重新作答後會依新版本安排間隔複習。</p><button className="button secondary" type="button" onClick={() => { setView("random"); void commit(p => ({ ...p, active: "practice", practice: { id: crypto.randomUUID(), mode: "random", ids: revisedQuestions.map(q => q.id), cursor: 0, drafts: {}, createdAt: new Date().toISOString() } })); }}>複習更新題目</button></div>}<h3>各年度完成率</h3><div className="exam-table"><table><thead><tr><th>年度</th><th>已完成／可用題目</th><th>完成率</th></tr></thead><tbody>{stats.years.map(y => <tr key={y.year}><th scope="row">{y.year}</th><td>{y.completed}／{y.total}</td><td>{y.total ? (y.completed / y.total * 100).toFixed(1) : 0}%</td></tr>)}</tbody></table></div><h3>最近 30 天（Asia/Taipei）</h3><div className="exam-table"><table><thead><tr><th>日期</th><th>完成題數</th><th>作答次數</th></tr></thead><tbody>{stats.days.map(d => <tr key={d.day}><th scope="row">{d.day}</th><td>{d.questions}</td><td>{d.attempts}</td></tr>)}</tbody></table></div><p>完成率按目前題庫的不同題號計算；重複作答不增加完成題數。正確率保留各次作答當時的判定，不因後來答案更新而回溯修改。</p></section>}
    {view === "report" && <ExamImportReport bank={bank} />}
    <section className="exam-maintenance" aria-label="題庫同步與個人備份"><h2>同步與備份</h2><p>題庫最後同步：{bank.syncedAt ? `${bank.syncedAt.replace("T", " ").slice(0, 19)} UTC` : "尚未完成"}</p><div className="exam-actions"><button className="button secondary" type="button" disabled={loading} onClick={() => void refresh(true)}>{loading ? "題庫讀取中…" : "同步題庫"}</button><button className="button secondary" type="button" disabled={!ready} onClick={exportBackup}>匯出 JSON 備份</button><label className="button secondary exam-import-label">匯入 JSON 備份<input ref={fileRef} type="file" accept="application/json,.json" disabled={!ready} onChange={e => void importBackup(e.target.files?.[0])} /></label></div><p role="status">{importMessage}</p><p>作答、筆記與收藏只保存在這個瀏覽器。換裝置前請匯出備份；同步題庫與網站更新不會清除紀錄。</p><p><a href={originalNote(examRootId)} target="_blank" rel="noreferrer">Notion 考古題根頁</a> · 題目與圖片授權仍待管理者確認，本專區僅供既有受保護範圍內學習。</p></section>
    <div className="exam-bottom-controls">
      <nav className="exam-nav" aria-label="考古題練習模式">{views.map(tab => <button key={tab.id} type="button" aria-pressed={view === tab.id} onClick={() => { switchView(tab.id); window.requestAnimationFrame(() => contentRef.current?.scrollIntoView?.({ block: "start" })); }}>{tab.label}</button>)}</nav>
      <ExamDailySettings value={progress?.dailySettings || configuredGoal} disabled={!ready || !progress} onSave={goal => commit(p => setDailyGoal(p, goal, new Date().toISOString()))} />
    </div>
  </div>;
}
