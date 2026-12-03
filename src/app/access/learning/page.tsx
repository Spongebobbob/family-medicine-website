import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { accessConfigured, learningCookie, safeLearningPath, validSession } from "@/lib/learning-session";
import "./access.css";

export const metadata: Metadata = {
  title: "學習資源登入",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function LearningLogin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const next = safeLearningPath(typeof query.next === "string" ? query.next : undefined);
  const hash = process.env.LEARNING_PASSWORD_HASH;
  if (validSession((await cookies()).get(learningCookie)?.value, hash)) redirect(next);
  const ready = accessConfigured(hash);
  const message = query.error === "limited" ? "嘗試次數過多，請稍後再試。" : query.error ? "帳號或密碼不正確，請再試一次。" : "";
  return <div className="container page-space learning-access">
    <h1>醫學學習資源</h1>
    <p>請輸入帳號與密碼，繼續閱讀學習檔案與筆記。</p>
    {ready ? <form method="post" action="/access/learning/session/">
      <input type="hidden" name="next" value={next} />
      <label htmlFor="learning-username">帳號</label>
      <input id="learning-username" name="username" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={64} required aria-describedby={message ? "learning-error" : undefined} />
      <label htmlFor="learning-password">專區密碼</label>
      <input id="learning-password" name="password" type="password" autoComplete="current-password" maxLength={128} required aria-describedby={message ? "learning-error" : undefined} />
      {message && <p id="learning-error" role="alert">{message}</p>}
      <button className="button" type="submit">進入學習資源</button>
      <p className="learning-access-note">登入有效期限為 12 小時。使用共用裝置後請登出。</p>
    </form> : <p role="status">專區暫時無法登入，請稍後再試。</p>}
  </div>;
}
