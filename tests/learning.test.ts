import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { learningCategories, getLearningResources } from "../src/lib/learning-catalog";
import { parseLearningResources, filterLearningResources, categoryResourceCounts, emptyLearningFilters, type LearningResourceInput } from "../src/lib/learning";
import { ResourceBrowser } from "../src/components/learning/resource-browser";
import { ResourcePreview } from "../src/components/learning/resource-preview";

const fixture: LearningResourceInput = { id: "test-resource", title: "測試學習資源", description: "僅供單元測試", category: "family-medicine", tags: ["測試"], fileType: "pdf", publishedAt: "2026-12-01", updatedAt: "2026-12-02", featured: true, driveFileId: "unit-test-drive-identifier" };
const parse = (rows: LearningResourceInput[]) => parseLearningResources(rows, learningCategories);

test("learning catalogue supports the initial categories and separates examples from actual file links", () => {
  for (const name of ["家庭醫學", "超音波與臨床技能", "內科醫學", "急診醫學", "老年醫學", "精神醫學", "復健與肌肉骨骼", "旅遊醫學", "實證醫學與研究", "家醫專科考試"]) assert.ok(learningCategories.some(c => c.name === name));
  const resources = getLearningResources();
  for (const resource of resources.filter(resource => resource.example)) {
    assert.equal(resource.example, true);
    assert.equal(resource.previewUrl, null); assert.equal(resource.downloadUrl, null);
    assert.equal(resource.embedUrl, null); assert.equal(resource.driveFileId, undefined);
  }
});

test("Drive links resolve without API access; explicit resource keys and disabled downloads survive", () => {
  const [resource] = parse([fixture]);
  assert.equal(resource.fileType, "PDF");
  assert.equal(resource.embedUrl, "https://drive.google.com/file/d/unit-test-drive-identifier/preview");
  assert.equal(resource.openUrl, "https://drive.google.com/file/d/unit-test-drive-identifier/view");
  assert.equal(resource.downloadUrl, "https://drive.google.com/uc?export=download&id=unit-test-drive-identifier");
  const [keyed] = parse([{ ...fixture, previewUrl: `${resource.embedUrl}?resourcekey=test-resource-key`, downloadUrl: null }]);
  assert.equal(keyed.openUrl, `${resource.openUrl}?resourcekey=test-resource-key`); assert.equal(keyed.downloadUrl, null);
  const [external] = parse([{ ...fixture, driveFileId: undefined, previewUrl: "https://example.org/unit-test.pdf", downloadUrl: "https://example.org/download/unit-test.pdf" }]);
  assert.equal(external.embedUrl, null); assert.equal(external.openUrl, "https://example.org/unit-test.pdf");
  assert.equal(parse([{ ...fixture, driveFileId: undefined, previewUrl: "/learning-files/unit-test.pdf" }])[0].openUrl, "/learning-files/unit-test.pdf");
});

test("learning validation rejects unknown categories, duplicate IDs, invalid dates and unsafe or fake file links", () => {
  assert.throws(() => parse([fixture, fixture]), /id/);
  for (const patch of [{ category: "unknown" }, { publishedAt: "2026-02-30" }, { updatedAt: "2026-11-30" }, { driveFileId: "../bad" }, { tags: ["重複", "重複"] }, { example: true }]) assert.throws(() => parse([{ ...fixture, ...patch }]));
  for (const url of ["javascript:alert(1)", "http://example.org/file.pdf", "//example.org/file.pdf", "https://user:secret@example.org/file.pdf", "data:text/html,test", "/../secret"]) {
    for (const field of ["previewUrl", "downloadUrl", "thumbnail"]) assert.throws(() => parse([{ ...fixture, [field]: url }]));
  }
  assert.throws(() => parse([{ ...fixture, driveFileId: undefined, previewUrl: null }]), /必填/);
  assert.throws(() => parseLearningResources([fixture], [learningCategories[0], learningCategories[0]]), /分類/);
});

test("search, category, tag and format filters compose and sort by the latest actual update without mutating input", () => {
  const resources = parse([
    { ...fixture, id: "test-older", title: "Alpha 超音波", tags: ["共通"], updatedAt: "2026-12-01", author: "測試作者" },
    { ...fixture, id: "test-newer", title: "Beta 超音波", category: "ultrasound-skills", tags: ["共通"], fileType: "PPTX" },
    { ...fixture, id: "test-third", title: "Gamma 筆記", tags: ["筆記"], fileType: "DOCX", updatedAt: "2026-12-01" },
  ]);
  const run = (filters: Partial<typeof emptyLearningFilters>) => filterLearningResources(resources, learningCategories, { ...emptyLearningFilters, ...filters });
  assert.equal(run({})[0].id, "test-newer");
  assert.equal(run({ query: "  ＡＬＰＨＡ 測試作者 " })[0].id, "test-older");
  assert.deepEqual(run({ query: "超音波", category: "ultrasound-skills", tag: "共通", fileType: "PPTX" }).map(r => r.id), ["test-newer"]);
  assert.equal(run({ query: "不存在" }).length, 0);
  assert.equal(run({ tag: "筆記", fileType: "PDF" }).length, 0);
  assert.equal(run({ category: "geriatrics" }).length, 0);
  assert.deepEqual(run({ sort: "title" }).map(r => r.id), ["test-older", "test-newer", "test-third"]);
  assert.deepEqual(categoryResourceCounts(resources), { "family-medicine": 2, "ultrasound-skills": 1 });
  assert.deepEqual(resources.map(r => r.id), ["test-older", "test-newer", "test-third"]);
});

test("resource browsing renders accessible filters, counts, unique featured cards and truthful disabled example actions", () => {
  // Keep UI fixtures separate so adding/removing real catalogue entries never requires test edits.
  const demos = parse(["example-family-medicine-notes", "example-ultrasound-slides", "example-evidence-reading"].map((id, i) => ({ ...fixture, id, title: `示範 ${i}`, example: true, driveFileId: undefined, previewUrl: null, downloadUrl: null, featured: i !== 1, category: ["family-medicine", "ultrasound-skills", "evidence-research"][i] })));
  const html = renderToStaticMarkup(createElement(ResourceBrowser, { resources: demos, categories: learningCategories }));
  assert.equal([...html.matchAll(/<article class="learning-card"/g)].length, 3);
  assert.match(html, /精選學習資源/); assert.match(html, /更多學習資源/);
  assert.match(html, /role="status" aria-live="polite"/);
  assert.match(html, /急診醫學（0）/); assert.match(html, /全部分類（3）/);
  assert.match(html, /最新更新/); assert.match(html, /標籤/); assert.match(html, /檔案格式/);
  assert.equal([...html.matchAll(/<button[^>]*disabled/g)].length, 6);
  assert.doesNotMatch(html, /drive\.google\.com|<iframe/);
  assert.equal([...html.matchAll(/href="\/learning\/example-family-medicine-notes\/?"/g)].length, 1);
});

test("previews retain an external fallback without claiming cross-origin embedding errors are always detectable", () => {
  const [resource] = parse([fixture]);
  const html = renderToStaticMarkup(createElement(ResourcePreview, { title: resource.title, embedUrl: resource.embedUrl, openUrl: resource.openUrl }));
  assert.match(html, /載入 Google Drive 預覽/); assert.match(html, /外部開啟/);
  assert.ok(html.includes(resource.openUrl!)); assert.doesNotMatch(html, /<iframe/);
  const example = renderToStaticMarkup(createElement(ResourcePreview, { title: "示範", embedUrl: null, openUrl: null, example: true }));
  assert.match(example, /尚未提供檔案/); assert.doesNotMatch(example, /<iframe|href=/);
  const external = renderToStaticMarkup(createElement(ResourcePreview, { title: "測試", embedUrl: null, openUrl: "https://example.org/unit-test.pdf" }));
  assert.match(external, /外部檢視器/); assert.doesNotMatch(external, /<iframe/);
});
