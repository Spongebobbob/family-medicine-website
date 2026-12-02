import type { LearningCategory, LearningResourceInput } from "@/lib/learning";

export const learningCategories: LearningCategory[] = [
  { id: "family-medicine", name: "家庭醫學" },
  { id: "ultrasound-skills", name: "超音波與臨床技能" },
  { id: "internal-medicine", name: "內科醫學" },
  { id: "emergency-medicine", name: "急診醫學" },
  { id: "geriatrics", name: "老年醫學" },
  { id: "psychiatry", name: "精神醫學" },
  { id: "rehabilitation-msk", name: "復健與肌肉骨骼" },
  { id: "travel-medicine", name: "旅遊醫學" },
  { id: "evidence-research", name: "實證醫學與研究" },
  { id: "board-examination", name: "家醫專科考試" },
];

/** Replace these examples with metadata for files you are authorized to share. */
export const learningResourceData: LearningResourceInput[] = [
  {
    id: "example-family-medicine-notes",
    title: "家醫門診學習筆記（示範）",
    description: "展示如何整理筆記標題、分類與關鍵字。此項目只有 metadata，尚未提供實際筆記或檔案。",
    category: "family-medicine", tags: ["門診學習", "筆記整理"], fileType: "DOCX",
    publishedAt: "2026-12-02", updatedAt: "2026-12-02",
    previewUrl: null, downloadUrl: null, featured: true, example: true,
    copyrightNotice: "版型示範，不含實際教材。正式上架前請確認著作權與分享權限。",
  },
  {
    id: "example-ultrasound-slides",
    title: "超音波教學投影片（示範）",
    description: "展示投影片資源卡片與預覽頁的呈現方式。此項目不含臨床建議、實際投影片或虛構檔案連結。",
    category: "ultrasound-skills", tags: ["超音波", "教學投影片"], fileType: "PPTX",
    publishedAt: "2026-12-02", updatedAt: "2026-12-02",
    previewUrl: null, downloadUrl: null, featured: false, example: true,
    copyrightNotice: "版型示範，不含實際教材。正式上架前請確認著作權與分享權限。",
  },
  {
    id: "example-evidence-reading",
    title: "文獻閱讀紀錄（示範）",
    description: "展示 PDF 學習資源的資料結構。未附真實研究、統計資料或教材；上架檔案後可透過 Google Drive 預覽。",
    category: "evidence-research", tags: ["實證醫學", "文獻閱讀", "筆記整理"], fileType: "PDF",
    publishedAt: "2026-12-02", updatedAt: "2026-12-02",
    previewUrl: null, downloadUrl: null, featured: true, example: true,
    copyrightNotice: "版型示範，不含實際教材。正式上架前請確認著作權與分享權限。",
  },
];
