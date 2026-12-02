import Link from "next/link";
import katex from "katex";
import type { ReactNode } from "react";
import { flatBlocks, noteHref, originalNote, safeNoteUrl, type NoteBlock, type RichText } from "@/lib/learning-notion-model";

function Equation({ expression, display = false }: { expression: string; display?: boolean }) {
  let html: string | undefined;
  try { html = katex.renderToString(expression, { displayMode: display, throwOnError: true, trust: false, strict: "error", output: "htmlAndMathml", maxExpand: 500, maxSize: 20 }); } catch {}
  return html ? <span className="notion-equation" dangerouslySetInnerHTML={{ __html: html }} /> : <span>公式：<code>{expression}</code>（無法排版，請查看原文）</span>;
}
function colorClass(color?: string) { return /^(gray|brown|orange|yellow|green|blue|purple|pink|red)(_background)?$/.test(color || "") ? `notion-${color}` : ""; }
export function NoteRichText({ parts }: { parts: RichText[] }) {
  return parts.map((part, index) => {
    let node: ReactNode = part.equation ? <Equation expression={part.equation} /> : part.text;
    if (part.annotations.code) node = <code>{node}</code>;
    if (part.annotations.bold) node = <strong>{node}</strong>;
    if (part.annotations.italic) node = <em>{node}</em>;
    if (part.annotations.underline) node = <u>{node}</u>;
    if (part.annotations.strikethrough) node = <s>{node}</s>;
    const href = safeNoteUrl(part.href); if (href) node = <a href={href} rel="noreferrer">{node}</a>;
    return <span key={index} className={colorClass(part.annotations.color)}>{node}</span>;
  });
}
export function NotionToc({ blocks }: { blocks: NoteBlock[] }) {
  const headings = flatBlocks(blocks).filter(block => /^heading_[123]$/.test(block.type));
  return headings.length ? <nav className="notion-toc" aria-label="筆記目錄"><h2>目錄</h2><ul>{headings.map(block => <li key={block.id} className={block.type}><a href={`#block-${block.id}`}>{block.text.map(t => t.text).join("")}</a></li>)}</ul></nav> : null;
}
function Block({ block, pageId, pageIds }: { block: NoteBlock; pageId: string; pageIds: string[] }) {
  const text = <NoteRichText parts={block.text} />, nested = <NotionContent blocks={block.children} pageId={pageId} pageIds={pageIds} />;
  const origin = `${originalNote(pageId)}#${block.id.replaceAll("-", "")}`;
  let body: ReactNode;
  switch (block.type) {
    case "paragraph": body = <p>{text}</p>; break;
    case "heading_1": body = <h2>{text}</h2>; break;
    case "heading_2": body = <h3>{text}</h3>; break;
    case "heading_3": body = <h4>{text}</h4>; break;
    case "bulleted_list_item": case "numbered_list_item": return <li id={`block-${block.id}`} className={colorClass(block.color)}>{text}{nested}</li>;
    case "to_do": body = <p><input type="checkbox" checked={block.checked} readOnly aria-label="Notion 待辦狀態" /> {text}</p>; break;
    case "toggle": return <details id={`block-${block.id}`} className={colorClass(block.color)}><summary>{text}</summary>{nested}</details>;
    case "quote": return <blockquote id={`block-${block.id}`} className={colorClass(block.color)}><p>{text}</p>{nested}</blockquote>;
    case "callout": return <aside id={`block-${block.id}`} className={`notion-callout ${colorClass(block.color)}`}>{text}{nested}</aside>;
    case "code": body = <pre aria-label={block.language || "程式碼"}><code>{block.text.map(part => part.text).join("")}</code></pre>; break;
    case "equation": body = <Equation expression={block.expression || ""} display />; break;
    case "divider": body = <hr />; break;
    case "table": {
      const rows = block.children.filter(row => row.type === "table_row");
      const rowNode = (row: NoteBlock, index: number) => <tr key={row.id} id={`block-${row.id}`}>{row.cells?.map((cell, col) => { const header = (index === 0 && block.headerRow) || (col === 0 && block.headerColumn); return header ? <th key={col} scope={index === 0 && block.headerRow ? "col" : "row"}><NoteRichText parts={cell} /></th> : <td key={col}><NoteRichText parts={cell} /></td>; })}</tr>;
      return <div id={`block-${block.id}`} className="notion-table" role="region" aria-label="筆記表格，可橫向捲動" tabIndex={0}><table>{block.headerRow && <thead>{rows.slice(0, 1).map((row) => rowNode(row, 0))}</thead>}<tbody>{rows.slice(block.headerRow ? 1 : 0).map((row, i) => rowNode(row, i + (block.headerRow ? 1 : 0)))}</tbody></table></div>;
    }
    case "child_page": body = pageIds.includes(block.id) ? <p><Link href={noteHref(block.id)}>{block.childTitle}</Link></p> : <p>{block.childTitle}（暫時無法讀取） <a href={origin}>在 Notion 查看</a></p>; break;
    case "image": case "file": case "pdf": case "video": case "audio": {
      const src = `/api/learning/notion/media/${pageId}/${block.id}/`;
      const caption = (block.caption || []).map(t => t.text).join("");
      // Stable authenticated endpoint refreshes temporary URLs on every open.
      // eslint-disable-next-line @next/next/no-img-element -- authenticated, expiring media must bypass the public image optimizer.
      body = <figure>{block.type === "image" ? <img src={src} alt={caption || "Notion 筆記圖片"} loading="lazy" /> : block.type === "pdf" ? <iframe src={src} title={caption || "PDF 附件"} className="learning-preview-frame" sandbox="allow-same-origin" /> : block.type === "audio" ? <audio controls src={src} /> : block.type === "video" ? <video controls src={src} /> : null}<figcaption><NoteRichText parts={block.caption || []} /> <a href={src} target="_blank" rel="noreferrer">{block.type === "image" ? "開啟圖片" : "開啟附件"}</a> · <a href={origin} target="_blank" rel="noreferrer">Notion 原文</a></figcaption></figure>; break;
    }
    case "bookmark": case "link_preview": case "embed": body = <p>{block.url && <a href={block.url}>{block.url}</a>} <a href={origin}>在 Notion 查看嵌入內容</a></p>; break;
    case "column_list": case "column": body = null; break;
    case "table_of_contents": body = <a href="#note-toc">返回筆記目錄</a>; break;
    default: body = <div className="notion-fallback">{text}<p>此內容類型（{block.type}）尚未完整支援，<a href={origin}>請在 Notion 閱讀原文</a>。</p></div>;
  }
  if (block.toggleable) return <details id={`block-${block.id}`} className={colorClass(block.color)}><summary>{body}</summary>{nested}</details>;
  return <div id={`block-${block.id}`} className={colorClass(block.color)}>{body}{nested}</div>;
}
export function NotionContent({ blocks, pageId, pageIds }: { blocks: NoteBlock[]; pageId: string; pageIds: string[] }) {
  const groups: { type: string; blocks: NoteBlock[] }[] = [];
  for (const block of blocks) {
    const list = ["bulleted_list_item", "numbered_list_item"].includes(block.type);
    const last = groups.at(-1);
    if (list && last?.type === block.type) last.blocks.push(block);
    else groups.push({ type: list ? block.type : "single", blocks: [block] });
  }
  return groups.map(group => {
    const content = group.blocks.map(block => <Block key={block.id} block={block} pageId={pageId} pageIds={pageIds} />);
    return group.type === "bulleted_list_item" ? <ul key={group.blocks[0].id}>{content}</ul> : group.type === "numbered_list_item" ? <ol key={group.blocks[0].id}>{content}</ol> : <div key={group.blocks[0].id}>{content}</div>;
  });
}
