// Test-process-only network substitute. Never imported by the application.
// The real production transport has fixed Google endpoints and no mock switch.
import fs from "node:fs";
const fixturePath = process.env.FMDOC_TEST_DRIVE_FIXTURE;
if (!fixturePath) throw new Error("Test fixture path required");
const realNow = Date.now;
const realTimeOrigin = performance.timeOrigin;
const fixture = () => JSON.parse(fs.readFileSync(fixturePath, "utf8"));
Date.now = () => realNow() + (fixture().offset || 0);
// Next measures cache age with performance while filesystem writes use Date.now.
Object.defineProperty(performance, "timeOrigin", { configurable: true, get: () => realTimeOrigin + (fixture().offset || 0) });
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input.toString() : input.url);
  if (url.hostname === "api.notion.com") {
    const state = fixture();
    if ((options?.method || "GET") !== "GET") throw new Error("Notion must remain read-only");
    if (state.notionFail) return Response.json({}, { status: 403 });
    const parts = url.pathname.split("/");
    const id = parts[3];
    if (parts[2] === "pages") return state.pages?.[id] ? Response.json(state.pages[id]) : Response.json({}, { status: 404 });
    if (parts[4] === "children") return Response.json(url.searchParams.has("start_cursor") ? { results: state.children?.[id] || [] } : { results: [], has_more: true, next_cursor: "fixture-page-2" });
    return state.blocks?.[id] ? Response.json(state.blocks[id]) : Response.json({}, { status: 404 });
  }
  if (["oauth2.googleapis.com", "www.googleapis.com"].includes(url.hostname)) {
    const state = fixture();
    if (url.pathname.includes("token")) return Response.json({ access_token: "fixture-access-token-not-a-real-secret", token_type: "Bearer", expires_in: 3600 });
    if (!url.pathname.startsWith("/drive/v3/")) throw new Error("Unexpected Google test endpoint");
    if ((options?.method || (input instanceof Request ? input.method : "GET")).toUpperCase() !== "GET") throw new Error("Drive must remain read-only");
    if (state.fail) return Response.json({ error: "simulated provider failure" }, { status: 503 });
    const id = url.pathname.match(/\/files\/([^/]+)$/)?.[1];
    if (id) {
      const item = state.items.find(item => item.id === id);
      if (!item) return Response.json({}, { status: 404 });
      // Match real link-shared Drive metadata: files.get can hide parents.
      const visible = { ...item }; delete visible.parents;
      return Response.json(visible);
    }
    const parent = url.searchParams.get("q")?.match(/^'([^']+)' in parents and trashed = false$/)?.[1];
    if (!parent) throw new Error("Unscoped Drive query");
    // Force pagination even for small test data, including an empty first page.
    return Response.json(url.searchParams.has("pageToken") ? { files: state.items.filter(item => item.parents?.includes(parent) && !item.trashed) } : { files: [], nextPageToken: "fixture-next-page" });
  }
  return realFetch(input, options);
};
