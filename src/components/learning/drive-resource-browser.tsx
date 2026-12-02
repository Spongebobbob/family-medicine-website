"use client";

import Link from "next/link";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { filterDriveResources, type DriveCatalogState, type DriveFilters } from "@/lib/learning-drive-model";
import { DriveResourceCard } from "./drive-resource-card";

export function DriveResourceBrowser({ initial, folderId }: { initial: DriveCatalogState; folderId?: string }) {
  const [state, setState] = useState(initial);
  const [previousInitial, setPreviousInitial] = useState(initial);
  if (previousInitial !== initial) { setPreviousInitial(initial); setState(initial); }
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState("");
  const [sort, setSort] = useState<DriveFilters["sort"]>("updated");
  const [view, setView] = useState<"cards" | "list">("cards");
  const [globalSearch, setGlobalSearch] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState("");
  const deferredQuery = useDeferredValue(query);
  const searchRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  // Check only expired snapshots while visible, including the short SWR period.
  // The shared server cache controls API work; no client credentials are used.
  useEffect(() => {
    if (!state.catalog) return;
    const syncedAt = Date.parse(state.catalog.syncedAt);
    const timer = setInterval(() => { if (document.visibilityState === "visible" && Date.now() - syncedAt >= 600000) router.refresh(); }, 15000);
    return () => clearInterval(timer);
  }, [router, state.catalog]);
  async function synchronize() {
    if (syncing) return;
    setSyncing(true); setMessage("");
    try {
      const response = await fetch("/api/learning/sync/", { method: "POST", signal: AbortSignal.timeout(60000) });
      if (response.status === 401) { setState({ catalog: null, configured: true }); router.replace("/access/learning/"); return; }
      const result = await response.json() as DriveCatalogState & { error?: string };
      if (result.catalog) setState(result);
      if (!response.ok) setMessage(result.error || "學習資源尚未完成設定，請稍後再試。");
      else setMessage("同步完成。");
    } catch { setMessage("無法完成同步，已保留畫面中的資料，請稍後再試。"); }
    finally { setSyncing(false); }
  }
  const catalog = state.catalog;
  const current = catalog?.folders.find(folder => folder.id === (folderId || catalog.rootId));
  const folders = catalog?.folders.filter(folder => folder.parentId === current?.id).sort((a, b) => a.name.localeCompare(b.name, "zh-Hant")) || [];
  const formats = [...new Set(catalog?.files.map(file => file.fileType))].sort();
  const results = catalog ? filterDriveResources(catalog, { query: deferredQuery, fileType: format, sort, folderId: globalSearch ? undefined : current?.id }) : [];
  return <div className="learning-browser" aria-busy={syncing}>
    <div className="learning-sync-toolbar"><div><p>最後同步：{catalog ? <time dateTime={catalog.syncedAt}>{catalog.syncedAt.replace("T", " ").slice(0, 19)} UTC</time> : "尚未同步"}</p><p className="learning-sync-note">每 10 分鐘重新驗證；手動同步每分鐘最多一次。</p></div><button type="button" className="button secondary" onClick={synchronize} disabled={syncing}>{syncing ? "同步中…" : "同步資源"}</button></div>
    <p className="learning-sync-status" role="status" aria-live="polite">{message || state.error || (!state.configured ? "學習資源正在設定中，暫時無法載入。" : "")}</p>
    {catalog && !current && <p>這個分類已被移除或移動。<Link href="/learning/">返回全部資源</Link></p>}
    {catalog && current && <>
      {current && <nav className="learning-folder-trail" aria-label="資料夾階層"><Link href="/learning/">全部資源</Link>{current.pathIds.filter(id => id !== catalog.rootId).map(id => <span key={id}> ／ <Link href={`/learning/folder/${id}/`}>{catalog.folders.find(folder => folder.id === id)?.name}</Link></span>)}</nav>}
      {!!folders.length && <section className="learning-result-section" aria-labelledby="learning-folders-title"><h2 id="learning-folders-title">{folderId ? "子分類" : "資源分類"}</h2><ul className="learning-folders">{folders.map(folder => <li key={folder.id}><Link href={`/learning/folder/${folder.id}/`}><span>{folder.name}</span><span>{folder.count} 份</span></Link></li>)}</ul></section>}
      <section className="learning-filters" aria-labelledby="learning-filter-title"><h2 id="learning-filter-title">尋找學習資源</h2><label htmlFor="drive-learning-query">關鍵字<input id="drive-learning-query" type="search" ref={searchRef} value={query} onChange={event => setQuery(event.target.value)} placeholder="搜尋檔名、說明、分類…" /></label>
        {folderId && <label className="learning-global-search"><input type="checkbox" checked={globalSearch} onChange={event => setGlobalSearch(event.target.checked)} />搜尋全部學習資源</label>}
        <div className="learning-filter-grid"><label htmlFor="drive-learning-format">檔案格式<select id="drive-learning-format" value={format} onChange={event => setFormat(event.target.value)}><option value="">全部格式</option>{formats.map(format => <option key={format}>{format}</option>)}</select></label><label htmlFor="drive-learning-sort">排序<select id="drive-learning-sort" value={sort} onChange={event => setSort(event.target.value as DriveFilters["sort"])}><option value="updated">最近更新</option><option value="created">最近建立</option><option value="title">檔名</option></select></label></div>
      </section>
      <div className="learning-results-toolbar"><p role="status">共 {results.length} 份資源{!query && !format && sort === "updated" && "，依最近更新排列"}</p><div className="learning-view-controls" role="group" aria-label="檢視模式"><button type="button" aria-pressed={view === "cards"} onClick={() => setView("cards")}>卡片</button><button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>清單</button></div></div>
      <section className="learning-result-section" aria-labelledby="learning-files-title"><h2 id="learning-files-title">{query || format ? "搜尋結果" : sort === "updated" ? "最近更新資源" : "學習資源"}</h2>{results.length ? <div className={view === "list" ? "learning-grid learning-list" : "learning-grid"}>{results.map(file => <DriveResourceCard key={file.id} file={file} catalog={catalog} />)}</div> : <div className="learning-empty"><p>{query || format ? "沒有符合條件的資源。" : "這個資料夾目前沒有學習檔案。"}</p>{(query || format) && <button type="button" className="learning-reset" onClick={() => { setQuery(""); setFormat(""); searchRef.current?.focus(); }}>清除搜尋條件</button>}</div>}</section>
    </>}
  </div>;
}
