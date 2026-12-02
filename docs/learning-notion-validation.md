# Notion 整合驗證（2026-12-03，Asia/Taipei）

## 正式同步成功（加入根頁 Connections 後）

- 真實雙來源同步回 200，沒有來源錯誤；Notion 成功時間為 `2026-12-03 07:04:08 Asia/Taipei`，共 **7 頁（指定根頁 + 6 個子頁）、1,450 blocks、80 張表格、44 個圖片 blocks**。Drive 同時維持 6 份檔案。
- 加入根頁 Connections 後直接重新同步成功，未再更換 Token、密碼或部署程式。正式部署仍為 `dpl_CovmY3yh2cCYsTXTnRZZWnaRZxzC`。
- 逐頁 HTTP 驗證 7 頁均為 200、單一 H1、private/no-store、noindex、原文入口；6 個子頁各有目錄。將同步內容與實際 SSR article 比對，共 1,993 段原文／表格文字，未發現遺漏。
- 每個子頁各抽查一張圖片，共 6 張：受保護 media endpoint 均回 302 並附 private/no-store，新簽名 URL 的 **GET 均為 200 且為 image MIME**。簽名 URL 限定 GET，不能以 HEAD 403 推斷圖片無法讀取。其餘 38 張圖片未逐一下載；所有圖片 blocks 皆有原生閱讀入口。
- 使用真實同步快照執行共用搜尋／排序函式：全部 13、Drive 6、Notion 7；選取僅存在內文而非標題的文字可找到正確筆記，更新時間與標題排序均正確。首頁 13 個資源入口及根頁 6 個子頁連結完整。
- 未登入首頁／Notion 頁 307、圖片 API 401；指定根頁之外的既有父頁即使登入仍回 404。Drive 預覽 200，sitemap 未收錄 learning。原密碼／登入 session 與全部驗證設定保持不變。
- 本次只驗證真實授權與內容，不修改醫學筆記。程式測試沿用上一部署的 lint、typecheck、build、210 單元 + 4 HTTP + 7 靜態輸出全部通過結果。實際瀏覽器視覺檢視仍未完成，相關限制見下方紀錄。

## 已設定憑證、尚未加入 Connections 時的結果

- 管理者已新增 Production `NOTION_API_KEY`；重新部署及加入安全診斷後，正式部署為 `dpl_CovmY3yh2cCYsTXTnRZZWnaRZxzC`（實作 `0fbde9c`），READY。
- 真實雙來源同步回 200：Drive 成功讀取 6 份檔案；Notion 設定已生效，但官方 API 回 **404**，尚無可發布的完整筆記快照。需將指定根頁透過 Connections 授權給產生目前 API Key 的 Integration，並確認 workspace 相同。公開網址本身不代表 Integration 取得授權。
- API 失敗分類只保留 HTTP 狀態及固定提示，不儲存或回傳 provider response body、token 或 headers；額外測試確認敏感內容不會出現在診斷。
- 最新 lint、typecheck、build 通過；210 項單元、4 項 HTTP 及 7 項靜態輸出測試通過。
- 原密碼／部署前 session、匿名 Notion 頁 307、media 401 及 Drive 預覽均維持原行為。沒有修改任何驗證設定或既有密碼、Drive 環境變數。

## 初次部署紀錄（啟用憑證前）

- 實作 commit：`a8b058b`；正式部署 `dpl_ETqmrNcUU193zVoRsWmrdwBevqRe`，Vercel READY，https://fmdoc.vercel.app 。
- 原有密碼登入成功；部署前取得的 session 在部署後仍回 200。HttpOnly、SameSite=Strict、private/no-store 保持原狀。
- 未登入 Notion 頁：307 回原登入入口；media API：401。原驗證模組、proxy、cookie、login/logout、LEARNING_PASSWORD_HASH 與三項 Drive 環境變數均未修改。
- 正式站有 6 份 Drive 資源連結，抽查獨立頁與 Drive 預覽 200；首頁、高尿酸文章、eGFR 工具 200，sitemap 未包含 learning。
- 正式站手動同步冷卻後回 200，取得 6 份檔案、5 個資料夾（含根目錄），成功時間 `2026-12-03 00:29:30 Asia/Taipei`；提前嘗試回 429，原有限流正常。
- 新增 NOTION_ROOT_PAGE_IDS；**NOTION_API_KEY 尚未設定，正式站 Notion 尚未開始同步**。連線工具已能讀取指定根頁及其 6 個直接子頁面連結，但這不等於部署伺服器已有 API 授權。
- lint、typecheck、build 全部通過；209 項單元、4 項真實 Next HTTP（provider 模擬）及 7 項靜態輸出檢查通過。
- HTTP 模擬驗證：官方端點 GET-only、子頁／巢狀 blocks pagination、標題及內文搜尋資料、穩定網址、重新命名、跨根目錄搬移拒絕、獨立來源失敗保留快照、圖片簽名網址重新取得、未知 ID 拒絕、匿名 RSC／頁面／API 拒絕及原有 Drive／密碼行為。
- 手機／桌面 CSS 延續既有清單／卡片，新增原生表格與公式水平捲動。瀏覽器控制回報不可用，**未完成實際手機／桌面視覺檢視**。

上列初次部署待辦現已完成。日後在已授權根頁下編輯或新增子頁即可，等候 600 秒快取更新或按同步，不需修改 metadata 或重新部署。更換根頁或 Token 時依 [維護文件](learning-notion.md) 設定。
