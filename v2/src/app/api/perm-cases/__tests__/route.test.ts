import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The PERM case lists (the decided list and the live list) count pages far into a list per address
 * (src/lib/net/deepPaging.ts): a reader's first pages are never counted, and a script walking a whole list is
 * refused before anything is read.
 */

const listCases = vi.fn(async () => ({ page: [], isDone: false, continueCursor: "c:0" }));
const listLiveCases = vi.fn(async () => ({ page: [], isDone: false, continueCursor: "0" }));
vi.mock("@/lib/db/cases", () => ({
  DEFAULT_PAGE_ITEMS: 50,
  MAX_SEARCH_RESULTS: 100,
  MAX_TITLE_FILTER: 120,
  isDisclosureOutcome: (s: string) => s === "certified",
  listCases,
  lookupByCaseNumber: vi.fn(),
  lookupLiveByCaseNumber: vi.fn(),
  searchCases: vi.fn(async () => []),
  searchLiveCases: vi.fn(async () => []),
}));
vi.mock("@/lib/db/liveCases", () => ({
  LIVE_DEFAULT_ITEMS: 50,
  isLiveKind: (k: string) => ["all", "pending", "decided"].includes(k),
  isLiveSort: (s: string) => ["filed", "employer", "status"].includes(s),
  listLiveCases,
}));
vi.mock("@/lib/db/socTitles", () => ({ withSocSlugs: async <T,>(rows: T[]) => rows }));

const { GET } = await import("../route");
const { DEEP_FROM_ROW, DEEP_PAGES, resetDeepPagingForTests } = await import("@/lib/net/deepPaging");

function get(qs: string, ip = "203.0.113.9"): Promise<Response> {
  return GET(new Request(`https://permtracker.app/api/perm-cases?${qs}`, { headers: { "x-real-ip": ip } }));
}

beforeEach(() => {
  resetDeepPagingForTests();
  listCases.mockClear();
  listLiveCases.mockClear();
});

describe("the live list counts deep pages per address", () => {
  it("never counts a page inside the first rows", async () => {
    for (let i = 0; i < DEEP_PAGES.live.hour + 5; i++) {
      expect((await get(`action=live&kind=all&month=2026-10&numItems=100&cursor=${DEEP_FROM_ROW - 100}`)).status).toBe(200);
    }
  });

  it("refuses the walk the copying script made, before reading", async () => {
    for (let i = 0; i < DEEP_PAGES.live.hour; i++) {
      expect((await get(`action=live&kind=all&month=2026-10&numItems=100&cursor=${DEEP_FROM_ROW + i * 100}`)).status).toBe(200);
    }
    listLiveCases.mockClear();
    const res = await get(`action=live&kind=all&month=2026-10&numItems=100&cursor=${DEEP_FROM_ROW + 9_000}`);
    expect(res.status).toBe(429);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(((await res.json()) as { message: string }).message).toMatch(/narrow/i);
    expect(listLiveCases).not.toHaveBeenCalled();
    // Another address is untouched.
    expect((await get(`action=live&kind=all&cursor=${DEEP_FROM_ROW}`, "198.51.100.4")).status).toBe(200);
  });
});

describe("the decided list counts deep pages per address", () => {
  it("reads both cursor spellings and refuses past the hour's pages", async () => {
    for (let i = 0; i < DEEP_PAGES.decided.hour; i++) {
      const cursor = i % 2 ? `c:${DEEP_FROM_ROW + i}` : String(DEEP_FROM_ROW + i);
      expect((await get(`action=list&kind=all&numItems=500&cursor=${cursor}`)).status).toBe(200);
    }
    listCases.mockClear();
    expect((await get(`action=list&kind=all&numItems=500&cursor=c:${DEEP_FROM_ROW}`)).status).toBe(429);
    expect(listCases).not.toHaveBeenCalled();
  });

  it("keeps the first rows free for a reader on the largest page the table offers", async () => {
    for (let i = 0; i < DEEP_PAGES.decided.hour + 5; i++) {
      expect((await get("action=list&kind=all&numItems=500&cursor=c:1500")).status).toBe(200);
    }
  });
});
