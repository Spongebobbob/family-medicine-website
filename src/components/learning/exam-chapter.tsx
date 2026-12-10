"use client";
import { useEffect, useState } from "react";
import type { Chapter } from "@/lib/exam-chapter";

import type { Choice, ExamQuestion } from "@/lib/exam-model";
import { ExamAssets } from "./exam-assets";

type ChapterProps = {
  questions: ExamQuestion[];
  canAnswer: boolean;
  onAnswer: (q: ExamQuestion, choice: Choice, startedAt: string, id: string) => Promise<boolean>;
};

function InlineQuestion({ question, reference, canAnswer, onAnswer }: Pick<ChapterProps, "canAnswer" | "onAnswer"> & {
  question: ExamQuestion;
  reference: Chapter["sections"][number]["past_questions"][number];
}) {
  const [choice, setChoice] = useState<Choice>();
  const [attempt] = useState(() => ({ id: crypto.randomUUID(), startedAt: new Date().toISOString() }));
  const [state, setState] = useState<"open" | "saving" | "answered">("open");
  async function confirm() {
    if (!choice || state !== "open") return;
    setState("saving");
    const saved = await onAnswer(question, choice, attempt.startedAt, attempt.id);
    setState(saved ? "answered" : "open");
  }
  return <article className="exam-practice chapter-question">
    <small>{reference.kind === "cross" ? "跨章加練" : "主題歷屆題"} · {reference.source}</small>
    <h4 className="exam-stem">{question.stem}</h4>
    <ExamAssets assets={question.assets.filter(a => a.position === "stem")} year={question.year} />
    <fieldset className="exam-options" disabled={!canAnswer || state !== "open"}><legend className="sr-only">選擇答案</legend>
      {question.options.map(o => <label className="exam-option" key={o.key}><span><input type="radio" name={attempt.id} value={o.key}
        checked={choice === o.key} onChange={() => setChoice(o.key)} /> {o.key}</span><span className="exam-option-text">{o.text}
        <ExamAssets assets={question.assets.filter(a => a.position === o.key)} year={question.year} /></span></label>)}
    </fieldset>
    {state === "answered" ? <div className="exam-result" role="status"><strong>{choice === question.answer ? "答對了" : "答錯了"} · 正確答案 {question.answer}</strong>
      {question.explanation && <p>{question.explanation}</p>}{reference.feedback && <p>{reference.feedback}</p>}
      <ExamAssets assets={question.assets.filter(a => a.position === "explanation")} year={question.year} /></div> :
      <button type="button" className="button" disabled={!choice || !canAnswer || state !== "open"} onClick={confirm}>確認答案</button>}
  </article>;
}

export function ExamChapter({ questions, canAnswer, onAnswer }: ChapterProps) {
  const [chapter, setChapter] = useState<Chapter>();
  const [message, setMessage] = useState("正在讀取章節…");
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/learning/exam/chapter/", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        setChapter(await response.json());
      } catch {
        if (!controller.signal.aborted) setMessage("無法讀取章節，請確認登入狀態及章節稿。");
      }
    }
    void load();
    return () => controller.abort();
  }, []);
  if (!chapter) return <p role="status">{message}</p>;
  return <section><h2>第 21 章　{chapter.title}</h2>
    {chapter.sections.map(s => <section key={s.section_id}><h3>{s.heading}</h3><p style={{ whiteSpace: "pre-wrap" }}>{s.body}</p>
      {!!s.sources?.length && <details><summary>段落來源</summary><ul>{s.sources.map(ref => <li key={ref.url}><a href={ref.url} target="_blank" rel="noreferrer">{ref.label}（{new URL(ref.url).hostname}）</a></li>)}</ul></details>}
      {s.past_questions.map(ref => {
        const q = questions.find(item => item.id === ref.question_id);
        return q ? <InlineQuestion key={q.id + q.version} question={q} reference={ref} canAnswer={canAnswer} onAnswer={onAnswer} /> :
          <p key={ref.question_id}>{ref.source} · 目前無法讀取此題</p>;
      })}</section>)}
    {!!chapter.mock.length && <section><h3>章節模擬考</h3><p>交卷後顯示詳解，離開章節即清除本次模擬作答。</p>
      {chapter.mock.map((q, i) => <fieldset key={i} disabled={submitted}><legend>{i + 1}. {q.stem}</legend>{q.options.map((option, j) =>
        <label key={j}><input type="radio" name={`mock-${i}`} checked={answers[i] === j} onChange={() => setAnswers({ ...answers, [i]: j })} />{option}</label>)}
        {submitted && <p>正解：{q.options[q.correct]}。{q.explanation}</p>}</fieldset>)}
      {submitted ? <p role="status">得分 {chapter.mock.filter((q, i) => answers[i] === q.correct).length}／{chapter.mock.length}</p> :
        <button disabled={Object.keys(answers).length !== chapter.mock.length} onClick={() => setSubmitted(true)}>交卷看詳解</button>}</section>}
  </section>;
}
