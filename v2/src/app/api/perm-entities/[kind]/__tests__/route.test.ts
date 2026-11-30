import { beforeEach, describe, expect, it, vi } from "vitest";

const searchNameOrLetters = vi.fn();
const searchLiveOnlyEmployers = vi.fn();
vi.mock("@/lib/db/entities", () => ({ searchNameOrLetters: (...a: unknown[]) => searchNameOrLetters(...a) }));
vi.mock("@/lib/db/liveEmployers", () => ({ searchLiveOnlyEmployers: (...a: unknown[]) => searchLiveOnlyEmployers(...a) }));

import { LIST_ROWS, resetListPagingForTests } from "@/lib/net/deepPaging";

import { GET } from "../route";

/**
 * The name search (?q= with no sort: the search palette, and the index table's "across all of them") hands over up to
 * 200 names a query, so walking it letter by letter would copy every employer. Each answer's rows count against the
 * address's own name-search allowance; a search that would pass it is a 429 the box shows, and nothing is handed over.
 */
function row(i: number) {
  return { slug: `employer-${i}`, name: `Employer ${i}`, total: 10, certified: 9, denied: 1, withdrawn: 0 };
}

function ask(q: string, ip = "198.51.100.7") {
  const req = new Request(`https://permtracker.app/api/perm-entities/employer?q=${encodeURIComponent(q)}`, {
    headers: { "x-real-ip": ip },
  });
  return GET(req, { params: Promise.resolve({ kind: "employer" }) });
}

describe("the entity name search's allowance", () => {
  beforeEach(() => {
    resetListPagingForTests();
    searchNameOrLetters.mockReset();
    searchLiveOnlyEmployers.mockReset();
    searchNameOrLetters.mockResolvedValue(Array.from({ length: 201 }, (_, i) => row(i)));
    searchLiveOnlyEmployers.mockResolvedValue([]);
  });

  it("answers a person's searches", async () => {
    const res = await ask("acme");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.rows).toHaveLength(200);
  });

  it("refuses an address that walks the names past its hourly allowance, and hands nothing over", async () => {
    const searches = Math.floor(LIST_ROWS.entityNames.hour / 200);
    for (let i = 0; i < searches; i++) expect((await ask(`a${i}`)).status).toBe(200);
    const refused = await ask("zz");
    expect(refused.status).toBe(429);
    const body = await refused.json();
    expect(body.rows).toBeUndefined();
  });

  it("counts each address on its own", async () => {
    const searches = Math.floor(LIST_ROWS.entityNames.hour / 200);
    for (let i = 0; i < searches; i++) await ask(`a${i}`);
    expect((await ask("zz", "203.0.113.9")).status).toBe(200);
  });

  it("charges only the names handed over, so a small answer costs little", async () => {
    searchNameOrLetters.mockResolvedValue([row(1), row(2)]);
    for (let i = 0; i < 1000; i++) expect((await ask(`b${i}`)).status).toBe(200);
  });

  it("leaves the busiest person measured well inside it: 312 palette searches an hour, five names a kind", () => {
    expect(LIST_ROWS.entityNames.hour).toBeGreaterThanOrEqual(312 * 10 * 3);
  });
});
