/**
 * A list read once and kept in this copy of the site for a while, so a reader paging through it costs one database
 * read per window rather than one per page.
 *
 * WHY. Until Nov 29 2026 the five lists that answered whole (the entity indexes, a review stage, a change day, the
 * decided feed, a case search) were each one request, cached at the edge by its URL. A page at a time has a URL per
 * page, sort and filter, so the edge can no longer hold the read: this does, per server copy, keyed by what was read.
 * The list's own read is unchanged, so no new statement reaches the database.
 *
 * A failed read is never kept: the next request tries again rather than replaying one bad minute for the window.
 * The oldest entry goes first once the cache holds `max`; a hit moves an entry to the back.
 */
export class ListCache<V> {
  private readonly entries = new Map<string, { at: number; value: Promise<V> }>();

  constructor(
    private readonly ttlMs: number,
    private readonly max: number,
  ) {}

  get(key: string, load: () => Promise<V>, now: number = Date.now()): Promise<V> {
    const hit = this.entries.get(key);
    if (hit && now - hit.at < this.ttlMs) {
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit.value;
    }
    if (hit) this.entries.delete(key);
    while (this.entries.size >= this.max) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
    const value = load();
    const entry = { at: now, value };
    this.entries.set(key, entry);
    value.catch(() => {
      if (this.entries.get(key) === entry) this.entries.delete(key);
    });
    return value;
  }

  /** Forget one entry: a read that came back incomplete mustn't be kept for the window. */
  delete(key: string): void {
    this.entries.delete(key);
  }

  /** How many entries are held, for tests. */
  get size(): number {
    return this.entries.size;
  }

  clear(): void {
    this.entries.clear();
  }
}
