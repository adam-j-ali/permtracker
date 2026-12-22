import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { addFigures, figureText, receiptsMayRise } from "@/lib/uscisFigures";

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
    expect(got!.petitions.filter((f) => f.item === "all").map((f) => [f.period, f.span, f.value])).toEqual([
      ["2026", "year_to_date", 34834], ["2026Q1", "quarter", 18518], ["2026Q2", "quarter", 16316],
    ]);
  });

  it("marks petitions received that USCIS hasn't printed twice", async () => {
    add(...VAWA);
    const { petitions } = (await read.getHumanitarianPetitions("vawa"))!;
    expect(petitions.filter((f) => receiptsMayRise("vawa", f)).map((f) => f.period)).toEqual(["2026", "2026Q2"]);
    expect(petitions.some((f) => receiptsMayRise("sij", f))).toBe(false);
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
    expect(of("Burma")).toMatchObject({ value: null, withheld: "D" });
    expect(of("Nepal")).toMatchObject({ value: 0, withheld: null });
    expect([of("Burma"), of("Nepal")].map(figureText)).toEqual(["Withheld by USCIS", "0"]);
    expect(addFigures(countries)).toEqual({ atLeast: 90, exact: false, withheld: 1 });
    expect(addFigures([of("Burma")])).toBeNull();
    expect(countries.map((f) => f.item)).not.toContain("Afghanistan");
    expect(history.map((f) => [f.period, f.value])).toEqual([["2025Q4", 5000], ["2026Q4", 100]]);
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
    expect(got!.groups.map((f) => f.value)).toEqual([356920]);
    expect(got!.history.map((f) => f.value)).toEqual([436350, 436950]);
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
      read.getHumanitarianPetitions("u_visa"), read.getSijTiming()]);
    expect(reads.length).toBeGreaterThanOrEqual(10);
    for (const { sql, args } of reads) {
      const plan = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args).map((r) => String(r.detail));
      expect(plan.filter((d) => /^SCAN/.test(d))).toEqual([]);
      expect(plan.some((d) => /^SEARCH f .*family=\? AND fy=\? AND quarter=\? AND breakdown=\? AND period=\?/.test(d))).toBe(true);
    }
  });
});
