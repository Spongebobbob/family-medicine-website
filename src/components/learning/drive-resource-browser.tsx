"use client";

import Link from "next/link";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { type DriveCatalogState } from "@/lib/learning-drive-model";
import { DriveResourceCard } from "./drive-resource-card";
import { learningResults, type ResourceSource } from "@/lib/learning-resources";
import { noteHref, type NotionState } from "@/lib/learning-notion-model";

const emptyNotion: NotionState = { catalog: null, configured: false };

export function DriveResourceBrowser({ initial, folderId, notionInitial = emptyNotion }: { initial: DriveCatalogState; folderId?: string; notionInitial?: NotionState }) {
  const [state, setState] = useState(initial);
  const [previousInitial, setPreviousInitial] = useState(initial);
  if (previousInitial !== initial) { setPreviousInitial(initial); setState(initial); }
  const [notion, setNotion] = useState(notionInitial);
  const [previousNotion, setPreviousNotion] = useState(notionInitial);
  if (previousNotion !== notionInitial) { setPreviousNotion(notionInitial); setNotion(notionInitial); }
  const [source, setSource] = useState<ResourceSource>("all");
  const [sort, setSort] = useState<"updated" | "created" | "title">("updated");
  const [category, setCategory] = useState("");
  const [fileType, setFileType] = useState("");
  const [query, setQuery] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState("");
  const deferredQuery = useDeferredValue(query);
  const searchRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  // Check only expired snapshots while visible, including the short SWR period.
  // The shared server cache controls API work; no client credentials are used.
  useEffect(() => {
    if (!state.catalog && !notion.catalog) return;
    const syncedAt = Math.min(...[state.catalog?.syncedAt, notion.catalog?.syncedAt].filter((v): v is string => !!v).map(Date.parse));
    const timer = setInterval(() => { if (document.visibilityState === "visible" && Date.now() - syncedAt >= 600000) router.refresh(); }, 15000);
    return () => clearInterval(timer);
  }, [router, state.catalog, notion.catalog]);
  async function synchronize() {
    if (syncing) return;
    setSyncing(true); setMessage("");
    try {
      const response = await fetch("/api/learning/sync/", { method: "POST", signal: AbortSignal.timeout(280000) });
      if (response.status === 401) { setState({ catalog: null, configured: true }); router.replace("/access/learning/"); return; }
      const result = await response.json() as DriveCatalogState & { notion?: NotionState; error?: string };
      if (result.catalog) setState(result);
      if (result.notion) setNotion(previous => result.notion?.catalog ? result.notion : { ...previous, error: result.notion?.error, configured: result.notion?.configured ?? previous.configured });
      if (!response.ok) setMessage(result.error || "學習資源尚未完成設定，請稍後再試。");
      else setMessage(result.error || result.notion?.error || "同步完成。");
    } catch { setMessage("無法完成同步，已保留畫面中的資料，請稍後再試。"); }
    finally { setSyncing(false); }
  }
  const catalog = state.catalog;
  const current = catalog?.folders.find(folder => folder.id === (folderId || catalog.rootId));
  const folders = catalog?.folders.filter(folder => folder.parentId === current?.id).sort((a, b) => a.name.localeCompare(b.name, "zh-Hant")) || [];
  const results = learningResults(catalog, notion.catalog, { query: deferredQuery, fileType, sort, folderId: folderId ? current?.id : undefined, source, category });
  return <div className="learning-browser" aria-busy={syncing}>
    <p className="learning-last-sync">Google Drive 最後同步：{catalog ? <time dateTime={catalog.syncedAt}>{catalog.syncedAt.replace("T", " ").slice(0, 19)} UTC</time> : "尚未同步"}</p>
    <p className="learning-last-sync">Notion 最後同步：{notion.catalog ? <time dateTime={notion.catalog.syncedAt}>{notion.catalog.syncedAt.replace("T", " ").slice(0, 19)} UTC</time> : notion.configured ? "尚未同步" : "尚未設定"}{notion.error && <> · {notion.error}</>}</p>
    {(catalog || notion.catalog) && <div className="learning-filter-grid learning-source-filters"><label>來源<select value={source} onChange={e => setSource(e.target.value as ResourceSource)}><option value="all">全部</option><option value="drive">Google Drive</option><option value="notion">Notion</option></select></label><label>排序<select value={sort} onChange={e => setSort(e.target.value as typeof sort)}><option value="updated">最近更新</option><option value="created">建立時間</option><option value="title">檔名／標題</option></select></label><label>分類<select value={category} onChange={e => setCategory(e.target.value)}><option value="">全部分類</option>{catalog?.folders.map(folder => <option key={folder.id} value={`drive:${folder.id}`}>{folder.pathIds.map(id => catalog.folders.find(f => f.id === id)?.name).join(" / ")}</option>)}{notion.catalog?.notes.map(note => <option key={note.id} value={`notion:${note.id}`}>{note.pathIds.map(id => notion.catalog?.notes.find(n => n.id === id)?.title).join(" / ")}</option>)}</select></label><label>格式<select value={fileType} onChange={e => setFileType(e.target.value)}><option value="">全部格式</option>{[...new Set([...(catalog?.files.map(f => f.fileType) || []), ...(notion.catalog ? ["Notion"] : [])])].sort().map(format => <option key={format}>{format}</option>)}</select></label></div>}
    {catalog && !current && <p>這個分類已被移除或移動。<Link href="/learning/">返回全部資源</Link></p>}
    {((catalog && current) || notion.catalog) && <>
      {source !== "notion" && !!folders.length && <section className="learning-result-section" aria-labelledby="learning-folders-title"><h2 id="learning-folders-title">{folderId ? "子分類" : "資源分類"}</h2><ul className="learning-folders">{folders.map(folder => <li key={folder.id}><Link href={`/learning/folder/${folder.id}/`}><span>{folder.name}</span><span>{folder.count} 份</span></Link></li>)}</ul></section>}
      {!folderId && source !== "drive" && !!notion.catalog?.roots.length && <section className="learning-result-section"><h2>Notion 筆記分類</h2><ul className="learning-folders">{notion.catalog.roots.map(id => { const root = notion.catalog!.notes.find(note => note.id === id); return root ? <li key={id}><Link href={noteHref(id)}>{root.title}<span>{notion.catalog!.notes.filter(n => n.pathIds.includes(id)).length} 篇</span></Link></li> : null; })}</ul></section>}
      {query && <p className="sr-only" role="status">找到 {results.length} 份符合關鍵字的資源。</p>}
      <section className="learning-result-section" aria-labelledby="learning-files-title"><h2 id="learning-files-title">{query ? "搜尋結果" : "最近更新資源"}</h2>{results.length ? <div className="learning-grid">{results.map(file => <DriveResourceCard key={`${file.source}:${file.id}`} file={file} />)}</div> : <div className="learning-empty"><p>{query ? "沒有符合條件的資源。" : "這個資料夾目前沒有學習檔案。"}</p>{query && <button type="button" className="learning-reset" onClick={() => { setQuery(""); searchRef.current?.focus(); }}>清除搜尋條件</button>}</div>}</section>
      <section className="learning-filters" aria-labelledby="learning-filter-title"><h2 id="learning-filter-title">關鍵字搜尋</h2><label className="sr-only" htmlFor="drive-learning-query">關鍵字</label><input id="drive-learning-query" type="search" ref={searchRef} value={query} onChange={event => setQuery(event.target.value)} placeholder="搜尋檔名、筆記內文、分類…" /></section>
    </>}
    <div className="learning-sync-toolbar"><button type="button" className="button secondary" onClick={synchronize} disabled={syncing}>{syncing ? "同步中…" : "同步資源"}</button></div>
    <p className="learning-sync-status" role="status" aria-live="polite">{message || state.error || (!state.configured ? "學習資源正在設定中，暫時無法載入。" : "")}</p>
  </div>;
}
