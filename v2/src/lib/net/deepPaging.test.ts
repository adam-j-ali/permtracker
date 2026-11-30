import { beforeEach, describe, expect, it } from "vitest";

import {
  DEEP_FROM_ROW,
  DEEP_PAGES,
  LIST_ROWS,
  MAX_TRACKED,
  cursorRow,
  listPagingRefusal,
  pageRows,
  resetListPagingForTests,
  takeListPage,
  trackedForTests,
} from "./deepPaging";

const HOUR = 3_600_000;
// A fixed moment at the very start of an hour and a UTC day, so the windows are easy to reason about.
const T0 = Date.UTC(2026, 10, 30, 0, 0, 0);

function req(ip: string | null, headers: Record<string, string> = {}): Request {
  return new Request("https://permtracker.app/api/perm-cases?action=live", {
    headers: { ...(ip ? { "x-real-ip": ip } : {}), ...headers },
  });
}

beforeEach(() => resetListPagingForTests());

describe("cursorRow: how far into a list a cursor points", () => {
  it("reads the three cursor spellings the lists hand out", () => {
    expect(cursorRow(null)).toBe(0);
    expect(cursorRow("")).toBe(0);
    expect(cursorRow("4200")).toBe(4200);
    expect(cursorRow("c:2500")).toBe(2500);
    expect(cursorRow("h:300")).toBe(300);
  });

  it("reads anything else as the start, as the lists themselves do", () => {
    expect(cursorRow("abc")).toBe(0);
    expect(cursorRow("-5")).toBe(0);
    expect(cursorRow("x:9")).toBe(0);
  });
});

describe("pageRows: the rows a page will hold", () => {
  it("clamps what the request asks for the way the list will", () => {
    expect(pageRows(Number.NaN, 50, 100)).toBe(50);
    expect(pageRows(0, 50, 100)).toBe(1);
    expect(pageRows(25.7, 50, 100)).toBe(25);
    expect(pageRows(10_000, 50, 100)).toBe(100);
  });
});

describe("takeListPage: pages past the first rows are counted per address", () => {
  it("never counts a page inside the first rows as a deep page", () => {
    for (let i = 0; i < DEEP_PAGES.live.hour * 3; i++) {
      expect(takeListPage("live", req("203.0.113.9"), DEEP_FROM_ROW - 100, 25, T0).ok).toBe(true);
    }
  });

  it("lets a person page deep, then refuses an address past the hour's deep pages", () => {
    const { hour } = DEEP_PAGES.live;
    for (let i = 0; i < hour; i++) {
      expect(takeListPage("live", req("203.0.113.9"), DEEP_FROM_ROW + i * 100, 100, T0 + i).ok).toBe(true);
    }
    const refused = takeListPage("live", req("203.0.113.9"), DEEP_FROM_ROW, 100, T0 + hour);
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.retryAfter).toBeGreaterThan(0);
      expect(refused.retryAfter).toBeLessThanOrEqual(3600);
    }
  });

  it("counts each address on its own", () => {
    const { hour } = DEEP_PAGES.live;
    for (let i = 0; i < hour; i++) takeListPage("live", req("203.0.113.9"), DEEP_FROM_ROW, 10, T0);
    expect(takeListPage("live", req("203.0.113.9"), DEEP_FROM_ROW, 10, T0).ok).toBe(false);
    expect(takeListPage("live", req("198.51.100.4"), DEEP_FROM_ROW, 10, T0).ok).toBe(true);
  });

  it("counts each list on its own", () => {
    const { hour } = DEEP_PAGES.live;
    for (let i = 0; i < hour; i++) takeListPage("live", req("203.0.113.9"), DEEP_FROM_ROW, 10, T0);
    expect(takeListPage("live", req("203.0.113.9"), DEEP_FROM_ROW, 10, T0).ok).toBe(false);
    expect(takeListPage("flag", req("203.0.113.9"), DEEP_FROM_ROW, 10, T0).ok).toBe(true);
  });

  it("opens again in the next hour, until the day's deep pages are spent", () => {
    const { hour, day } = DEEP_PAGES.live;
    let taken = 0;
    let t = T0;
    while (taken < day) {
      for (let i = 0; i < hour && taken < day; i++, taken++) {
        expect(takeListPage("live", req("203.0.113.9"), DEEP_FROM_ROW, 10, t).ok).toBe(true);
      }
      t += HOUR;
    }
    const refused = takeListPage("live", req("203.0.113.9"), DEEP_FROM_ROW, 10, t);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.retryAfter).toBeGreaterThan(3600);
  });
});

describe("takeListPage: rows are counted per address, so slicing a list thin doesn't get round the deep count", () => {
  it("refuses an address past the hour's rows even on first pages, without counting the refused page", () => {
    const { hour } = LIST_ROWS.live;
    const pages = Math.floor(hour / 100);
    let t = T0;
    for (let i = 0; i < pages; i++, t++) expect(takeListPage("live", req("203.0.113.9"), 0, 100, t).ok).toBe(true);
    const refused = takeListPage("live", req("203.0.113.9"), 0, 100, t);
    expect(refused.ok).toBe(false);
    // A small page that still fits goes through: the refused one wasn't charged.
    expect(takeListPage("live", req("203.0.113.9"), 0, hour - pages * 100 || 1, t).ok).toBe(hour - pages * 100 > 0);
  });

  it("opens again in the next hour, until the day's rows are spent", () => {
    const { hour, day } = LIST_ROWS.flag;
    let taken = 0;
    let t = T0;
    while (taken + 100 <= day) {
      let inHour = 0;
      while (inHour + 100 <= hour && taken + 100 <= day) {
        expect(takeListPage("flag", req("203.0.113.9"), 0, 100, t).ok).toBe(true);
        inHour += 100;
        taken += 100;
      }
      t += HOUR;
    }
    const refused = takeListPage("flag", req("203.0.113.9"), 0, 100, t);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.retryAfter).toBeGreaterThan(3600);
  });
});

describe("the allowances sit above the busiest person measured (server access logs, Nov 16 to 29 2026)", () => {
  it("deep pages: live 14 an hour, decided 133, wage requests 143, LCA 33", () => {
    expect(DEEP_PAGES.live.hour).toBeGreaterThanOrEqual(14 * 2);
    expect(DEEP_PAGES.decided.hour).toBeGreaterThanOrEqual(133);
    expect(DEEP_PAGES.flag.hour).toBeGreaterThanOrEqual(143);
    for (const list of Object.values(DEEP_PAGES)) expect(list.day).toBeGreaterThanOrEqual(list.hour * 3);
  });

  it("rows: the busiest browser address took 18,575 live rows in an hour and a day, 32,550 decided, 18,375 and 20,580 of the FLAG lists", () => {
    // Those maxima include a browser tab reloading the case list for hours, so a reader sits far under them.
    expect(LIST_ROWS.live.hour).toBeGreaterThanOrEqual(18_575);
    expect(LIST_ROWS.live.day).toBeGreaterThanOrEqual(18_575 * 2);
    expect(LIST_ROWS.decided.hour).toBeGreaterThanOrEqual(32_550);
    expect(LIST_ROWS.decided.day).toBeGreaterThanOrEqual(32_550 * 2);
    expect(LIST_ROWS.flag.hour).toBeGreaterThanOrEqual(18_375);
    expect(LIST_ROWS.flag.day).toBeGreaterThanOrEqual(20_580 * 2);
  });

  it("and under what the copying script took: 261,000 live rows in a day", () => {
    expect(LIST_ROWS.live.day * 2).toBeLessThan(261_000 / 2);
  });
});

describe("the five lists that used to answer whole (entities, stage, changes, decided feed, case search)", () => {
  // Sizes read on the live database, Nov 29 2026: 11,138 employers, 3,092 law firms and 1,043 occupations with five
  // or more filings; the biggest listed review stage 2,489 cases; the busiest change day about 1,100 rows (5,000 a
  // day at most); the decided feed 1,000 a program; a case search 1,000.
  it("lets a reader take the biggest of each whole, once an hour, a page of 100 at a time", () => {
    const biggest = { entities: 11_138, stage: 2_489, changes: 5_000, decidedFeed: 3_000, caseSearch: 1_000 } as const;
    for (const [list, rows] of Object.entries(biggest) as [keyof typeof biggest, number][]) {
      const deep = Math.max(0, Math.ceil((rows - DEEP_FROM_ROW) / 100));
      expect(DEEP_PAGES[list].hour).toBeGreaterThanOrEqual(deep);
      expect(LIST_ROWS[list].hour).toBeGreaterThanOrEqual(rows);
      expect(DEEP_PAGES[list].day).toBeGreaterThanOrEqual(DEEP_PAGES[list].hour * 3);
      expect(LIST_ROWS[list].day).toBeGreaterThanOrEqual(LIST_ROWS[list].hour * 2);
    }
  });

  it("counts each of them on its own, apart from the case lists", () => {
    const ip = "198.51.100.40";
    for (let i = 0; i < LIST_ROWS.stage.hour / 100; i++) expect(takeListPage("stage", req(ip), 0, 100, T0).ok).toBe(true);
    expect(takeListPage("stage", req(ip), 0, 100, T0).ok).toBe(false);
    expect(takeListPage("entities", req(ip), 0, 100, T0).ok).toBe(true);
    expect(takeListPage("live", req(ip), 0, 100, T0).ok).toBe(true);
  });
});

describe("who is never counted", () => {
  it("a request with no address (local runs)", () => {
    for (let i = 0; i < 1_000; i++) expect(takeListPage("live", req(null), DEEP_FROM_ROW, 100, T0).ok).toBe(true);
  });

  it("a crawler Cloudflare has verified", () => {
    for (let i = 0; i < 1_000; i++) {
      expect(takeListPage("live", req("66.249.66.1", { "x-pt-verified-bot": "true" }), DEEP_FROM_ROW, 100, T0).ok).toBe(true);
    }
  });
});

describe("the record of addresses", () => {
  it("stays bounded and forgets yesterday's", () => {
    for (let i = 0; i < 30_000; i++) takeListPage("flag", req(`10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`), DEEP_FROM_ROW, 10, T0);
    expect(trackedForTests()).toBeLessThanOrEqual(MAX_TRACKED);
    // A day later the next page sweeps out every address whose day is over.
    takeListPage("flag", req("203.0.113.9"), DEEP_FROM_ROW, 10, T0 + 25 * HOUR);
    expect(trackedForTests()).toBe(1);
  });
});

describe("listPagingRefusal: what a refused reader is told", () => {
  it("is a 429 with the wait, never stored, in words the table shows", async () => {
    const res = listPagingRefusal(1200);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("1200");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { error: string; message: string; retryAfter: number };
    expect(body.error).toBe("rate_limited");
    expect(body.retryAfter).toBe(1200);
    expect(body.message).toMatch(/narrow/i);
    expect(body.message).toMatch(/20 minutes/);
    expect(body.message).not.toMatch(/—/);
  });

  it("says hours for a wait past an hour and a half", async () => {
    const body = (await listPagingRefusal(5 * 3600).json()) as { message: string };
    expect(body.message).toMatch(/about 5 hours/);
  });
});
