"use client";

import { useState } from "react";

export function ResourcePreview({ title, embedUrl, openUrl, example }: { title: string; embedUrl: string | null; openUrl: string | null; example?: boolean }) {
  const [failed, setFailed] = useState(false);
  return <section className="learning-preview" aria-labelledby="resource-preview-title">
    <div className="learning-preview-heading"><h2 id="resource-preview-title">線上預覽</h2>{openUrl && <a href={openUrl} target="_blank" rel="noopener noreferrer" className="text-link">外部開啟<span className="sr-only">（另開視窗）</span></a>}</div>
    {example ? <div className="learning-preview-placeholder"><p><strong>這是版型示範，尚未提供檔案。</strong></p><p>正式資源上架後，這裡可載入 Google Drive 預覽，並提供外部開啟連結。</p></div>
      : embedUrl && !failed ? <iframe className="learning-preview-frame" src={embedUrl} title={`${title}－Google Drive 檔案預覽`} loading="eager" allow="fullscreen" allowFullScreen referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        : <div className="learning-preview-placeholder"><p>{failed ? "預覽無法顯示，請在外部檢視器開啟。" : "這個來源目前使用外部檢視器。"}</p>{openUrl && <a className="button" href={openUrl} target="_blank" rel="noopener noreferrer">開啟檔案<span className="sr-only">（另開視窗）</span></a>}</div>}
  </section>;
}
