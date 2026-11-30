import { beforeEach, describe, expect, it } from "vitest";

import {
  DEEP_FROM_ROW,
  DEEP_PAGES,
  MAX_TRACKED,
  cursorRow,
  deepPagingRefusal,
  resetDeepPagingForTests,
  takeDeepPage,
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

beforeEach(() => resetDeepPagingForTests());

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

describe("takeDeepPage: pages past the first rows are counted per address", () => {
  it("never counts a page inside the first rows, however many", () => {
    for (let i = 0; i < 1_000; i++) {
      expect(takeDeepPage("live", req("203.0.113.9"), DEEP_FROM_ROW - 100, T0).ok).toBe(true);
    }
  });

  it("lets a person page deep, then refuses an address past the hour's pages", () => {
    const { hour } = DEEP_PAGES.live;
    for (let i = 0; i < hour; i++) {
      expect(takeDeepPage("live", req("203.0.113.9"), DEEP_FROM_ROW + i * 100, T0 + i).ok).toBe(true);
    }
    const refused = takeDeepPage("live", req("203.0.113.9"), DEEP_FROM_ROW, T0 + hour);
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.retryAfter).toBeGreaterThan(0);
      expect(refused.retryAfter).toBeLessThanOrEqual(3600);
    }
  });

  it("counts each address on its own", () => {
    const { hour } = DEEP_PAGES.live;
    for (let i = 0; i < hour; i++) takeDeepPage("live", req("203.0.113.9"), DEEP_FROM_ROW, T0);
    expect(takeDeepPage("live", req("203.0.113.9"), DEEP_FROM_ROW, T0).ok).toBe(false);
    expect(takeDeepPage("live", req("198.51.100.4"), DEEP_FROM_ROW, T0).ok).toBe(true);
  });

  it("counts each list on its own", () => {
    const { hour } = DEEP_PAGES.live;
    for (let i = 0; i < hour; i++) takeDeepPage("live", req("203.0.113.9"), DEEP_FROM_ROW, T0);
    expect(takeDeepPage("live", req("203.0.113.9"), DEEP_FROM_ROW, T0).ok).toBe(false);
    expect(takeDeepPage("flag", req("203.0.113.9"), DEEP_FROM_ROW, T0).ok).toBe(true);
  });

  it("opens again in the next hour, until the day's pages are spent", () => {
    const { hour, day } = DEEP_PAGES.live;
    let taken = 0;
    let t = T0;
    while (taken < day) {
      for (let i = 0; i < hour && taken < day; i++, taken++) {
        expect(takeDeepPage("live", req("203.0.113.9"), DEEP_FROM_ROW, t).ok).toBe(true);
      }
      t += HOUR;
    }
    const refused = takeDeepPage("live", req("203.0.113.9"), DEEP_FROM_ROW, t);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.retryAfter).toBeGreaterThan(3600);
  });

  it("holds every list's allowance above the busiest person measured (Nov 16 to 29 2026)", () => {
    // The busiest address-hour a browser paged past the first 2,000 rows, from the server's access logs:
    // the PERM live list 14, the decided list 133, the wage-request list 143, the LCA list 33.
    expect(DEEP_PAGES.live.hour).toBeGreaterThanOrEqual(14 * 2);
    expect(DEEP_PAGES.decided.hour).toBeGreaterThanOrEqual(133);
    expect(DEEP_PAGES.flag.hour).toBeGreaterThanOrEqual(143);
    for (const list of Object.values(DEEP_PAGES)) expect(list.day).toBeGreaterThanOrEqual(list.hour * 3);
  });

  it("lets a request with no address through (local runs)", () => {
    for (let i = 0; i < 1_000; i++) expect(takeDeepPage("live", req(null), DEEP_FROM_ROW, T0).ok).toBe(true);
  });

  it("lets a crawler Cloudflare has verified through", () => {
    for (let i = 0; i < 1_000; i++) {
      expect(takeDeepPage("live", req("66.249.66.1", { "x-pt-verified-bot": "true" }), DEEP_FROM_ROW, T0).ok).toBe(true);
    }
  });

  it("keeps a bounded record of addresses and forgets yesterday's", () => {
    for (let i = 0; i < 30_000; i++) takeDeepPage("flag", req(`10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`), DEEP_FROM_ROW, T0);
    expect(trackedForTests()).toBeLessThanOrEqual(MAX_TRACKED);
    // A day later the next deep page sweeps out every address whose day is over.
    takeDeepPage("flag", req("203.0.113.9"), DEEP_FROM_ROW, T0 + 25 * HOUR);
    expect(trackedForTests()).toBe(1);
  });
});

describe("deepPagingRefusal: what a refused reader is told", () => {
  it("is a 429 with the wait, never stored, in words the table shows", async () => {
    const res = deepPagingRefusal(1200);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("1200");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { error: string; message: string; retryAfter: number };
    expect(body.error).toBe("rate_limited");
    expect(body.retryAfter).toBe(1200);
    expect(body.message).toMatch(/narrow/i);
    expect(body.message).not.toMatch(/—/);
  });
});
