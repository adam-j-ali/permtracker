import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The wage-request, LCA and seasonal case routes run every employer slug they answer with through the page
 * check, so the tables link an employer's page and never a 404.
 */

vi.mock("server-only", () => ({}));
const keepLinkableSlugs = vi.fn(async <T extends { employerSlug?: string | null }>(items: T[]) =>
  items.map((t) => (t.employerSlug === "has-a-page" ? t : { ...t, employerSlug: null })),
);
vi.mock("@/lib/db/entityLinks", () => ({ keepLinkableSlugs }));

const { makeFlagCasesHandler } = await import("../flagCasesApi");
const { DEEP_FROM_ROW, DEEP_PAGES, resetListPagingForTests } = await import("@/lib/net/deepPaging");

const row = (caseNumber: string, employerSlug: string) => ({ caseNumber, employerName: "Acme", employerSlug });

const program = {
  search: vi.fn(async () => [row("P-100-26001-000001", "has-a-page"), row("P-100-26001-000002", "no-page")]),
  searchDisclosed: vi.fn(async () => [row("P-100-25001-000003", "no-page")]),
  list: vi.fn(async () => ({
    rows: [row("P-100-26001-000004", "has-a-page")],
    isDone: true,
    continueCursor: "",
    kind: "all",
    month: null,
  })),
};

const get = makeFlagCasesHandler(program as unknown as Parameters<typeof makeFlagCasesHandler>[0]);

beforeEach(() => {
  keepLinkableSlugs.mockClear();
});

describe("FLAG case routes link only employers with a page", () => {
  it("checks the search's live and published halves", async () => {
    const res = await get(new Request("https://permtracker.app/api/pwd-cases?action=search&text=acme"));
    const body = (await res.json()) as { cases: { employerSlug: string | null }[]; disclosed: { employerSlug: string | null }[] };
    expect(body.cases.map((c) => c.employerSlug)).toEqual(["has-a-page", null]);
    expect(body.disclosed.map((c) => c.employerSlug)).toEqual([null]);
    expect(keepLinkableSlugs).toHaveBeenCalledTimes(2);
  });

  it("checks a browse page's rows", async () => {
    const res = await get(new Request("https://permtracker.app/api/pwd-cases?action=list"));
    const body = (await res.json()) as { rows: { employerSlug: string | null }[]; isDone: boolean };
    expect(body.rows.map((r) => r.employerSlug)).toEqual(["has-a-page"]);
    expect(body.isDone).toBe(true);
    expect(keepLinkableSlugs).toHaveBeenCalledTimes(1);
  });
});

describe("FLAG case lists count deep pages per address", () => {
  const deep = (ip: string, cursor: number) =>
    get(new Request(`https://permtracker.app/api/pwd-cases?action=list&cursor=${cursor}`, { headers: { "x-real-ip": ip } }));

  beforeEach(() => {
    resetListPagingForTests();
    program.list.mockClear();
  });

  it("never counts the first rows, so a reader's paging there is never refused", async () => {
    for (let i = 0; i < DEEP_PAGES.flag.hour + 5; i++) {
      expect((await deep("203.0.113.9", DEEP_FROM_ROW - 100)).status).toBe(200);
    }
  });

  it("refuses an address past the hour's deep pages without reading, and says how long", async () => {
    for (let i = 0; i < DEEP_PAGES.flag.hour; i++) expect((await deep("203.0.113.9", DEEP_FROM_ROW + i * 100)).status).toBe(200);
    program.list.mockClear();
    const res = await deep("203.0.113.9", DEEP_FROM_ROW);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(program.list).not.toHaveBeenCalled();
    expect((await deep("198.51.100.4", DEEP_FROM_ROW)).status).toBe(200);
  });
});
