# 醫學學習資源：Google Drive 管理教學

Notion 與既有 Drive 並存，設定與同步說明見 [Notion 維護文件](learning-notion.md)。既有密碼、session 與存取權限保持不變。

## 架構與操作

網站沿用 Next.js App Router、TypeScript、Vercel 與現有品牌。衛教文章及健康工具維持原有功能。學習資源不再讀取手動 metadata，採用伺服器端共用帳號與密碼，帳號為 `fmdoc`；登入入口為 `/access/learning/`，登入有效 12 小時，可由專區內登出。所有學習頁及同步 API 為 noindex，並排除於 sitemap。**noindex 不是存取權限。專區頁面與同步 API 均需通過帳號密碼登入驗證，但已公開的 Drive 連結仍可直接開啟。**

- `/learning/`：全部分類、最近更新資源、同步按鈕；手機自動使用清單，電腦使用卡片，無需手動切換。頁面最下方僅保留關鍵字搜尋，統一顯示兩個來源並依最近更新排序；不提供來源、排序、分類或格式下拉選單。
- `/learning/folder/[folderId]/`：分類、子分類、檔案數與階層麵包屑；最下方的關鍵字搜尋涵蓋當前分類及其子分類。
- `/learning/file/[fileId]/`：獨立檔案頁、Google Drive 預覽、外部開啟、下載或匯出連結。
- `POST /api/learning/sync/`：同來源手動同步，不接受檔案或根目錄參數。

首頁保留標題，兩個來源的最後同步時間及更新狀態移至頁面下方，不顯示英文標語、介紹段落、同步頻率說明或重複的「全部資源」入口。關鍵字搜尋、同步按鈕與登出按鈕位於頁面下方；分類頁只保留頁首麵包屑，不再重複顯示路徑或「包含下層分類」檔案數說明。資源卡片以可點擊的檔名及可選說明呈現，不顯示格式、大小、分類、更新日期或操作按鈕；點檔名進入獨立資源頁後可預覽、下載。

Google Drive 是檔案資源來源。指定根目錄：[衛教網站學習資料](https://drive.google.com/drive/folders/1btOmIpgUKUY65qxQY34dHXZn9fpqIYO7)。在其中建立資料夾作為分類，子資料夾作為子分類，檔名作為標題；Drive 的 description 作為網站說明。沒有 description 就不顯示說明，不自動捏造摘要或作者。

新增、重新命名、刪除、搬移檔案後不需修改程式或重新部署。搬到根目錄外或垃圾桶後，完整同步會移除資源。File ID 是穩定網址，重新命名及根目錄內搬移不會更換檔案網址；刪除後重新上傳會產生新 ID。資料夾也使用 ID，改名不會破壞分類網址。

舊的 `/learning/abdominal-ultrasound-20260827/` 保留重新導向。原簡報必須實際放入指定根目錄或其子資料夾，才會在新系統提供內容；重新導向不會繞過範圍檢查。舊示範卡片與手動 catalogue 已移除。

## 1. 建立 Google Cloud Project 並啟用 API

1. 登入 [Google Cloud Console](https://console.cloud.google.com/)，建立或選擇專用專案，例如 fmdoc-learning。
2. 開啟「API 和服務 → 程式庫」，搜尋 **Google Drive API**，點選啟用。使用的是 Drive API v3。
3. 這個伺服器唯讀整合不需要建立一般使用者 OAuth 登入畫面、API key、網域全權委派或資料庫。

## 2. 建立 Service Account

1. 「IAM 與管理 → 服務帳戶 → 建立服務帳戶」，建立專用帳戶。
2. 不需為讀取 Drive 檔案授予 Google Cloud Project Owner／Editor 等專案角色。Drive 檔案權限由下一節的資料夾共用決定。
3. 複製帳戶 email，例如 `learning-reader@your-project.iam.gserviceaccount.com`（這只是格式範例，不能直接使用）。
4. 進入該帳戶「金鑰 → 新增金鑰 → 建立新的金鑰 → JSON」，下載並安全保存。
5. 如組織政策禁止建立 Service Account key，請由組織管理者處理政策或另規劃 Workload Identity；不要繞過組織政策。
6. JSON 的 `client_email` 與 `private_key` 用於 Vercel 設定。**不要上傳 JSON 到網站、GitHub、Drive 教材根目錄或聊天，也不要使用 NEXT_PUBLIC_ 變數。**

網站只請求 `https://www.googleapis.com/auth/drive.readonly`，程式僅發送 Drive 的 GET 請求；不建立、修改、刪除或變更檔案分享權限。使用官方 google-auth-library 取得短效 access token，憑證及 token 不送到前端。

## 3. 設定根資料夾與分享

1. 開啟指定學習根資料夾，點「共用」，將 Service Account email 加為「檢視者」。
2. 使用專用 Service Account，僅分享這個根資料夾。不要分享個人 Drive、其他無關資料夾或設定網域全權委派。
3. 根目錄連結形如 `https://drive.google.com/drive/folders/FOLDER_ID`，`folders/` 後面到 `?` 前的字串就是 Root Folder ID。
4. 子資料夾和檔案通常繼承父資料夾權限；受限存取、組織政策或跨共用雲端硬碟可能影響繼承，需確認 Service Account 確實可讀。
5. 將舊有教材搬進這個根目錄或其子資料夾，才會納入自動目錄。

網站遞迴處理每個子資料夾及 pagination，支援 Shared Drive 的讀取參數。忽略垃圾桶與所有捷徑，避免捷徑指向根目錄外的檔案。不透過任意 File ID 讀取其他檔案：必須先在完整根目錄快取中存在，檔案頁再即時驗證檔案及每層父資料夾仍位於根目錄。驗證失敗不顯示預覽或下載連結。新搬入尚未同步的資料夾需等下一次同步才可讀。

Google 對連結分享的檔案可能省略 `files.get` 的 parents 欄位。因此即時驗證使用已知父資料夾的 scoped listing 逐層確認成員關係，並處理所有分頁，不依賴缺漏的 parents，也不跳過範圍檢查。

目前已啟用的專用帳戶為 `fmdoc-learning-reader@fmdoc-learning-20261202.iam.gserviceaccount.com`。根目錄目前已有連結公開檢視權限，此帳戶已實測可讀，網站不需使用個人 Google OAuth token。若日後移除公開分享，需先將這個帳戶具名加入為檢視者；訪客的預覽權限則仍需另行安排。

## 4. 設定 Vercel Environment Variables

選擇目前 fmdoc 專案 → Settings → Environment Variables，將下列三項設定在 **Production**；若要使用 Preview，再另外設定 Preview。

| 變數 | 值 |
|---|---|
| `GOOGLE_DRIVE_ROOT_FOLDER_ID` | 指定根資料夾 ID，僅一個，不接受前端覆寫 |
| `GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL` | JSON 中的 client_email |
| `GOOGLE_DRIVE_PRIVATE_KEY` | JSON 中的 private_key，包含 BEGIN／END PRIVATE KEY；可直接貼 PEM 多行文字或保留字面 `\n` |

三者都是 server-side 變數；private key 請標為 Sensitive。不要把完整 JSON 填進 private key 欄位。不要變更現有 NEXT_PUBLIC_SITE_URL、INDEX_SITE 或其他功能設定。

初次設定／更換金鑰／更換根目錄需要重新部署，讓新的環境變數生效。**日後在同一根目錄內管理檔案不需要重新部署。** 根目錄、Service Account 或 key 改變會使用獨立快取，避免舊目錄混入新目錄。

本機複製 `.env.example` 為已被 gitignore 排除的 `.env.local`，填入相同三項設定，再執行 `pnpm dev` 或 build／preview。`.env.example` 的憑證欄位保持空白。正式站亦需 `LEARNING_PASSWORD_HASH`：以隨機鹽值與 scrypt 保存共用密碼雜湊，不使用 NEXT_PUBLIC_。透過安全標準輸入執行 `pnpm exec tsx scripts/configure-learning-access.mts` 可設定 production Secret，重新部署後生效；變更雜湊會使舊登入失效。不要在命令列參數、Git 或對話輸入私鑰／密碼雜湊。

## 5. 公開預覽及下載

Service Account 可讀 **不代表匿名訪客可讀檔案**。網站不代理私人檔案、不將 server access token 注入 iframe，也不自動公開分享檔案。

如希望訪客不登入 Google 就能預覽／下載，請由檔案擁有者對具有公開授權的教材設定「知道連結的任何人 → 檢視者」，並用未登入 Google 的瀏覽器測試。可以在適合公開的根目錄設定並檢查繼承情況；不要公開病人資料、個人資訊或未授權教材。檔案擁有者／組織仍可能限制下載。

- PDF、PPT/PPTX、DOC/DOCX、XLS/XLSX、圖片及其他一般檔案：Google Drive file preview。
- Google Docs／Slides／Sheets：對應 Google 文件預覽，原生檔案的下載使用 API 實際提供的 Office 格式或 PDF exportLinks。
- 不支援的原生格式：外部開啟，只有 API 確認 canDownload 且提供有效連結時才顯示下載。
- 檔案頁開啟後直接載入 Google Drive iframe，無需點擊載入按鈕；保留預覽標題旁的外部開啟入口。下載／匯出及返回學習資源按鈕位於預覽下方。
- API 能確認 Service Account 的下載能力，不能保證匿名訪客同樣可下載；仍需實測 Drive 共用設定、瀏覽器、流量限制及病毒掃描頁面。

## 6. 快取、自動同步、手動同步與錯誤

使用 Next.js Data Cache（Vercel 託管），完整目錄快取 **600 秒**，到期由下一個請求觸發重新驗證，不是每十分鐘固定執行的排程。過期資料可先顯示，再在背景更新；開著的頁面在可見且資料過期時會重新讀取伺服器結果。顯示的最後同步時間是完整成功掃描的 UTC 時間。

「同步資源」呼叫唯讀同步 API，按鈕顯示「同步中…」。會先取得完整新目錄，成功才替換 Data Cache；失敗保留上次完整目錄並顯示提示。初次就失敗或快取不可用時顯示無法載入，不偽裝成空資料夾。600 秒背景重新驗證失敗時 Next 保留舊快取；顯示更新待完成／同步失敗提示。未設定 Service Account 時顯示設定中，不回退到舊 metadata。

手動同步需有效的 HttpOnly 登入 Cookie，未登入回傳 401；只接受同來源 POST，不接受可指定檔案或根目錄的參數。每個執行個體對訪客 IP 設一分鐘冷卻，上次成功快照的時間提供跨執行個體的一分鐘成功同步冷卻；同執行個體的重複同步合併。429 回應提供 Retry-After，失敗也會暫時退避。

**這不是具原子性的全域限流：冷啟動、同時失敗或多個執行個體仍可能重疊。** 如公開流量較大，請在 Vercel Firewall 加一條 path 等於 `/api/learning/sync/`、method POST、依 IP 一分鐘一次的 Rate Limit 規則（429）；此平台設定可提供跨執行個體保護，不需資料庫。規則方案及費用需依 Vercel 顯示確認，程式不會自行啟用付費服務。

目前每次掃描有 45 秒、2,000 資料夾、20,000 檔案與 100 層深度的保護上限，API 單次請求逾時 15 秒；到達限制會整次失敗並保留舊資料，不會悄悄截斷分類。Vercel Data Cache／函式時間亦有平台限制；大到超過平台快取限制的目錄需要分片設計，不應直接放寬上限。

## 7. 驗證步驟

1. 建立「家庭醫學／超音波」兩層資料夾，放一份有授權的測試 PDF，以及 Office 或 Google 原生檔案。
2. 開啟 `/learning/` 並先登入，確認分類階層與最近更新。手機寬度（767px 以下）應顯示以分隔線區分的清單，較寬螢幕使用卡片；在頁面最下方測試關鍵字搜尋。
3. 記錄檔案頁網址，重新命名檔案，等待快取重新驗證或按手動同步；標題改變，網址不變。
4. 將檔案移至根目錄內其他子資料夾，確認分類更新。將檔案移出根目錄／移至垃圾桶，同步後列表移除，直接舊網址也不能取得檔案內容。
5. 測試多於一頁的 listing、空資料夾、不同層級相同檔名。捷徑不應納入。
6. 暫時撤銷 Service Account 的資料夾權限，測試錯誤提示與既有目錄保留；檔案頁不能在即時驗證失敗時提供檔案。恢復權限後稍候再同步。
7. 一分鐘內再次同步應得到 429，不清空原本列表。用無痕視窗確認公開預覽與下載，不將站內 noindex 當成保密。
8. 執行 `pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm test:export`、`pnpm test:learning`。

測試的模擬 Drive 資料與 RSA 金鑰僅由測試程序建立，不是真實 Google 憑證。真實 Service Account 權限、Google iframe 顯示及 Drive 分享仍需實際設定後驗收。

## 官方參考

- [Service Account 驗證](https://developers.google.com/identity/protocols/oauth2/service-account)
- [建立 Service Account](https://docs.cloud.google.com/iam/docs/service-accounts-create)
- [建立與刪除 key](https://docs.cloud.google.com/iam/docs/keys-create-delete)
- [Drive 檔案搜尋](https://developers.google.com/workspace/drive/api/guides/search-files)
- [Drive files.list 與 pagination](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/list)
- [下載與匯出](https://developers.google.com/workspace/drive/api/guides/manage-downloads)
- [Next.js Data Cache](https://nextjs.org/docs/app/api-reference/functions/unstable_cache)
- [Vercel Firewall 限流](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)

## 帳號密碼登入

登入表單必須同時輸入帳號 `fmdoc` 與既有密碼；只提交密碼、錯誤帳號或錯誤密碼均不會核發 session，並顯示相同錯誤訊息。帳號在伺服器端以 `learningUsername` 設定；密碼維持既有 `LEARNING_PASSWORD_HASH`，不另存明文、不重設 Vercel Secret。登入有效期、HttpOnly／Secure／SameSite cookie、登出、Origin 檢查、節流與學習頁／API 權限沿用既有機制，原有有效 session 可繼續使用至到期。
