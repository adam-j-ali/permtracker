import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A search by part of a withheld name must find nothing, as a search by the whole name does. Masked instead, the row
 * answered "quill" with "Law firm 2" and a link to its page, which tells the reader whose page it is. A row that
 * reached a withheld name some other way (an employer's own case, a job title) is still shown masked.
 *
 * Every name here is made up; the real lists live in server settings only.
 */
vi.mock("server-only", () => ({}));

const execute = vi.fn();
vi.mock("@libsql/client/http", () => ({ createClient: () => ({ execute }) }));

const FIRM = ["quill-harbor-law-llp", "Quill Harbor Law LLP"] as const;
const CO = ["marlow-finch-foods-inc", "Marlow & Finch Foods, Inc."] as const;

function answer(rows: Record<string, unknown>[]) {
  return { columns: Object.keys(rows[0] ?? { slug: null }), rows, rowsAffected: 0 };
}
const entity = (slug: string, name: string) => ({
  slug, name, rank: 1, total: 9, certified: 8, denied: 0, median_days: 400, median_annual_wage: 1, state: "NC", code: null, recent_12m: 1,
});
const live = (n: number, slug: string, name: string) => ({
  case_number: `G-100-26001-00000${n}`, filing_date: "2026-05-01", status: "ANALYST REVIEW", is_final: 0,
  employer_name: name, employer_slug: slug, job_title: "Food Scientist", decided_seen: null,
});

beforeEach(() => {
  vi.resetModules();
  execute.mockReset();
  process.env.DATABASE_URL = "libsql://test";
  process.env.DATABASE_AUTH_TOKEN = "t";
  process.env.WITHHELD_EMPLOYERS = `${CO[0]}|${CO[1]}|Employer|G-100-26001-000009|1||`;
  process.env.WITHHELD_FIRMS = `${FIRM[0]}|${FIRM[1]}|Law firm||2||`;
});
afterAll(() => {
  delete process.env.WITHHELD_EMPLOYERS;
  delete process.env.WITHHELD_FIRMS;
});

describe("part of a withheld name", () => {
  it.each(["quill", "Quill Harbor", "harbor law", "arbo"])("finds no firm by name: %s", async (typed) => {
    const { searchByName } = await import("../entities");
    execute.mockResolvedValue(answer([entity(...FIRM), entity("harbor-lawson-llp", "Harbor Lawson LLP")]));
    expect((await searchByName("attorney", typed, 10)).map((r) => r.slug)).toEqual(["harbor-lawson-llp"]);
  });

  it.each(["marlowfinch", "finchfoods", "marlow"])("finds no employer by its letters: %s", async (typed) => {
    const { searchByLetters } = await import("../entities");
    execute.mockResolvedValue(answer([entity(...CO)]));
    expect(await searchByLetters("employer", typed)).toEqual([]);
  });

  it("finds nothing by the start of a live employer's name", async () => {
    const { searchLiveOnlyEmployers } = await import("../liveEmployers");
    execute.mockResolvedValue(answer([{ slug: CO[0], cases: 3, pending: 3, latest: "2026-05-01", employer_slug: CO[0], employer_name: CO[1], n: 3 }]));
    expect(await searchLiveOnlyEmployers("marlow")).toEqual([]);
  });

  it("finds no case in a month's list by a typed part or by the first letter", async () => {
    const { listLiveCases } = await import("../liveCases");
    execute.mockResolvedValue(answer([live(1, ...CO), live(2, "marlowe-labs", "Marlowe Labs")]));
    const shown = async (args: object) => (await listLiveCases({ kind: "pending", ...args })).rows.map((r) => r.employerName);
    expect(await shown({ q: "marlow" })).toEqual(["Marlowe Labs"]);
    expect(await shown({ letter: "M" })).toEqual(["Marlowe Labs"]);
    // Found by its job title, or by no search at all, the case stays and the name is masked.
    expect(await shown({ q: "scientist" })).toEqual(["Employer 1", "Marlowe Labs"]);
    expect(await shown({})).toEqual(["Employer 1", "Marlowe Labs"]);
  });

  it("keeps an employer's own cases when only their law firm is withheld", async () => {
    const { rows } = await import("../client");
    execute.mockResolvedValue(answer([{ case_number: "G-1", employer_slug: "acme", employer_name: "Acme", attorney_name: FIRM[1] }]));
    const got = await rows("SELECT * FROM perm_cases WHERE employer_slug >= ? AND employer_slug < ?", ["ac", "ad"]);
    expect(got).toMatchObject([{ employer_name: "Acme", attorney_name: "Law firm 2" }]);
  });

  it("finds no case when the ids are read first and the names after", async () => {
    const { searchCases } = await import("../cases");
    const row = { case_number: "A-1", employer_slug: CO[0], employer_name: CO[1], decision_date: "2020-01-01" };
    execute.mockImplementation(async (q: { sql: string }) =>
      /^SELECT rowid/.test(q.sql) ? answer([{ rowid: 7 }]) : /rowid IN/.test(q.sql) ? answer([row]) : answer([]));
    expect(await searchCases({ field: "employer", text: "marlow" })).toEqual([]);
  });

  it("finds no case withheld by its number whose spelling is on no list", async () => {
    const { rows } = await import("../client");
    execute.mockResolvedValue(answer([live(9, "old-pantry-co", "Old Pantry Co")]));
    const sql = "SELECT * FROM perm_live_recent WHERE employer_slug >= ? AND employer_slug < ?";
    expect(await rows(sql, ["old-pan", "old-pao"])).toEqual([]);
    execute.mockResolvedValue(answer([live(9, "old-pantry-co", "Old Pantry Co")]));
    expect(await rows("SELECT * FROM perm_live_recent WHERE is_final = ?", [0])).toMatchObject([{ employer_name: "Employer 1" }]);
  });

  it("leaves a read by a window of slugs masked, never short", async () => {
    const { rows } = await import("../client");
    execute.mockResolvedValue(answer([{ slug: CO[0], name: CO[1] }]));
    expect(await rows("SELECT slug, name FROM employer_other_index WHERE slug >= ? AND slug < ?", ["m", "q"])).toMatchObject([{ name: "Employer 1" }]);
  });
});
