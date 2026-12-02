import type { DriveCatalog } from "./learning-drive-model";

export const syncSeconds = 600;
export class SyncCooldown extends Error { constructor(public retryAfter: number) { super("Sync cooldown"); } }
export type CatalogStore<T = DriveCatalog> = { read: () => Promise<T>; write: (catalog: T) => Promise<void> };
export class LearningSync<T extends { syncedAt: string } = DriveCatalog> {
  private pending: Promise<{ catalog: T; error?: string }> | null = null;
  private retryAt = 0;
  constructor(private store: CatalogStore<T>, private fetchCatalog: () => Promise<T>, private now = () => Date.now()) {}
  async refresh(): Promise<{ catalog: T; error?: string }> {
    const previous = await this.store.read();
    const age = (this.now() - Date.parse(previous.syncedAt)) / 1000;
    if (age < 60) throw new SyncCooldown(Math.max(1, Math.ceil(60 - age)));
    if (this.pending) return this.pending;
    if (this.now() < this.retryAt) {
      throw new SyncCooldown(Math.ceil((this.retryAt - this.now()) / 1000));
    }
    this.retryAt = this.now() + 60000;
    this.pending = (async () => {
      try {
        const catalog = await this.fetchCatalog();
        // Only publish a complete successful traversal. Failures never replace
        // the last good persistent snapshot with an empty or partial catalogue.
        await this.store.write(catalog);
        this.retryAt = 0;
        return { catalog };
      } catch { return { catalog: previous, error: "同步失敗，已保留上次成功同步的資料，請稍後再試。" }; }
    })();
    try { return await this.pending; } finally { this.pending = null; }
  }
}

/** Bounded per-instance limiter, supplemented by the shared snapshot cooldown. */
export class SyncRateLimiter {
  private entries = new Map<string, number>();
  constructor(private now = () => Date.now()) {}
  allow(key: string) {
    const now = this.now();
    for (const [ip, until] of this.entries) if (until <= now) this.entries.delete(ip);
    if (this.entries.has(key) || this.entries.size >= 1000) return false;
    this.entries.set(key, now + 60000);
    return true;
  }
}
