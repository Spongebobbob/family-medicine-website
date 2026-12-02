"use client";

import { useDeferredValue, useRef, useState } from "react";
import { categoryResourceCounts, emptyLearningFilters, filterLearningResources, type LearningCategory, type LearningFilters, type LearningResource } from "@/lib/learning";
import { ResourceCard } from "./resource-card";

export function ResourceBrowser({ resources, categories }: { resources: LearningResource[]; categories: LearningCategory[] }) {
  const [filters, setFilters] = useState<LearningFilters>(emptyLearningFilters);
  const searchInput = useRef<HTMLInputElement>(null);
  const deferredQuery = useDeferredValue(filters.query);
  const results = filterLearningResources(resources, categories, { ...filters, query: deferredQuery });
  const tags = [...new Set(resources.flatMap(resource => resource.tags))].sort((a, b) => a.localeCompare(b, "zh-Hant"));
  const formats = [...new Set(resources.map(resource => resource.fileType))].sort();
  const counts = categoryResourceCounts(resources);
  const active = Boolean(filters.query.trim() || filters.category || filters.tag || filters.fileType);
  const featured = active ? [] : results.filter(resource => resource.featured);
  const rest = featured.length ? results.filter(resource => !resource.featured) : results;
  function change<K extends keyof LearningFilters>(key: K, value: LearningFilters[K]) { setFilters(current => ({ ...current, [key]: value })); }
  function reset() { setFilters(emptyLearningFilters); searchInput.current?.focus(); }
  return <div className="learning-browser">
    <section className="learning-filters" aria-labelledby="learning-filters-title">
      <h2 id="learning-filters-title">尋找學習資源</h2>
      <label className="learning-search" htmlFor="learning-query">關鍵字搜尋
        <input ref={searchInput} id="learning-query" type="search" value={filters.query} onChange={event => change("query", event.target.value)} placeholder="搜尋標題、分類、標籤、作者…" autoComplete="off" aria-controls="learning-results" />
      </label>
      <div className="learning-filter-grid">
        <label htmlFor="learning-category">資源分類
          <select id="learning-category" value={filters.category} onChange={event => change("category", event.target.value)} aria-controls="learning-results">
            <option value="">全部分類（{resources.length}）</option>
            {categories.map(category => <option key={category.id} value={category.id}>{category.name}（{counts[category.id] ?? 0}）</option>)}
          </select>
        </label>
        <label htmlFor="learning-tag">標籤
          <select id="learning-tag" value={filters.tag} onChange={event => change("tag", event.target.value)} aria-controls="learning-results"><option value="">全部標籤</option>{tags.map(tag => <option key={tag} value={tag}>{tag}</option>)}</select>
        </label>
        <label htmlFor="learning-format">檔案格式
          <select id="learning-format" value={filters.fileType} onChange={event => change("fileType", event.target.value)} aria-controls="learning-results"><option value="">全部格式</option>{formats.map(format => <option key={format} value={format}>{format}</option>)}</select>
        </label>
      </div>
      {active && <button type="button" className="learning-reset" onClick={reset}>清除所有篩選</button>}
    </section>
    <div className="learning-results-toolbar">
      <p role="status" aria-live="polite" aria-atomic="true">找到 {results.length} 筆資源{resources.some(resource => resource.example) && "（包含示範資料）"}</p>
      <label htmlFor="learning-sort">排序方式 <select id="learning-sort" value={filters.sort} onChange={event => change("sort", event.target.value as LearningFilters["sort"])}><option value="updated">最新更新</option><option value="published">最新上架</option><option value="title">標題排序</option></select></label>
    </div>
    <div id="learning-results" aria-busy={filters.query !== deferredQuery}>
      {featured.length > 0 && <section className="learning-result-section" aria-labelledby="learning-featured-title"><h2 id="learning-featured-title">精選學習資源</h2><div className="learning-grid">{featured.map(resource => <ResourceCard key={resource.id} resource={resource} categories={categories} />)}</div></section>}
      {rest.length > 0 && <section className="learning-result-section" aria-labelledby="learning-list-title"><h2 id="learning-list-title">{active ? "搜尋結果" : featured.length ? "更多學習資源" : "全部學習資源"}</h2><div className="learning-grid">{rest.map(resource => <ResourceCard key={resource.id} resource={resource} categories={categories} />)}</div></section>}
      {results.length === 0 && <section className="learning-empty" aria-labelledby="learning-empty-title"><h2 id="learning-empty-title">沒有符合條件的資源</h2><p>試試其他關鍵字，或清除分類、標籤及檔案格式限制。</p><button type="button" className="button secondary" onClick={reset}>查看全部資源</button></section>}
    </div>
    <noscript><p>搜尋與篩選需要 JavaScript。你仍可直接瀏覽已列出的資源並點選標題。</p></noscript>
  </div>;
}
