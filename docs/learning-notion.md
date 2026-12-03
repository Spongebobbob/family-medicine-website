# Notion 與 Google Drive 學習資源

## 一次設定

1. 在 [Notion Connections](https://www.notion.so/profile/integrations) 建立專用 internal integration，選筆記所在 workspace。僅保留 **Read content**，關閉寫入、留言及使用者資料權限。
2. 根頁右上角 `… → Connections → Connect to` 加入該 connection。公開網址不代表 API 已獲授權；不要連接其他私人頁面。
3. Vercel 專案 Settings → Environment Variables 新增 **NOTION_API_KEY**，Token 填入敏感值欄位，範圍選 Production。不要貼在聊天、GitHub、終端指令參數或 NEXT_PUBLIC_ 變數。
4. **NOTION_ROOT_PAGE_IDS** 為明確准許的根頁 ID，以逗號分隔；初始值為 `42338bef-6531-817e-9346-dde4eadd47e9`。可設定多個根頁，但每個根頁都需連接 Integration。
5. 第一次設定或更換環境變數需要部署一次；之後筆記增刪、改名、修改及搬移不需部署。**不需要變更 LEARNING_PASSWORD_HASH 或 Drive 變數。**

ChatGPT 的 Notion 連線與網站伺服器是不同憑證；不取得或重用其他應用的 OAuth token。

## 日常操作

- 在指定根頁下建立或編輯子頁。保留醫學原文、順序、巢狀 blocks 與階層，不生成摘要。
- `/learning/` 統一顯示 Google Drive 與 Notion 資源，固定依最近更新排序。保留分類連結與頁面下方的關鍵字搜尋，不顯示來源、排序、分類、格式下拉選單。搜尋涵蓋筆記內文、表格、caption、公式及分類。同步時間、更新狀態與同步按鈕也在頁面下方；沒有公開搜尋 API。
- `/learning/notion/[pageId]/` 是穩定網址；根頁內搬移／改名不改 ID。子頁連結與麵包屑支援多層瀏覽。
- 兩個來源各自保存 600 秒的 Next Data Cache。下方「同步資源」同時更新兩來源；各自顯示成功時間及錯誤。失敗保留舊完整快照，不影響另一來源。
- 沿用既有每分鐘手動同步限制及 Origin 驗證。官方 REST API 僅 GET，350ms 請求間隔，處理 pagination，最多 4 次重試，429/529 尊重 Retry-After；超過 30 秒 cooldown 中止該次快照並保留舊資料，不提早重試。
- 階層沒有固定深度上限，但受 240 秒工作預算、Vercel 執行限制及 Next Data Cache 單筆大小限制約束。超限視為失敗，**不發布部分內容**。大量資料未來需每頁持久化或分段佇列，目前沒有資料庫或常駐背景工作。
- 每個 instance 有限流與請求合併，共享快照另有成功同步 cooldown；不宣稱原子式跨 instance 限流。

## 原生閱讀與附件

支援標題、粗斜體、底線、刪除線、文字及背景色、清單、唯讀待辦、表格、Toggle、可折疊標題、Callout、引用、公式（KaTeX）、程式碼、圖片、PDF、音訊、影片、附件與子頁。手機延續清單、桌面卡片；寬表格／公式／程式碼橫向捲動。目錄錨點自動展開目標的上層 Toggle。

受 session 保護的 `/api/learning/notion/media/[pageId]/[blockId]/` 即時驗證頁面及 block 階層，再向官方 API 取得新 file object，回傳 no-store 短效 redirect。簽名 URL 不寫入程式或內容快照；過期後重新載入網站附件端點取得新網址。失敗時仍有原文連結。外部附件僅 HTTPS redirect，伺服器不抓取任意外部網址，也不轉送 Notion token。

登入者取得的上游短效 URL 在有效期內可直接開啟；外部檔案服務本身的權限仍適用。網站端點都受原有驗證保護。

未支援 blocks（如 child database、專用 widget、外部 synced block）會顯示類型、可讀文字與原文錨點，不靜默忽略。不沿 mention、超連結或 synced_from 擴張讀取私人內容。資料庫資料列目前不當成子頁遍歷；若需要資料庫來源，需另行明確授權及實作 data source query。

## 驗證與排錯

1. 以帳號 `fmdoc` 與原密碼登入，確認雙來源時間、分類、內文搜尋及排序。
2. 增刪改名後等快取或手動同步；根目錄內網址穩定，移出根目錄立即拒絕獨立頁及附件，完整同步後目錄也移除。
3. 登出後學習頁／筆記／RSC 應回登入，sync／media API 應 401。noindex、sitemap 排除及 cookie 設定保持原狀。
4. 「尚未設定」：檢查兩個環境變數；「無法同步」：檢查 token workspace、Read content、根頁 Connections、ID 及 provider 限流。
5. `pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm test:learning`、`pnpm test:export`。HTTP 測試使用子程序官方端點替身，不需要真實憑證。

官方依據：[blocks pagination](https://developers.notion.com/reference/get-block-children)、[rate limits](https://developers.notion.com/reference/request-limits)、[file URL expiry](https://developers.notion.com/reference/file-object)。
