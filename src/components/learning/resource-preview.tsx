"use client";

import { useState } from "react";

export function ResourcePreview({ title, embedUrl, openUrl, example }: { title: string; embedUrl: string | null; openUrl: string | null; example?: boolean }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return <section className="learning-preview" aria-labelledby="resource-preview-title">
    <div className="learning-preview-heading"><h2 id="resource-preview-title">線上預覽</h2>{openUrl && <a href={openUrl} target="_blank" rel="noopener noreferrer" className="text-link">外部開啟<span className="sr-only">（另開視窗）</span></a>}</div>
    {example ? <div className="learning-preview-placeholder"><p><strong>這是版型示範，尚未提供檔案。</strong></p><p>正式資源上架後，這裡可載入 Google Drive 預覽，並提供外部開啟連結。</p></div>
      : embedUrl && !failed ? <>
        {!loaded ? <div className="learning-preview-placeholder"><p>透過 Google Drive 閱讀這份學習資源。</p><button type="button" className="button" onClick={() => setLoaded(true)}>載入 Google Drive 預覽</button></div>
          : <iframe className="learning-preview-frame" src={embedUrl} title={`${title}－Google Drive 檔案預覽`} loading="lazy" allow="fullscreen" allowFullScreen referrerPolicy="no-referrer" onError={() => setFailed(true)} />}
        <p className="learning-preview-help">若畫面空白、要求登入或無法顯示，請使用「外部開啟」。瀏覽器無法可靠偵測 Google Drive 的所有權限或嵌入問題。</p>
        {loaded && <button type="button" className="learning-reset" onClick={() => setFailed(true)}>預覽無法顯示，改用外部開啟</button>}
      </> : <div className="learning-preview-placeholder"><p>{failed ? "預覽無法顯示，請在外部檢視器開啟。" : "這個來源目前使用外部檢視器。"}</p>{openUrl && <a className="button" href={openUrl} target="_blank" rel="noopener noreferrer">開啟檔案<span className="sr-only">（另開視窗）</span></a>}</div>}
  </section>;
}
