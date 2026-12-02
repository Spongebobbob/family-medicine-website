# 醫學學習資源維護說明

密碼保護入口 `/learning/`，單筆資源 `/learning/<id>/`。適用醫學生、住院醫師與醫療專業人員，資料來源與一般民眾的衛教文章分開。

本功能沿用 Next.js、既有品牌及字體。學習資源使用伺服器端共用密碼驗證，其他公開文章與工具維持預先產生；部署需要 Next.js 伺服器（如 Vercel），不能再只部署 out/ 靜態檔案。網站僅管理 metadata，PDF／PPT／Word 原始檔案留在 Google Drive，不需要 API、OAuth、資料庫或新套件。

## 最短上架流程

1. 將你有權分享的檔案上傳 Google Drive，確認沒有病人資料、私人資訊或未授權內容。
2. 在 Drive「共用」設定適合公開專區的檢視權限。若希望不登入 Google 就能開啟，使用「知道連結的任何人／檢視者」；組織政策可能限制此選項。不要為了測試而公開本來不應公開的檔案。
3. 複製檔案 ID，在 `src/data/learning-resources.ts` 的 `learningResourceData` 增加一筆 metadata。
4. 執行 `pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build`、`pnpm test:export`，確認網址與權限；推送並依專案現有方式部署後上架。

標記 `example: true` 的資料是示範卡片，不包含真實教材或檔案連結；正式資源不使用此標記。上架自己的檔案時可以移除示範資料。不要把示範卡片誤當成已上架教材。

## 新增 metadata

以下 `driveFileId` 是提示文字，**必須換成真實 ID 才可使用**，不能將它當作實際連結發布。日期改為實際上架／更新日。新增 metadata 後，目錄、篩選選項、分類數量、精選、單筆頁面與相關資源會自動產生，不需改前端元件。

```ts
{
  id: "family-medicine-clinic-notes",
  title: "你的資源標題",
  description: "說明適用對象、主題與學習用途。",
  category: "family-medicine",
  tags: ["門診學習", "筆記整理"],
  fileType: "PDF",
  publishedAt: "2026-12-02",
  updatedAt: "2026-12-02",
  driveFileId: "請換成實際的GoogleDrive檔案ID",
  featured: false,
  copyrightNotice: "填入檔案真正的著作權、授權與使用範圍。",
}
```

| 欄位 | 說明 |
|---|---|
| `id` | 必填、全站唯一、小寫英數與連字號。這是網址的一部分，上架後避免變更。 |
| `title`、`description` | 必填。簡潔描述，勿捏造教材內容或作者資格。 |
| `category` | 必填，填入 `learningCategories` 已有的 ID。 |
| `tags` | 必填陣列；可空陣列，不能空字串或重複。選單自動收集。 |
| `fileType` | 必填，如 PDF、PPTX、PPT、DOCX、DOC；畫面統一大寫，也可自行新增格式。 |
| `fileSize` | 選填字串，例如實際檔案大小。網站不使用 API 讀取大小，沒有確認就省略。 |
| `author`、`source` | 選填，只填真實作者／發行來源。未填不顯示，也不自動套用醫師署名。 |
| `publishedAt`、`updatedAt` | 必填 `YYYY-MM-DD`，更新日不可早於發布日。 |
| `driveFileId` | Drive 檔案 ID，不含 `/view` 或查詢參數。與 `previewUrl` 至少提供一種。 |
| `previewUrl` | 選填；省略時依 Drive ID 產生。外部或本地來源可直接填 HTTPS／站內根目錄網址。示範資料使用 null。 |
| `downloadUrl` | 選填；省略時依 Drive ID 產生下載入口；明確填 `null` 可隱藏可用下載按鈕，不會假裝已提供下載。 |
| `thumbnail` | 選填 HTTPS／站內圖片網址。縮圖必須有使用權；省略時使用乾淨文字卡片，不生成假縮圖。 |
| `featured` | 必填布林值，true 放入精選區。預設列表不重複顯示已列於精選的同一張卡片。 |
| `copyrightNotice` | 選填，單筆頁顯示授權與使用說明。 |
| `example` | 示範資料專用。true 時不可放 Drive ID、預覽或下載連結，避免誤導使用者。正式資源省略或設 false。 |

分類、日期、唯一 ID、URL 與必填欄位會在讀取資料時驗證，錯誤會使測試／建置失敗。驗證只能檢查格式，不能證明檔案存在、授權有效或 Drive 權限正確。

## 取得 Google Drive File ID

從 Drive 複製連結，通常形如：

```text
https://drive.google.com/file/d/檔案ID/view?usp=sharing
```

取 `/d/` 與 `/view` 之間的字串；或從 `https://drive.google.com/open?id=檔案ID` 的 id 參數取得。Google Docs／Slides 網址也通常在 `/d/` 後包含 ID，但其下載／匯出格式應另外確認。不要把共用資料夾 ID 當成單一檔案 ID。

## 預覽、外部開啟與下載

只有 `driveFileId` 時自動產生：

```text
預覽：https://drive.google.com/file/d/檔案ID/preview
外部：https://drive.google.com/file/d/檔案ID/view
下載：https://drive.google.com/uc?export=download&id=檔案ID
```

- PDF 優先使用 Drive iframe；Drive 可支援的 PPTX、Word 檔亦可使用相同檢視器。先顯示「載入 Google Drive 預覽」，使用者點選後才向 Google 載入 iframe，避免一進頁面就建立第三方連線。
- 「外部開啟」一直可用；畫面空白、權限不足、瀏覽器封鎖或行動裝置不支援時，仍可直接使用。
- 瀏覽器無法可靠讀取跨來源 iframe 內部的錯誤頁；不以 iframe load 事件宣稱檔案可讀。除了可偵測的 onError，另提供手動切換外部檢視器按鈕。
- 下載入口可能由 Drive 顯示檔案預覽、登入、病毒掃描、流量限制或下載確認頁，不能保證直接下載。檔案擁有者亦可能禁止下載。
- Google Docs／Slides 等原生文件若需要特定格式匯出，將已確認可用的匯出網址明確填入 `downloadUrl`；不要假設二進位檔下載入口可匯出所有原生文件。
- 若共用連結含 `resourcekey`，將完整 `/preview?resourcekey=...` 寫入 `previewUrl`，並明確提供含該 key 的實際下載連結，或設 `downloadUrl: null`。外部開啟會保留 previewUrl 的查詢參數。
- 其他 HTTPS 來源或 `/` 開頭的本地網址使用外部檢視器，不將任意網站嵌入 iframe。只有 `https://drive.google.com/file/d/.../preview` 可嵌入。

## 新增分類與標籤

在同一個資料檔 `learningCategories` 陣列新增 `{ id: "category-id", name: "顯示名稱" }`，便會自動出現在篩選選單並顯示資源數量，包括 0 筆分類。分類 ID 不可重複。

標籤直接加在各筆 `tags` 陣列，不需另外登錄，也不需改元件。相同標籤請使用一致字詞，避免「POCUS」與「pocus」被視為不同篩選項。

## 更新、移除與網址

- 更新同一份教材時，保留 id，修改描述、檔案連結及 updatedAt；publishedAt 保留原上架日期。
- 刪除 metadata 項目並重新建置／部署，即可移除網站頁面與入口；Google Drive 原始檔案不會被網站刪除。
- 新 ID 會生成新網址，舊網址則 404。若要保留舊外部連結，優先沿用原 ID，或另安排站方的正式重新導向。
- 更換 Drive 檔案需同步更新 driveFileId 及任何明確指定的 previewUrl／downloadUrl，避免新舊連結混用。

## 無法預覽的檔案

1. 用未登入 Google 的無痕視窗測試外部開啟連結，確認真正的訪客可讀權限。
2. 確認 ID 屬於檔案，沒有複製到資料夾、捷徑或已移除的項目。
3. 檢查 resourcekey、Google Workspace 組織限制、擁有者下載設定、檔案大小／格式與 Drive 流量限制。
4. 若 iframe 不支援但外部檢視器可用，可保留外部開啟方式；改成非 Drive preview URL 便不嵌入。
5. 無法確認權限或授權時，先移除 metadata，不用假連結或捏造檔案來填補卡片。

## 擴充與隱私界線

`src/lib/learning.ts` 處理驗證、搜尋／排序與連結解析；`learning-catalog.ts` 是資料讀取邊界。Google Drive 是目前的預設連結產生器，前端只接收正規化的連結。未來本地檔案、外部 URL、Cloudflare R2 等均可先以 previewUrl／downloadUrl 提供，不需改卡片。大量檔案仍放外部儲存，不放入 GitHub。

本專區 metadata 僅在專區密碼驗證後送到前端，不會靜態輸出學習資源頁。Git repository 及過往的公開版本不受此密碼保護；不要把秘密金鑰、私人憑證或敏感資訊放入資料。未來若加入會員或私人檔案，仍需建立檔案來源的授權與資料隔離。

目前原網站沒有深色模式；本專區沿用現有配色變數與響應式斷點，沒有另建全站主題。

## 驗證與檔案位置

- 資料：`src/data/learning-resources.ts`
- 模型／搜尋／URL：`src/lib/learning.ts`、`src/lib/learning-catalog.ts`
- 專區頁：`src/app/learning/`，共用元件：`src/components/learning/`
- 導覽：`src/components/layout.tsx`；sitemap：`src/app/sitemap.ts`
- 測試：`tests/learning.test.ts`、既有 `tests/export.test.mjs`

執行 `pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm test:export`。正式檔案上架後，另測手機／桌面的搜尋、組合篩選、空結果、PDF iframe、外部連結與實際下載。

專區初版的 CUA inventory 回報 `Local browser access is unavailable for this chat`；未宣稱完成手機或桌面實際畫面目視驗證。示範資料無真實檔案，不能據此確認正式檔案的實際預覽或下載權限；每次上架仍須另外檢查分享權限。

初版驗證紀錄（加入密碼前）：全站 lint、型別檢查、195 項測試、68 頁靜態建置及 7 項匯出檢查皆通過。匯出檢查涵蓋單一 H1、canonical、JSON-LD、內部路由及錨點。密碼版本已改用伺服器部署，見下方說明。

### 首份正式教材：健檢腹部超音波

- 2026-12-02 上架，資源 ID `abdominal-ultrasound-20260827`，分類「超音波與臨床技能」。課程日期為原稿標示的 2026-08-27，上架日期與課程日期分開。
- 原始檔 `健檢腹部超音波_20260827_V3.pptx`，48 頁、11,060,584 bytes。保留 PPTX 原檔，網站／GitHub 僅存 metadata，不轉成 Google Slides，也不重寫臨床內容。
- Drive ID `1DR9JHFcvDR4JxV8iYmv2K78LSdH0roSZ`。使用者操作分享設定後，連接工具回讀確認 `type: anyone`、`role: reader`、`allowFileDiscovery: false`。
- 原稿第 2 頁標示內部教學與引用素材限制；使用者在本次對話明確確認已取得整份簡報及引用素材的公開授權，再進行公開上架。原稿註記未被擅自刪除。作者不明，metadata 沒有猜測作者姓名或資格。
- 未登入下載實測 HTTP 200，取得的 11,060,584 bytes 與本機原稿 SHA-256 完全一致：`d46f86d8864d3b09a253f2734981db40f20f2f9750298ce545526bfedeef1f05`。
- 本次 metadata 更新通過 6 項學習資源測試、型別檢查、定向 ESLint、69 頁靜態建置與 7 項匯出檢查；單筆頁的真實 Drive／下載入口已檢查。原生電腦操作仍回報視窗無法啟用，未宣稱完成 iframe 畫面的目視驗證。

完整修改檔案：

- `src/data/learning-resources.ts`
- `src/lib/learning.ts`、`src/lib/learning-catalog.ts`
- `src/app/learning/page.tsx`、`src/app/learning/layout.tsx`、`src/app/learning/[id]/page.tsx`、`src/app/learning/learning.css`
- `src/components/learning/resource-browser.tsx`、`src/components/learning/resource-card.tsx`、`src/components/learning/resource-preview.tsx`
- `src/components/layout.tsx`：桌面／手機主導覽加入入口；手機站內連結統一用現有 Next Link。
- `src/app/globals.css`：只調整桌面導覽間距，以容納新入口。
- `src/app/sitemap.ts`：新增專區及正式資源網址，示範資料不列入 sitemap；仍遵循原有全站索引開關。
- `tests/learning.test.ts`、`docs/learning-resources.md`

參考：[Google Drive 共用設定](https://support.google.com/drive/answer/7166529)、[檔案瀏覽／下載欄位](https://developers.google.com/workspace/drive/api/reference/rest/v3/files)、[下載與匯出限制](https://developers.google.com/workspace/drive/api/guides/manage-downloads)、[resource key](https://developers.google.com/workspace/drive/api/guides/resource-keys)。本文僅參考連結行為，不串接 API。

## 專區密碼與部署

- 登入頁 `/access/learning/`；登入後可使用 `/learning/` 及其資源頁，12 小時後重新登入。學習資源頁面提供登出按鈕。
- 伺服器環境變數 `LEARNING_PASSWORD_HASH` 保存隨機鹽值與 scrypt 雜湊，格式為 64 個十六進位字元、冒號、64 個十六進位字元。勿使用 `NEXT_PUBLIC_`，勿將明碼、雜湊或 Cookie 寫入 repository 或 log。
- 執行 `pnpm exec tsx scripts/configure-learning-access.mts`，透過標準輸入提供新密碼（非命令列參數）。腳本產生雜湊並寫入目前連結的 Vercel production Secret；重新部署才生效。請透過安全輸入工具提供 stdin，避免會顯示輸入的終端。更換雜湊會讓所有舊登入失效。
- 本機可用 `createPasswordHash` 產生自己的測試密碼雜湊，放在已忽略的 `.env.local`，執行 build / preview。缺少設定時關閉存取，不會放行。
- Cookie 為 HttpOnly、SameSite=Strict，正式 HTTPS 使用 Secure；驗證簽章與到期時間，不在前端保存密碼。Proxy 和頁面／metadata 均驗證，私人 HTML / RSC 不做靜態輸出或共享快取。
- 這是共用密碼，沒有個別使用者或權限管理。登入端有每個執行個體的基本嘗試次數限制，不是跨伺服器的完整防暴力破解服務。
- **專區密碼不會變更 Drive 權限，也不能保護曾公開的 Git 歷史或已下載檔案。知道原始 Drive 連結的人仍可直接開啟。** 不要放病人資料或需嚴格保密的內容；如需檔案本身私密，需另行設計儲存及存取權限。
- 驗證：`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm test:export`、`pnpm test:access`。`test:export` 現檢查 `.next/server/app` 中公開頁面的預先產生結果；`test:access` 啟動本機正式伺服器測試匿名阻擋、登入、登出與 RSC。
