import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A masked row's place in a list comes from what the page prints, never from the name it stands for: no list is put in
 * order by a stored name or slug in SQL, where the real one would place it. Every name here is made up.
 */
vi.mock("server-only", () => ({}));
vi.mock("react", async () => ({ ...(await vi.importActual<typeof import("react")>("react")), cache: <T,>(f: T) => f }));
vi.mock("../entityLinks", () => ({ keepLinkableSlugs: async <T,>(list: T[]) => list }));
vi.mock("../searchStatusSince", () => ({ withStatusSince: async <T,>(_p: string, list: T[]) => list, sweepDayOf: async () => null }));

const execute = vi.fn();
vi.mock("@libsql/client/http", () => ({ createClient: () => ({ execute }) }));

const CO = ["marlow-finch-foods-inc", "Marlow & Finch Foods, Inc."] as const;
const NAMES = [["acme-labs", "Acme Labs"], ["fern-farms", "Fern Farms"], CO, ["zeta-corp", "Zeta Corp"]] as const;
const answer = (rows: Record<string, unknown>[]) => ({ columns: Object.keys(rows[0] ?? { slug: null }), rows, rowsAffected: 0 });
const sqlOf = (call: unknown[]) => String((call[0] as { sql?: string }).sql ?? call[0]);

beforeEach(() => {
  vi.resetModules();
  execute.mockReset();
  process.env.DATABASE_URL = "libsql://test";
  process.env.DATABASE_AUTH_TOKEN = "t";
  process.env.WITHHELD_EMPLOYERS = `${CO[0]}|${CO[1]}|Employer|G-100-26001-000009|1||`;
});
afterAll(() => {
  delete process.env.WITHHELD_EMPLOYERS;
});

describe("a masked row's place", () => {
  it("in a day's status changes is its printed label's, and the cap is taken in that order", async () => {
    execute.mockImplementation(async (...call: unknown[]) => {
      const sql = sqlOf(call);
      if (!sql.includes("_case_events")) return answer([]);
      if (sql.includes("LEFT JOIN")) {
        if (!sql.includes("perm_case_events")) return answer([]);
        return answer(NAMES.map(([slug, name], i) => ({
          case_number: `G-100-26001-00000${i}`, from_status: "ANALYST REVIEW", to_status: "CERTIFIED", to_final: 1,
          employer_name: name, job_title: "Cook", filing_date: "2026-01-01", employer_slug: slug,
        })));
      }
      if (sql.includes("from_status, to_status")) return answer([]);
      return answer(sql.includes("perm_case_events") ? [{ ts: Date.parse("2026-09-03T16:00:00Z"), n: 4, expiries: 0 }] : []);
    });
    const { getChangeDay } = await import("../changes");
    const named = async (limit?: number) => (await getChangeDay("2026-09-03", limit, ["perm"]))!.changes.map((c) => c.employerName);
    expect(await named()).toEqual(["Acme Labs", "Employer 1", "Fern Farms", "Zeta Corp"]);
    expect(await named(2)).toEqual(["Acme Labs", "Employer 1"]);
  });

  it("in the live list is never its employer's: that list has no order by employer", async () => {
    execute.mockResolvedValue(answer([]));
    const { listLiveCases } = await import("../liveCases");
    await listLiveCases({ kind: "all", sort: "employer" as never });
    expect(sqlOf(execute.mock.calls[0]!)).toContain("ORDER BY filing_date DESC, case_number DESC");
  });
});

/** One entity's own records, where every row is the same name. */
const ONE_ENTITY = ["samExclusions.ts"];

it("no read of the site's lists is ordered by a stored employer or law firm name or slug", () => {
  const db = join(process.cwd(), "src/lib/db");
  const files = [...readdirSync(db).filter((f) => f.endsWith(".ts") && !f.includes(".test.") && !ONE_ENTITY.includes(f)).map((f) => join(db, f)), join(process.cwd(), "src/lib/sponsorFinder.ts")];
  const found = files.flatMap((f) =>
    [...readFileSync(f, "utf8").replace(/^\s*(\*|\/\/).*$/gm, "").matchAll(/ORDER BY\s+([^`"]*?)(?=LIMIT|\)\s+(?:AS|OVER)\b|[`"]|$)/g)]
      .map((m) => m[1]!.replace(/\$\{[^}]*\}/g, ""))
      .filter((order) => /\b(employer_name|employer_slug|attorney_name|attorney_slug|(?:s|o|e)\.slug|(?:s|o|e)\.name)\b/.test(order))
      .map((order) => `${f.split("/").at(-1)}: ${order.trim()}`),
  );
  // The one that stays: a search by the start of a name, which leaves a withheld one out (partialNameWithheld.test.ts).
  expect(found).toEqual(["liveEmployers.ts: cases DESC, employer_slug"]);
});
