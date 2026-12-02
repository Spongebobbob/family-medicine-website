# Drive 學習資源驗證紀錄（2026-12-02）

## 變更範圍

- `src/lib/learning-drive-model.ts`：前端可用的純 metadata、格式、搜尋及排序。
- `src/lib/learning-drive-api.ts`：Service Account 唯讀驗證、Drive API v3、遞迴與分頁、即時根目錄範圍檢查。
- `src/lib/learning-drive.ts`、`learning-sync.ts`：600 秒 Next Data Cache、完整快照、手動同步、錯誤保留與限流。
- `src/app/learning/`：首頁、分類頁、File ID 動態檔案頁、舊教材網址重新導向；保留共用預覽元件。
- `src/app/api/learning/sync/route.ts`：同來源 POST 同步及 429 回應。
- `src/components/learning/drive-resource-browser.tsx`、`drive-resource-card.tsx`、`src/app/learning/learning.css`：階層、搜尋、格式、排序、卡片／清單及同步狀態。
- `src/proxy.ts`、`src/app/access/learning/page.tsx`：移除舊密碼驗證，維持 noindex／no-store。
- 移除舊密碼程式、手動 metadata、舊目錄元件及對應的過時測試；不再同時維護兩套來源。
- `.env.example`、`README.md`、`docs/learning-resources.md`：無真實憑證的完整維護教學。
- `package.json`、`pnpm-lock.yaml`：僅新增官方 google-auth-library；沒有資料庫或新的 UI 套件。

## 已通過

- `pnpm lint`、`pnpm typecheck`、`pnpm build`。
- `pnpm test`：199 項，全數通過，包括 10 項 Drive／同步／呈現測試與原有文章、健康工具測試。
- `pnpm test:export`：7 項，全數通過，檢查既有公開頁面、文章文獻、內部連結及工具表單。
- `pnpm test:learning`：2 項正式 Next.js HTTP 整合測試，全數通過。

整合測試啟動真正的 `next start`，僅在子程序預載的測試工具中替換 Google 網路回應，使用臨時產生的 RSA key，沒有使用真實 Google 憑證。涵蓋：設定缺漏、匿名存取、noindex、舊網址、同來源檢查、限流、分頁、巢狀分類、任意 File ID 拒絕、600 秒背景更新、不重新部署即反映重新命名／搬移、手動更新跨路由可見、供應商失敗後保留快照、搬出根目錄後立即拒絕檔案頁。

## 初版待設定紀錄與目視限制

- 指定根資料夾已由 Drive 連線確認名稱「衛教網站學習資料」，當時 listing 為空。Vercel 已設定使用者提供的根目錄 ID。
- 初版檢查時 Vercel 尚無 Service Account email 或 private key；實際啟用結果見下方紀錄。
- Google iframe 在實際裝置的畫面仍需目視驗收。
- CUA browser inventory 回報 `Local browser access is unavailable for this chat`，無可控制的瀏覽器分頁。已檢查響應式 CSS 及 SSR／HTTP 結果，沒有宣稱完成手機、平板、桌面的畫面目視或互動驗收。
- 程式內限流是執行個體限制加共享成功快照冷卻，不是原子性的分散式限流。跨執行個體的嚴格保護請依維護文件設定 Vercel Firewall 規則。

設定與日後上架請見 [維護說明](learning-resources.md)。

## 正式站部署確認

- 程式提交 `ca8392d` 已部署至 `https://fmdoc.vercel.app`，Vercel 回報 READY。
- 正式 `/learning/` 回傳 200，不再要求密碼，具 noindex 與設定中提示。無效 File ID 回傳 404。
- 同步 API 在缺少憑證時回傳 503、跨來源 POST 回傳 403、短時間重複要求回傳 429。
- 正式首頁、高尿酸文章、eGFR 工具皆回傳 200；sitemap 不含學習資源。
- `GOOGLE_DRIVE_ROOT_FOLDER_ID` 已設定；檢查時 email 與 private key 尚缺，真實同步尚待完成設定。
- 嘗試移除舊 `LEARNING_PASSWORD_HASH` 時，Vercel CLI 要求額外人工確認並未執行刪除。該變數保留，新版無任何讀取或驗證依賴，取消密碼已生效。

## 真實 Drive 啟用與公開分享相容性修正

- 使用者完成 Google 官方登入授權後，建立專用 Cloud 專案 `fmdoc-learning-20261202`、啟用 Drive API／IAM，建立 `fmdoc-learning-reader` Service Account。未授予該帳戶任何專案管理角色。
- 專用帳戶的 email 與 private key 已透過標準輸入寫入 Vercel Production Sensitive 變數，未寫入 repository、命令列參數或設定檔。臨時設定／診斷 key 已撤銷，僅保留網站正式使用的一把 key。
- 根資料夾本來已有 anyone／reader，沿用其現有公開範圍，未擴大分享。Service Account 的 Drive 唯讀 token 實測根目錄與 listing HTTP 200。
- 建立「超音波與臨床技能」子資料夾，將原已獲公開授權的腹部超音波簡報搬入，檔案 ID 與內容不變。回讀父目錄及 11,060,584 bytes 大小一致。
- 真實 Google `files.get` 對這些連結分享資源省略 `parents`。修正為根目錄確認加逐層 `files.list` 父目錄查詢，每層皆需確認實際成員關係；不因缺少欄位而放行，也不讀取未知父目錄 ID。
- 新增缺少 parents 欄位的回歸測試，HTTP 模擬亦採相同回應。11 項 Drive 單元測試、2 項 HTTP 整合、7 項公開頁檢查、型別檢查、建置與定向 lint 均通過。
- 修正後程式以真實 Service Account 實測：1 份教材、根目錄及 1 個子分類，檔案驗證成功，預覽與下載連結均可產生。正式手動同步 HTTP 200，configured=true、1 份資源。
- 提交 `60e8c07` 已部署，Vercel 回報 READY。正式首頁、分類頁及檔案頁均 HTTP 200，列出真實簡報且維持 noindex；根目錄外 ID HTTP 404，衛教文章及 eGFR 工具 HTTP 200。
- 未登入的 Google Drive 下載 HTTP 200，11,060,584 bytes；SHA-256 與原稿 `d46f86d8864d3b09a253f2734981db40f20f2f9750298ce545526bfedeef1f05` 一致。此為 HTTP 與內容完整性驗證，未冒稱已完成 iframe 的手機畫面目視。
- 設定完成後回讀 IAM，網站 Service Account 僅保留 1 把 user-managed 正式 key。兩把本次設定／診斷使用過的臨時 key 均已撤銷。

## 恢復專區密碼，保留 Drive 自動同步

- 依使用者最新要求，恢復共用密碼登入。Vercel 重新產生同一密碼的加鹽雜湊，讓恢復前的登入 Cookie 失效；未將明碼或雜湊寫入 Git。
- Proxy 保護全部 learning 頁面與 learning API；資料來源函式在讀取快取或 Drive 前再次驗證。同步 handler 另驗證 Cookie，未登入回傳 401，不回傳資源資料。
- Cookie 為 HttpOnly、SameSite=Strict、正式 HTTPS 使用 Secure，12 小時到期；專區提供登出。登入可返回原先的檔案／分類頁，重新導向只允許站內 learning 路徑。
- 同步快取、分類、穩定 File ID 頁面及 Google Drive 憑證維持原設定。Drive 已公開連結不受網站入口密碼保護。
- 全站 lint、型別檢查、build、203 項單元測試、7 項公開頁面檢查及 3 項正式伺服器整合測試通過。整合測試涵蓋快取已存在時的匿名／RSC／預載阻擋、錯誤密碼、登出、缺少密碼設定封鎖，以及登入後的 Drive 同步與錯誤保留。
