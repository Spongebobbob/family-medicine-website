"use client";
import { useState } from "react";
import type { ExamAsset } from "@/lib/exam-model";
function MediaAsset({ asset, year }: { asset: ExamAsset; year: number }) {
  const [failed, setFailed] = useState(false), [reload, setReload] = useState(0);
  const caption = (asset.block.caption || []).map(t => t.text).join("");
  const src = `/api/learning/exam/media/${year}/${asset.block.id}/${reload ? `?reload=${reload}` : ""}`;
  // eslint-disable-next-line @next/next/no-img-element -- private media cannot use a public optimizer.
  return <figure className="exam-asset">{failed ? <p role="status">圖片未能載入。<button type="button" className="learning-reset" onClick={() => { setReload(reload + 1); setFailed(false); }}>重新載入</button></p> : asset.block.type === "image" ? <img key={reload} src={src} alt={caption || "題目原始圖片，請配合題幹閱讀"} loading="lazy" onError={() => setFailed(true)} /> : <a href={src} target="_blank" rel="noreferrer">開啟題目附件</a>}<figcaption>{caption} <a href={src} target="_blank" rel="noreferrer">開啟原圖／附件</a></figcaption></figure>;
}
export function ExamAssets({ assets, year }: { assets: ExamAsset[]; year: number }) {
  return assets.map(asset => asset.block.type === "table" ? <div key={asset.block.id} className="notion-table" role="region" aria-label="題目原始表格，可橫向捲動" tabIndex={0}><table><tbody>{asset.block.children.map((row, i) => <tr key={row.id}>{row.cells?.map((cell, j) => { const header = (i === 0 && asset.block.headerRow) || (j === 0 && asset.block.headerColumn), content = cell.map(t => t.text).join(""); return header ? <th scope={i === 0 && asset.block.headerRow ? "col" : "row"} key={j}>{content}</th> : <td key={j}>{content}</td>; })}</tr>)}</tbody></table></div> : <MediaAsset key={asset.block.id} asset={asset} year={year} />);
}
