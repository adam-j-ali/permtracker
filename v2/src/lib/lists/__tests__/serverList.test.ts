import { beforeEach, describe, expect, it } from "vitest";

import { DEEP_FROM_ROW, LIST_ROWS, resetListPagingForTests } from "@/lib/net/deepPaging";

import { listPageUrl } from "../fetchListSlice";
import { ListCache } from "../listCache";
import { OLDER_PAGE_SENTENCE, olderPageRefusal, resetListViewsForTests, serveListPage, type ListPageBody } from "../serveList";
import {
  CSV_ROW_CAP,
  LIST_PAGE_MAX,
  csvCapNote,
  csvFilename,
  facetOptionsOf,
  filterSortList,
  listAskParams,
  readListAsk,
  type ListSpec,
} from "../serverList";

interface Row {
  name: string;
  n: number | null;
  state: string | null;
}

const SPEC: ListSpec<Row> = {
  sorts: { name: (r) => r.name, n: (r) => r.n },
  facets: { state: (r) => r.state },
  searchText: (r) => `${r.name} ${r.state ?? ""}`,
};
const DEFAULTS = { sort: "n", desc: true, limit: 25 };

function rows(count: number): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    name: `Employer ${String(i).padStart(5, "0")}`,
    n: i % 7 === 0 ? null : i,
    state: i % 2 === 0 ? "CA" : "NY",
  }));
}

function ask(qs: string) {
  return readListAsk(new URLSearchParams(qs), SPEC, DEFAULTS);
}

function req(qs: string, ip: string | null = "203.0.113.20"): Request {
  return new Request(`https://permtracker.app/api/list?${qs}`, { headers: ip ? { "x-real-ip": ip } : {} });
}

beforeEach(() => {
  resetListPagingForTests();
  resetListViewsForTests();
});

describe("readListAsk: a page request, read the way the table writes it", () => {
  it("never hands out more than a page of 100, whatever is asked", () => {
    expect(ask("limit=5000").limit).toBe(LIST_PAGE_MAX);
    expect(ask("limit=0").limit).toBe(1);
    expect(ask("limit=abc").limit).toBe(25);
    expect(ask("").limit).toBe(25);
  });

  it("falls back to the list's own order for a sort it doesn't know", () => {
    expect(ask("sort=__proto__")).toMatchObject({ sort: "n", desc: true });
    expect(ask("sort=name")).toMatchObject({ sort: "name", desc: false });
    expect(ask("sort=name&dir=desc")).toMatchObject({ sort: "name", desc: true });
  });

  it("reads only the facets the list has, and drops an overlong value", () => {
    expect(ask("f-state=CA&f-nope=1").facets).toEqual({ state: "CA" });
    expect(ask(`f-state=${"x".repeat(121)}`).facets).toEqual({});
  });

  it("reads back exactly what listAskParams writes", () => {
    const want = { q: "acme", sort: "name", desc: false, offset: 200, limit: 50, facets: { state: "NY" } };
    expect(readListAsk(listAskParams(want), SPEC, DEFAULTS)).toEqual({ ...want, extra: {}, csv: false });
    expect(readListAsk(listAskParams({ ...want, csv: true }), SPEC, DEFAULTS).csv).toBe(true);
  });

  it("clamps a negative or absurd offset", () => {
    expect(ask("offset=-40").offset).toBe(0);
    expect(ask("offset=1e12").offset).toBe(1_000_000);
  });
});

describe("filterSortList: the browser's rules, on the server", () => {
  it("sorts with nulls last in both directions, ties in the list's own order", () => {
    const all = rows(30);
    const down = filterSortList(all, SPEC, ask("sort=n&dir=desc"));
    const up = filterSortList(all, SPEC, ask("sort=n&dir=asc"));
    expect(down[0]!.n).toBe(29);
    expect(up[0]!.n).toBe(1);
    expect(down.at(-1)!.n).toBeNull();
    expect(up.at(-1)!.n).toBeNull();
    // The nulls keep their order: rows 0, 7, 14, 21, 28.
    expect(up.slice(-5).map((r) => r.name)).toEqual(down.slice(-5).map((r) => r.name));
  });

  it("searches case-blind over the row's search text and filters by facet", () => {
    const all = rows(30);
    // Rows 10 to 19, highest first, row 14 (no figure) last.
    expect(filterSortList(all, SPEC, ask("q=EMPLOYER 0001")).map((r) => r.n)).toEqual([19, 18, 17, 16, 15, 13, 12, 11, 10, null]);
    expect(filterSortList(all, SPEC, ask("f-state=NY")).every((r) => r.state === "NY")).toBe(true);
    expect(filterSortList(all, SPEC, ask("q=ny&f-state=CA"))).toEqual([]);
  });

  it("offers each facet's values across the whole list, A to Z", () => {
    expect(facetOptionsOf(rows(5), SPEC)).toEqual({ state: ["CA", "NY"] });
  });
});

describe("serveListPage: one page per request, counted against the address", () => {
  const all = rows(3_000);
  const load = async () => all;
  const args = (qs: string) => ({
    list: "entities" as const,
    ask: ask(qs),
    key: "test",
    load,
    spec: SPEC,
    csv: { filename: "test-list.csv", header: ["name", "n"], row: (r: Row) => [r.name, r.n] },
    headers: { "Cache-Control": "public, s-maxage=60" },
  });

  it("answers one page with the counts the table prints, never the whole list", async () => {
    const res = await serveListPage(req("limit=100"), args("limit=100&offset=100&f-state=CA"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as ListPageBody<Row>;
    expect(body.rows).toHaveLength(100);
    expect(body.offset).toBe(100);
    expect(body.matched).toBe(1_500);
    expect(body.all).toBe(3_000);
    expect(body.facetOptions).toEqual({ state: ["CA", "NY"] });
    expect(body.csvNote).toBe("The first 1,000 of 1,500 rows, in the order shown.");
  });

  it("refuses a page past the address's rows with a 429 that says how long to wait", async () => {
    const pages = LIST_ROWS.entities.hour / 100;
    for (let i = 0; i < pages; i++) {
      const ok = await serveListPage(req(""), args("limit=100&offset=0"));
      expect(ok.status).toBe(200);
    }
    const refused = await serveListPage(req(""), args("limit=100&offset=0"));
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("counts a page far into the list as deep", async () => {
    // The same budget the case lists use: a page past the 2,000th row is a deep page.
    const res = await serveListPage(req(""), args(`limit=100&offset=${DEEP_FROM_ROW}`));
    expect(res.status).toBe(200);
  });

  it("writes the Download CSV from the server: the first 1,000 rows in the reader's order and filters, and says so", async () => {
    const res = await serveListPage(req(""), args("format=csv&sort=name&dir=asc&f-state=NY"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/csv");
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="test-list-first-1000-of-1500.csv"');
    const lines = (await res.text()).trim().split("\n");
    expect(lines[0]).toBe("name,n");
    expect(lines).toHaveLength(CSV_ROW_CAP + 1);
    expect(lines[1]).toBe("Employer 00001,1");
    expect(lines[2]).toBe("Employer 00003,3");
  });

  it("keeps the plain name when the file holds every matching row", async () => {
    const res = await serveListPage(req(""), args("format=csv&q=employer 0001"));
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="test-list.csv"');
    expect((await res.text()).trim().split("\n")).toHaveLength(11);
  });

  it("counts a CSV's rows against the address too", async () => {
    const files = Math.floor(LIST_ROWS.entities.hour / CSV_ROW_CAP);
    for (let i = 0; i < files; i++) expect((await serveListPage(req(""), args("format=csv"))).status).toBe(200);
    expect((await serveListPage(req(""), args("format=csv"))).status).toBe(429);
  });

  it("answers a CSV request on a list without one with a 400", async () => {
    const res = await serveListPage(req(""), { ...args("format=csv"), csv: undefined });
    expect(res.status).toBe(400);
  });
});

describe("olderPageRefusal: a page opened before its list was paged on the server", () => {
  it("lets every ask the page writes through, its page and its CSV, the default order included", () => {
    const base = { q: "", sort: "", desc: false, offset: 0, limit: 25, facets: {} };
    for (const p of [
      new URLSearchParams(listPageUrl("/api/x?date=2026-11-28", base, 0, 25).split("?")[1]),
      new URLSearchParams(listPageUrl("/api/x?from=2026-01-01", { ...base, sort: "decided", desc: true }, 100, 250).split("?")[1]),
      listAskParams({ ...base, csv: true }),
    ]) {
      expect(p.has("sort")).toBe(true);
      expect(olderPageRefusal(p)).toBeNull();
    }
  });

  it("answers an ask with no order 410, with the sentence the old page prints and nothing kept", async () => {
    const res = olderPageRefusal(new URLSearchParams("date=2026-11-28&limit=5000"));
    expect(res?.status).toBe(410);
    expect(res?.headers.get("Cache-Control")).toBe("no-store");
    expect(await res?.json()).toEqual({ error: OLDER_PAGE_SENTENCE });
  });
});

describe("the words for a capped file", () => {
  it("say nothing when the file holds every row", () => {
    expect(csvCapNote(1_000)).toBeNull();
    expect(csvFilename("perm-employers.csv", 1_000)).toBe("perm-employers.csv");
  });

  it("name the first 1,000 of how many, in the order shown", () => {
    expect(csvCapNote(16_204)).toBe("The first 1,000 of 16,204 rows, in the order shown.");
    expect(csvFilename("perm-employers.csv", 11_138)).toBe("perm-employers-first-1000-of-11138.csv");
  });
});

describe("ListCache: one read per window, never a failure kept", () => {
  it("reads once inside the window and again after it", async () => {
    const cache = new ListCache<number>(1_000, 4);
    let reads = 0;
    const load = async () => ++reads;
    await cache.get("a", load, 0);
    await cache.get("a", load, 999);
    expect(reads).toBe(1);
    await cache.get("a", load, 1_000);
    expect(reads).toBe(2);
  });

  it("drops a failed read so the next request tries again", async () => {
    const cache = new ListCache<number>(60_000, 4);
    await expect(cache.get("a", async () => Promise.reject(new Error("down")), 0)).rejects.toThrow("down");
    await Promise.resolve();
    expect(await cache.get("a", async () => 7, 1)).toBe(7);
  });

  it("holds at most its size, the least recently used going first", async () => {
    const cache = new ListCache<string>(60_000, 2);
    await cache.get("a", async () => "a", 0);
    await cache.get("b", async () => "b", 0);
    await cache.get("a", async () => "a2", 1);
    await cache.get("c", async () => "c", 2);
    expect(cache.size).toBe(2);
    expect(await cache.get("a", async () => "a3", 3)).toBe("a");
    expect(await cache.get("b", async () => "b2", 3)).toBe("b2");
  });
});
