# 第 21 章「類流感」編輯試作

從「學習資源 → 家專考古題練習」進入「第 21 章 類流感」。預設內容是原創流程示例。私人稿件只供既有授權學習者在本機試閱。

在授權電腦的使用者家目錄建立 `.fmdoc-private/chapter-21.json`，採 UTF-8。在 Windows 路徑是 `%USERPROFILE%\.fmdoc-private\chapter-21.json`。將檔案留在 repo、同步資料夾及網站目錄之外。以既有本機學習登入設定啟動開發站：

```powershell
$env:FMDOC_LOCAL_CHAPTER = '1'
pnpm dev
```

開啟 `http://127.0.0.1:3000/learning/exam/`。登入後，章節 API 才讀檔。本機私稿僅供開發模式使用。若有掛載開關但檔案不存在或格式錯誤，頁面會顯示讀取失敗。

```json
{
  "chapter_id": "21",
  "title": "類流感",
  "sections": [
    { "section_id": "intro", "heading": "段落標題", "body": "段落內文", "past_questions": [] }
  ],
  "mock": [
    { "stem": "這是什麼類型的練習？", "options": ["原創模擬", "歷屆試題"], "correct": 0, "explanation": "本題為原創操作示例。" }
  ]
}
```

每段使用唯一的 section_id。每筆 past_questions 填入既有題庫的 question_id 及來源 source。章節會就地顯示授權題庫中的題幹及全部選項。跨章題另填 kind 為 cross。題目補強放入 feedback，確認答案後才顯示。章節作答沿用題庫 ID 與統計，原本練習的進度和草稿會保留。

mock 的 correct 從 0 起算，指向 options 的正解。交卷後顯示成績和逐題詳解。模擬答案只留在這次章節畫面。

各段可加上 sources 陣列。每筆填 label（讀者辨識來源的名稱）與 url（完整 HTTPS 網址），會顯示在該段的「段落來源」。

若本機驗收需要重現已核實的題目，可在同一份私稿加入 local_bank，格式沿用 ExamBank，僅包含本章授權題目。將 FMDOC_LOCAL_EXAM_REPLAY 設為 1，搭配 FMDOC_LOCAL_CHAPTER=1 與本機學習登入設定，透過獨立瀏覽器設定檔及獨立連接埠進入。範例啟動命令為 `pnpm exec next dev --webpack --hostname 127.0.0.1 --port 38421`。此模式僅讀取本機題庫快照；題庫同步端點回應 405。缺少快照會顯示讀取失敗。正式建置與 Vercel 環境都會停用本機檔案掛載。

## Vercel 正式站

本章使用專案層級 Secret `FMDOC_CHAPTER_21_JSON`，環境只選 Production。值是 UTF-8 精簡 JSON，頂層僅含 chapter_id、title、sections、mock。保持既有學習登入與題庫設定；正式站的真題仍由現有題庫按 ID 提供。請勿將本機 local_bank、私稿、設定值或匯出的環境檔加入版本控制。

確認專案綁定正式網域、有權管理此專案，並確認讀者範圍後，才以私有輸入傳入值。避免將值置於命令列參數、終端輸出、建置設定或日誌。由 Node.js API 於通過登入後讀取環境變數。Preview 回傳 404；正式設定缺漏或格式錯誤回傳 503；未登入回傳 401。