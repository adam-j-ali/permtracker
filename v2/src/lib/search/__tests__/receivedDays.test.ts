import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

import { searchCases, type Reader } from "../engine";
import { sortsFor } from "../plan";
import { EMPTY_QUERY, parseSearch } from "../query";
import { RECEIVED_DAYS_ON } from "../receivedDays";
import { LCA_ROWS, makeIndex, makeSortIndexes, RECEIPT_ROWS, ROWS } from "./fixture";

const db = new DatabaseSync(":memory:");
makeIndex(db, [
  { table: "case_search", rows: ROWS },
  { table: "uscis_search", rows: RECEIPT_ROWS },
  { table: "lca_search", rows: LCA_ROWS },
]);
makeSortIndexes(db, "uscis_search");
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

  it("isn't read from an address or offered until the server's column is there", () => {
    const { query } = parseSearch(new URLSearchParams("programs=uscis&received_day=2026-04-09&sort=received-desc"));
    expect([query.receivedDayFrom !== null, query.sort === "received-desc", sortsFor(query).includes("received-asc")]).toEqual([RECEIVED_DAYS_ON, RECEIVED_DAYS_ON, RECEIVED_DAYS_ON]);
  });
});
