import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

import { searchCases, type Reader } from "../engine";
import { planList, planSeries, sortsFor } from "../plan";
import { EMPTY_QUERY, parseSearch } from "../query";
import { RECEIVED_DAYS_ON } from "../receivedDays";
import { LCA_ROWS, makeIndex, makeSortIndexes, RECEIPT_ROWS, ROWS } from "./fixture";

const db = new DatabaseSync(":memory:");
makeIndex(db, [
  { table: "case_search", rows: ROWS },
  { table: "uscis_receipts", rows: RECEIPT_ROWS },
  { table: "lca_search", rows: LCA_ROWS },
]);
makeSortIndexes(db, "uscis_receipts");
const read: Reader = async (sql, args) => db.prepare(sql).all(...(args as never[])) as never;

describe("the day USCIS received a case", () => {
  it("filters and sorts by the exact day, a receipt without one never matching and listed last", async () => {
    const q = { ...EMPTY_QUERY, programs: ["uscis" as const] };
    const spring = await searchCases({ ...q, receivedDayFrom: "2026-03-19", receivedDayTo: "2026-04-30" }, read);
    expect(spring.rows.map((r) => r.case_number)).toEqual(["IOE0000000001"]);
    const oldest = await searchCases({ ...q, sort: "received-asc" }, read);
    expect(oldest.rows.slice(0, 2).map((r) => r.case_number)).toEqual(["IOE0000000002", "IOE0000000001"]);
    expect(oldest.total).toBe(RECEIPT_ROWS.length);
  });

  it.each([
    ["received", { receivedDayFrom: "2026-03-01", receivedDayTo: "2026-04-30" }],
    ["decided", { decidedFrom: "2026-03-01", decidedTo: "2026-04-30", sort: "decided-desc" as const }],
    ["moved", { movedFrom: "2026-03-01", movedTo: "2026-04-30", sort: "moved-desc" as const }],
  ])("reads a range of the day a receipt was %s through that day's own index, the form tested on what it holds", (column, range) => {
    const q = { ...EMPTY_QUERY, programs: ["uscis" as const], forms: ["I-130"], groups: ["approved" as const], ...range };
    for (const walk of [false, true]) {
      const plan = planList(q, "uscis_receipts", false, false, false, walk);
      for (const [sql, args] of [[plan.countSql, plan.countArgs], [plan.sql, plan.args]] as const) {
        const steps = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(args as never[])).map((r) => String(r.detail));
        // The receipts are found on the day's index, and only the page's own are then read, by their numbers.
        const receipts = steps.filter((s) => /^(?:SEARCH|SCAN) p\b/.test(s));
        expect(receipts.filter((s) => !/PRIMARY KEY \(number=\?\)/.test(s))).toEqual([expect.stringMatching(new RegExp(`COVERING INDEX uscis_receipts_${column} \\(${column}>\\? AND ${column}<\\?\\)`))]);
        // The form's number, and the words of the page's receipts, are each looked up by key.
        for (const step of steps.filter((s) => s.includes("uscis_receipts_words"))) expect(step).toMatch(/^SEARCH uscis_receipts_words USING/);
      }
    }
  });

  it("charts the receipts decided or moved in a range by the month they were received, opening none", () => {
    for (const range of [{ decidedFrom: "2026-01-01", decidedTo: "2026-12-31" }, { movedFrom: "2026-01-01", movedTo: "2026-12-31" }]) {
      const { sql, args } = planSeries({ ...EMPTY_QUERY, programs: ["uscis"], ...range }, "month", "filed", "uscis_receipts");
      const steps = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(args as never[])).map((r) => String(r.detail));
      expect(steps.filter((s) => /^(?:SEARCH|SCAN) p\b/.test(s))).toEqual([expect.stringMatching(/COVERING INDEX uscis_receipts_(decided|moved)/)]);
    }
  });

  it.each([
    [{ receivedDayFrom: "2026-01-01", receivedDayTo: "2026-12-31" }],
    [{ decidedFrom: "2026-01-01", decidedTo: "2026-12-31" }],
    [{ movedFrom: "2026-01-01", movedTo: "2026-12-31" }],
  ])("keeps the same receipts in another column's order, walked or fetched: %o", (range) => {
    const q = { ...EMPTY_QUERY, programs: ["uscis" as const], ...range };
    for (const sort of ["status-asc", "form-asc", "moved-desc", "decided-desc", "received-asc", "filed-desc"] as const) {
      const [fetched, walked] = [false, true].map((walk) => {
        const plan = planList({ ...q, sort }, "uscis_receipts", false, false, false, walk);
        return db.prepare(plan.sql).all(...(plan.args as never[])).map((r) => r.case_number);
      });
      expect(fetched!.length).toBeGreaterThan(1);
      expect(walked).toEqual(fetched);
    }
  });

  it("isn't read from an address or offered until the server's column is there", () => {
    const { query } = parseSearch(new URLSearchParams("programs=uscis&received_day=2026-04-09&sort=received-desc"));
    expect([query.receivedDayFrom !== null, query.sort === "received-desc", sortsFor(query).includes("received-asc")]).toEqual([RECEIVED_DAYS_ON, RECEIVED_DAYS_ON, RECEIVED_DAYS_ON]);
  });
});
