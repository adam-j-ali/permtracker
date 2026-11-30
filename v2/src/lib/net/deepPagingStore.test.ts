/**
 * The list budgets counted in one file every copy of the site shares (src/lib/net/listPagingStore.ts), so a script
 * gets one allowance however nginx spreads its pages, and a deploy or a restart forgets nothing. With the setting
 * unset (local runs, tests, CI) the count stays in memory, as deepPaging.test.ts holds.
 *
 * Runs in the unit-isolated project: it sets the environment and loads fresh copies of the module.
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Paging = typeof import("./deepPaging");

const HOUR = 3_600_000;
// The very start of an hour and a UTC day, as in deepPaging.test.ts.
const T0 = Date.UTC(2026, 10, 30, 0, 0, 0);
const IP = "203.0.113.9";

let dir: string;
let file: string;
const loaded: Paging[] = [];

/** A fresh copy of the module, as each web copy on the server loads its own. */
async function siteCopy(): Promise<Paging> {
  vi.resetModules();
  const m = await import("./deepPaging");
  loaded.push(m);
  return m;
}

function req(ip: string | null, headers: Record<string, string> = {}): Request {
  return new Request("https://permtracker.app/api/perm-cases?action=live", {
    headers: { ...(ip ? { "x-real-ip": ip } : {}), ...headers },
  });
}

function rowsInFile(): number {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return Number((db.prepare("SELECT count(*) AS n FROM list_paging").get() as { n: number }).n);
  } finally {
    db.close();
  }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "list-paging-"));
  file = join(dir, "list-paging.sqlite");
  process.env.LIST_PAGING_DB_PATH = file;
});

afterEach(() => {
  for (const m of loaded.splice(0)) m.resetListPagingForTests();
  delete process.env.LIST_PAGING_DB_PATH;
  vi.restoreAllMocks();
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

describe("one count for every copy of the site", () => {
  it("two copies pointed at one file share an address's deep pages", async () => {
    const a = await siteCopy();
    const b = await siteCopy();
    expect(a).not.toBe(b);
    const { hour } = a.DEEP_PAGES.live;
    for (let i = 0; i < hour; i++) {
      const copy = i % 2 ? a : b;
      expect(copy.takeListPage("live", req(IP), a.DEEP_FROM_ROW + i * 100, 100, T0 + i).ok).toBe(true);
    }
    expect(a.takeListPage("live", req(IP), a.DEEP_FROM_ROW, 100, T0 + hour).ok).toBe(false);
    expect(b.takeListPage("live", req(IP), a.DEEP_FROM_ROW, 100, T0 + hour).ok).toBe(false);
  });

  it("and its rows, without charging a refused page", async () => {
    const a = await siteCopy();
    const b = await siteCopy();
    const { hour } = a.LIST_ROWS.live;
    const pages = Math.floor(hour / 100);
    for (let i = 0; i < pages; i++) expect((i % 2 ? a : b).takeListPage("live", req(IP), 0, 100, T0).ok).toBe(true);
    const refused = b.takeListPage("live", req(IP), 0, 100, T0);
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.retryAfter).toBeGreaterThan(0);
      expect(refused.retryAfter).toBeLessThanOrEqual(3600);
    }
    // What's left of the hour still goes through on the other copy: the refused page wasn't charged.
    const left = hour - pages * 100;
    if (left > 0) expect(a.takeListPage("live", req(IP), 0, left, T0).ok).toBe(true);
  });

  it("without the file, each copy counts on its own: the gap the file closes", async () => {
    delete process.env.LIST_PAGING_DB_PATH;
    const a = await siteCopy();
    const b = await siteCopy();
    const { hour } = a.DEEP_PAGES.live;
    for (let i = 0; i < hour; i++) a.takeListPage("live", req(IP), a.DEEP_FROM_ROW, 10, T0);
    expect(a.takeListPage("live", req(IP), a.DEEP_FROM_ROW, 10, T0).ok).toBe(false);
    expect(b.takeListPage("live", req(IP), a.DEEP_FROM_ROW, 10, T0).ok).toBe(true);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("keeps each address and each list apart", async () => {
    const a = await siteCopy();
    const b = await siteCopy();
    const { hour } = a.DEEP_PAGES.live;
    for (let i = 0; i < hour; i++) a.takeListPage("live", req(IP), a.DEEP_FROM_ROW, 10, T0);
    expect(b.takeListPage("live", req(IP), a.DEEP_FROM_ROW, 10, T0).ok).toBe(false);
    expect(b.takeListPage("live", req("198.51.100.4"), a.DEEP_FROM_ROW, 10, T0).ok).toBe(true);
    expect(b.takeListPage("flag", req(IP), a.DEEP_FROM_ROW, 10, T0).ok).toBe(true);
  });

  it("opens again in the next hour, until the day's deep pages are spent, then says to wait for the day", async () => {
    const a = await siteCopy();
    const b = await siteCopy();
    const { hour, day } = a.DEEP_PAGES.live;
    let taken = 0;
    let t = T0;
    while (taken < day) {
      for (let i = 0; i < hour && taken < day; i++, taken++) {
        expect((taken % 2 ? a : b).takeListPage("live", req(IP), a.DEEP_FROM_ROW, 10, t).ok).toBe(true);
      }
      t += HOUR;
    }
    const refused = a.takeListPage("live", req(IP), a.DEEP_FROM_ROW, 10, t);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.retryAfter).toBeGreaterThan(3600);
    // The next UTC day starts afresh.
    expect(b.takeListPage("live", req(IP), a.DEEP_FROM_ROW, 10, T0 + 24 * HOUR).ok).toBe(true);
  });

  it("never counts a request with no address or a verified crawler, and never opens the file for them", async () => {
    const a = await siteCopy();
    for (let i = 0; i < 500; i++) {
      expect(a.takeListPage("live", req(null), a.DEEP_FROM_ROW, 100, T0).ok).toBe(true);
      expect(a.takeListPage("live", req("66.249.66.1", { "x-pt-verified-bot": "true" }), a.DEEP_FROM_ROW, 100, T0).ok).toBe(true);
    }
    expect(existsSync(file)).toBe(false);
  });

  it("writes ahead (WAL), so the two copies never wait on each other to read", async () => {
    const a = await siteCopy();
    a.takeListPage("live", req(IP), 0, 10, T0);
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      expect((db.prepare("PRAGMA journal_mode").get() as { journal_mode: string }).journal_mode).toBe("wal");
    } finally {
      db.close();
    }
  });
});

describe("a count that survives a deploy or a restart", () => {
  it("a new copy reads the count the old one left", async () => {
    const old = await siteCopy();
    const { hour } = old.DEEP_PAGES.live;
    for (let i = 0; i < hour; i++) expect(old.takeListPage("live", req(IP), old.DEEP_FROM_ROW, 10, T0).ok).toBe(true);
    old.closeListPagingStoreForTests();

    const next = await siteCopy();
    expect(next.takeListPage("live", req(IP), next.DEEP_FROM_ROW, 10, T0 + 1000).ok).toBe(false);
    expect(next.takeListPage("live", req(IP), next.DEEP_FROM_ROW, 10, T0 + HOUR).ok).toBe(true);
  });
});

describe("the file stays small", () => {
  it("holds a bounded number of addresses and forgets yesterday's", { timeout: 30_000 }, async () => {
    const a = await siteCopy();
    for (let i = 0; i < 30_000; i++) {
      a.takeListPage("flag", req(`10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`), a.DEEP_FROM_ROW, 10, T0);
    }
    // The cap is checked every TRIM_EVERY pages a copy charges, so the file passes it by that much at most.
    expect(a.trackedForTests()).toBeLessThanOrEqual(a.MAX_TRACKED + a.TRIM_EVERY);
    expect(rowsInFile()).toBeLessThanOrEqual(a.MAX_TRACKED + a.TRIM_EVERY);
    // The oldest go first: the first address charged starts afresh, the last keeps the page it was charged.
    const b = await siteCopy();
    const served = (ip: string): number => {
      let n = 0;
      while (n <= b.DEEP_PAGES.flag.hour && b.takeListPage("flag", req(ip), b.DEEP_FROM_ROW, 10, T0).ok) n++;
      return n;
    };
    expect(served("10.0.0.0")).toBe(b.DEEP_PAGES.flag.hour);
    expect(served("10.0.117.47")).toBe(b.DEEP_PAGES.flag.hour - 1);

    // A day later the next page sweeps out every address whose day is over.
    a.takeListPage("flag", req(IP), a.DEEP_FROM_ROW, 10, T0 + 25 * HOUR);
    expect(rowsInFile()).toBe(1);
  });
});

describe("a count that fails never takes a page down", () => {
  it("a file that can't be opened: every page is served, the failure logged once, each copy counting on its own", async () => {
    process.env.LIST_PAGING_DB_PATH = join(dir, "no-such-folder", "list-paging.sqlite");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const a = await siteCopy();
    const { hour } = a.DEEP_PAGES.live;
    for (let i = 0; i < hour; i++) expect(a.takeListPage("live", req(IP), a.DEEP_FROM_ROW, 10, T0).ok).toBe(true);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(String(logged.mock.calls[0]?.[0])).toMatch(/list-paging/);
    // Today's count in memory still guards the list.
    expect(a.takeListPage("live", req(IP), a.DEEP_FROM_ROW, 10, T0).ok).toBe(false);
    expect(logged).toHaveBeenCalledTimes(1);
    // Each minute it tries the file again, and a try that fails again says nothing new.
    vi.useFakeTimers({ toFake: ["Date"] });
    for (let i = 1; i <= 3; i++) {
      vi.setSystemTime(Date.now() + a.STORE_RETRY_MS + 1);
      expect(a.takeListPage("live", req("198.51.100.4"), 0, 10, T0).ok).toBe(true);
    }
    expect(logged).toHaveBeenCalledTimes(1);
    expect(existsSync(process.env.LIST_PAGING_DB_PATH ?? "")).toBe(false);
  });

  it("a file that isn't a database: served, logged once", async () => {
    writeFileSync(file, "not a database, only words long enough to fill a header. ".repeat(40));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const a = await siteCopy();
    for (let i = 0; i < 20; i++) expect(a.takeListPage("live", req(IP), 0, 10, T0).ok).toBe(true);
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it("a write that fails: served, logged once, and the shared count comes back by itself", async () => {
    const a = await siteCopy();
    expect(a.takeListPage("live", req(IP), 0, 10, T0).ok).toBe(true);
    const other = new DatabaseSync(file);
    other.exec("DROP TABLE list_paging");
    other.close();

    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const back = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (let i = 0; i < 10; i++) expect(a.takeListPage("live", req(IP), 0, 10, T0).ok).toBe(true);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();

    // A minute on, the next page opens the file again.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 2 * a.STORE_RETRY_MS);
    expect(a.takeListPage("live", req(IP), 0, 10, T0).ok).toBe(true);
    expect(back).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(rowsInFile()).toBe(1);
  });

  it("a file another copy holds past the short wait: served, logged once, and the next page counts in the file again", async () => {
    const a = await siteCopy();
    expect(a.takeListPage("live", req(IP), 0, 10, T0).ok).toBe(true);
    const other = new DatabaseSync(file);
    other.exec("BEGIN IMMEDIATE");
    other.exec("INSERT INTO list_paging (k, hour, day, deep_hour, deep_day, rows_hour, rows_day) VALUES ('held', 0, 0, 0, 0, 0, 0)");

    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const started = performance.now();
    expect(a.takeListPage("live", req("198.51.100.7"), 0, 10, T0).ok).toBe(true);
    expect(a.takeListPage("live", req("198.51.100.7"), 0, 10, T0).ok).toBe(true);
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(logged).toHaveBeenCalledTimes(1);

    other.exec("COMMIT");
    other.close();
    // No minute's wait after a busy moment: the very next page counts in the file.
    expect(a.takeListPage("live", req("198.51.100.8"), 0, 10, T0).ok).toBe(true);
    expect(rowsInFile()).toBe(3);
  });
});

describe("the server's setting", () => {
  it("names the variable this module reads, inside the folder systemd keeps writable for the web copies", async () => {
    const a = await siteCopy();
    const conf = readFileSync(join(process.cwd(), "scripts/oracle/systemd/dropins/list-paging-web.conf"), "utf8");
    const folder = /^StateDirectory=(\S+)$/m.exec(conf)?.[1];
    expect(folder).toBeTruthy();
    expect(conf).toMatch(/^StateDirectoryMode=0750$/m);
    const env = new RegExp(`^Environment=${a.LIST_PAGING_DB_ENV}=(\\S+)$`, "m").exec(conf)?.[1];
    expect(env).toBe(`/var/lib/${folder}/list-paging.sqlite`);
    expect(conf).toMatch(/permtracker-web@\.service\.d\//);
  });
});
