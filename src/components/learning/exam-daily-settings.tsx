"use client";
import { useState, type FormEvent } from "react";
import { maximumDailyQuestions, type DailyGoal, type DailySettings } from "@/lib/exam-model";
import { dailyQuota, validDailyGoal } from "@/lib/exam-progress";

export function ExamDailySettings({ value, disabled, onSave }: { value: DailyGoal | DailySettings; disabled: boolean; onSave: (goal: DailyGoal) => Promise<boolean> }) {
  const signature = `${value.total}:${value.wrongPercent}:${"updatedAt" in value ? value.updatedAt : "default"}`;
  const [previous, setPrevious] = useState(signature), [total, setTotal] = useState(String(value.total)), [ratio, setRatio] = useState(String(value.wrongPercent));
  const [saving, setSaving] = useState(false), [message, setMessage] = useState("");
  if (signature !== previous) { setPrevious(signature); setTotal(String(value.total)); setRatio(String(value.wrongPercent)); }
  const goal = { total: Number(total), wrongPercent: Number(ratio) };
  const valid = total.trim() !== "" && ratio.trim() !== "" && validDailyGoal(goal), quota = valid ? dailyQuota(goal) : null;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!valid || disabled || saving) return;
    setSaving(true); setMessage("");
    try { setMessage(await onSave(goal) ? "設定已保存在此瀏覽器，並納入 JSON 備份。今日已有的題組保持不變，新設定從下一個每日題組套用。" : "設定尚未完成保存，請查看本機儲存提示。"); }
    catch { setMessage("無法保存設定，請稍後再試。"); }
    finally { setSaving(false); }
  }
  return <details className="exam-daily-settings">
    <summary>每日練習設定</summary>
    <form onSubmit={event => void submit(event)}>
      <div className="exam-controls">
        <label htmlFor="exam-daily-total">每日題數（1–{maximumDailyQuestions}）<input id="exam-daily-total" type="number" min={1} max={maximumDailyQuestions} step={1} required inputMode="numeric" value={total} disabled={disabled || saving} onChange={e => { setTotal(e.target.value); setMessage(""); }} /></label>
        <label htmlFor="exam-daily-ratio">錯題複習比例（0–100%）<input id="exam-daily-ratio" type="number" min={0} max={100} step={1} required inputMode="numeric" value={ratio} disabled={disabled || saving} onChange={e => { setRatio(e.target.value); setMessage(""); }} /></label>
        <button type="submit" className="button secondary" disabled={disabled || saving || !valid}>{saving ? "儲存中…" : "儲存每日設定"}</button>
      </div>
      <p aria-live="polite">{quota ? `每日 ${quota.total} 題：優先 ${quota.fresh} 題新題、${quota.wrong} 題到期錯題。錯題數依比例四捨五入。` : "請輸入範圍內的整數題數與比例。"}</p>
      <p>今日題組若已產生，設定從明日起生效，不重抽或清除進度。錯題不足先補新題，新題不足再補其他複習題；完成後仍可追加練習。</p>
      <p role="status">{message}</p>
    </form>
  </details>;
}
