import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { addFigures, figureText, trendOf, type UscisFigure } from "@/lib/uscisFigures";

/**
 * USCIS's DACA, TPS, U, T, VAWA and juvenile figures. Runs the real SQL on SQLite with the tables the loader makes, read
 * from the loader's own statements: a period restated by a later report counts once and as restated, a withheld count is
 * never a zero, and every read is a key lookup.
 */

vi.mock("server-only", () => ({}));

let db: DatabaseSync;
const reads: { sql: string; args: (string | number)[] }[] = [];
vi.mock("../client", () => ({
  rows: async (sql: string, args: (string | number)[] = []) => {
    reads.push({ sql, args });
    return db.prepare(sql).all(...args);
  },
}));

const LOADER = readFileSync(join(process.cwd(), "scripts/ingest_uscis_quarterly.py"), "utf8");
const DDL = ["uscis_quarterly_figures", "uscis_figure_periods"].map(
  (t) => new RegExp(`CREATE TABLE IF NOT EXISTS ${t} \\([\\s\\S]*?(?=""")`).exec(LOADER)![0],
);

type Row = [family: string, fy: number, quarter: number, breakdown: string, item: string, span: string, period: string, measure: string,
  value: number | null, withheld?: string];

function add(...list: Row[]) {
  const figure = db.prepare("INSERT INTO uscis_quarterly_figures VALUES (?,?,?,?,?,?,'',?,?,?,?,?,'f.xlsx')");
  const ends = ["", "12-31", "03-31", "06-30", "09-30"];
  for (const [family, fy, q, breakdown, item, span, period, measure, value, withheld = ""] of list)
    figure.run(family, fy, q, `${q === 1 ? fy - 1 : fy}-${ends[q]}`, breakdown, item, span, period, measure, value, withheld);
  db.exec(`DELETE FROM uscis_figure_periods; INSERT INTO uscis_figure_periods
    SELECT family, breakdown, period, MAX(fy * 10 + quarter) / 10, MAX(fy * 10 + quarter) % 10
      FROM uscis_quarterly_figures GROUP BY family, breakdown, period`);
}

const valueOf = (f: UscisFigure) => (f.kind === "counted" ? f.value : f.mark);

let read: typeof import("../uscisFigures");
beforeEach(async () => {
  vi.resetModules();
  reads.length = 0;
  db = new DatabaseSync(":memory:");
  for (const sql of DDL) db.exec(sql);
  read = await import("../uscisFigures");
});

const VAWA: Row[] = [
  ["vawa", 2026, 1, "petitions", "all", "quarter", "2026Q1", "received", 12496],
  ["vawa", 2026, 1, "petitions", "all", "year_to_date", "2026", "received", 12496],
  ["vawa", 2026, 2, "petitions", "all", "quarter", "2026Q1", "received", 18518],
  ["vawa", 2026, 2, "petitions", "all", "quarter", "2026Q2", "received", 16316],
  ["vawa", 2026, 2, "petitions", "all", "year_to_date", "2026", "received", 34834],
  ["vawa", 2026, 2, "petitions", "parent", "fiscal_year", "2010", "received", null, "NA"],
];

describe("USCIS's quarterly figures", () => {
  it("gives each period once, as the newest report printed it", async () => {
    add(...VAWA);
    const got = await read.getHumanitarianPetitions("vawa");
    expect(got!.report).toMatchObject({ fy: 2026, quarter: 2, quarterEnd: "2026-03-31" });
    expect(got!.petitions.filter((f) => f.item === "all").map((f) => [f.period, f.span, valueOf(f)])).toEqual([
      ["2026", "year_to_date", 34834], ["2026Q1", "quarter", 18518], ["2026Q2", "quarter", 16316],
    ]);
  });

  it("flags petitions received that were printed once, and a trend leaves them out", async () => {
    add(
      ...VAWA,
      // A year's fourth quarter is never printed again, and the year's total keeps it.
      ["vawa", 2025, 4, "petitions", "all", "quarter", "2025Q4", "received", 3367],
      ["vawa", 2026, 2, "petitions", "all", "fiscal_year", "2025", "received", 58592],
      ["vawa", 2026, 2, "petitions", "all", "fiscal_year", "2023", "received", 50000],
      ["vawa", 2026, 2, "petitions", "all", "quarter", "2026Q2", "approved", 2000],
      ["sij", 2026, 2, "petitions", "all", "quarter", "2026Q2", "received", 9000],
    );
    const { petitions } = (await read.getHumanitarianPetitions("vawa"))!;
    expect(petitions.filter((f) => f.early).map((f) => [f.period, f.measure])).toEqual([
      ["2025", "received"], ["2025Q4", "received"], ["2026", "received"], ["2026Q2", "received"],
    ]);
    // Early counts stay on the line, marked; a withheld one (parents in 2010) is never a point.
    expect(trendOf(petitions).filter((f) => !f.early).map((f) => [f.period, f.measure, f.value])).toEqual([
      ["2023", "received", 50000], ["2026Q1", "received", 18518], ["2026Q2", "approved", 2000],
    ]);
    expect(trendOf(petitions).filter((f) => f.early).map((f) => f.period)).toEqual(["2025", "2025Q4", "2026", "2026Q2"]);
    expect(trendOf(petitions)).toHaveLength(petitions.filter((f) => f.kind === "counted").length);
    expect((await read.getHumanitarianPetitions("sij"))!.petitions.map((f) => f.early)).toEqual([false]);
  });

  it("keeps a withheld count as withheld, never a zero, and says when a sum is only a floor", async () => {
    add(
      ["tps", 2026, 4, "country", "Total", "quarter", "2026Q4", "received", 100],
      ["tps", 2026, 4, "country", "Haiti", "quarter", "2026Q4", "received", 90],
      ["tps", 2026, 4, "country", "Burma", "quarter", "2026Q4", "received", null, "D"],
      ["tps", 2026, 4, "country", "Nepal", "quarter", "2026Q4", "received", 0],
      ["tps", 2025, 4, "country", "Afghanistan", "quarter", "2025Q4", "received", 5000],
      ["tps", 2025, 4, "country", "Total", "quarter", "2025Q4", "received", 5000],
    );
    const { countries, history } = (await read.getTpsApplications())!;
    const of = (name: string) => countries.find((f) => f.item === name)!;
    expect(of("Burma")).toMatchObject({ kind: "withheld", mark: "D", reason: "USCIS doesn't publish a count this small" });
    expect(of("Burma")).not.toHaveProperty("value");
    expect(of("Nepal")).toMatchObject({ kind: "counted", value: 0 });
    expect([of("Burma"), of("Nepal")].map(figureText)).toEqual(["Withheld by USCIS", "0"]);
    expect(addFigures(countries)).toEqual({ atLeast: 90, exact: false, withheld: 1 });
    expect(addFigures([of("Burma")])).toBeNull();
    expect(countries.map((f) => f.item)).not.toContain("Afghanistan");
    expect(history.map((f) => [f.period, valueOf(f)])).toEqual([["2025Q4", 5000], ["2026Q4", 100]]);
  });

  it("refuses a sum that would mislead", async () => {
    add(
      ["tps", 2026, 2, "country", "Total", "quarter", "2026Q2", "received", 100],
      ["tps", 2026, 2, "country", "Haiti", "quarter", "2026Q2", "received", 90],
      ["tps", 2026, 2, "country", "Haiti", "quarter", "2026Q1", "received", 80],
      ["tps", 2026, 2, "country", "Haiti", "year_to_date", "2026", "received", 170],
      ["tps", 2026, 2, "country", "Haiti", "quarter", "2026Q1", "pending", 10],
      ["tps", 2026, 2, "country", "Haiti", "quarter", "2026Q2", "pending", 12],
    );
    const { countries, history } = (await read.getTpsApplications())!;
    const pick = (measure: string, span = "quarter") => countries.filter((f) => f.measure === measure && f.span === span);
    expect(addFigures(pick("received"))).toEqual({ atLeast: 170, exact: true, withheld: 0 });
    expect(() => addFigures([...pick("received"), ...pick("received", "year_to_date")])).toThrow(/two measures or spans/);
    expect(() => addFigures(pick("pending"))).toThrow(/two periods/);
    expect(() => addFigures([...pick("received"), ...history])).toThrow(/total beside its parts/);
    expect(addFigures([])).toBeNull();
  });

  it("splits the waiver forms and the EB-5 categories from their totals", async () => {
    add(
      ["waivers", 2026, 4, "form", "I-601", "quarter", "2026Q4", "received", 40],
      ["waivers", 2026, 4, "form", "Total", "quarter", "2026Q4", "received", 40],
      ["eb5_receipts", 2026, 4, "I-526E", "Total", "month", "2026-09", "received", 7],
    );
    db.exec(`INSERT INTO uscis_quarterly_figures SELECT family, fy, quarter, quarter_end, breakdown, 'Rural', c.column1, span, period, measure,
      c.column2, '', source_file FROM uscis_quarterly_figures, (VALUES ('Total', 7), ('India', 7)) AS c WHERE family = 'eb5_receipts'`);
    const waivers = (await read.getWaiverApplications())!;
    expect([waivers.forms, waivers.history].map((l) => l.map((f) => f.item))).toEqual([["I-601"], ["Total"]]);
    const eb5 = (await read.getEb5Receipts("I-526E"))!;
    expect([eb5.total, eb5.categories, eb5.countries].map((l) => l.map((f) => [f.item, f.item2]))).toEqual([
      [["Total", ""]], [["Rural", "Total"]], [["Rural", "India"]],
    ]);
    expect(await read.getEb5Receipts("I-526")).toBeNull();
  });

  it("can't store a withheld count with a number, or a number missing with no mark", () => {
    expect(() => add(["tps", 2026, 4, "country", "Burma", "quarter", "2026Q4", "received", 0, "D"])).toThrow(/CHECK/);
    expect(() => add(["tps", 2026, 4, "country", "Burma", "quarter", "2026Q4", "received", null])).toThrow(/CHECK/);
  });

  it("reads the newest DACA snapshot alone, with every quarter's total", async () => {
    add(
      ["daca_active", 2026, 3, "country", "Mexico", "snapshot", "2026-06-30", "active", 356000],
      ["daca_active", 2026, 4, "country", "Mexico", "snapshot", "2026-09-30", "active", 356920],
      ["daca_active", 2026, 3, "state", "Total", "snapshot", "2026-06-30", "active", 436350],
      ["daca_active", 2026, 4, "state", "Total", "snapshot", "2026-09-30", "active", 436950],
    );
    const got = await read.getDacaActive("country");
    expect(got!.asOf).toBe("2026-09-30");
    expect(got!.groups.map(valueOf)).toEqual([356920]);
    expect(got!.history.map(valueOf)).toEqual([436350, 436950]);
  });

  it("answers null before the first load, and throws when the database can't be read", async () => {
    expect(await read.getSijTiming()).toBeNull();
    db.exec("DROP TABLE uscis_figure_periods");
    expect(await read.getDacaRequests()).toBeNull();
    db.close();
    await expect(read.getDacaRequestPlaces("state")).rejects.toThrow();
  });

  it("finds every row by its key in both tables", async () => {
    await Promise.all([read.getDacaActive("state"), read.getDacaRequests(), read.getDacaRequestPlaces("country"), read.getTpsApplications(),
      read.getHumanitarianPetitions("u_visa"), read.getSijTiming(), read.getWaiverApplications(), read.getEb5Receipts("I-526")]);
    expect(reads.length).toBeGreaterThanOrEqual(10);
    for (const { sql, args } of reads) {
      const plan = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args).map((r) => String(r.detail));
      expect(plan.filter((d) => /^SCAN/.test(d))).toEqual([]);
      expect(plan.some((d) => /^SEARCH f .*family=\? AND fy=\? AND quarter=\? AND breakdown=\? AND period=\?/.test(d))).toBe(true);
    }
  });
});
