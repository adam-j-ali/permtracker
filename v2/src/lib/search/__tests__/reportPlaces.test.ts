import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

import { chipsOf } from "../address";
import { caseOf } from "../caseOf";
import { searchCases, type Reader } from "../engine";
import { countsOnly, tablesFor } from "../plan";
import { EMPTY_QUERY, parseSearch, searchToParams, type SearchQuery } from "../query";
import { REPORT_PLACES_ON } from "../reportPlaces";
import { LCA_ROWS, makeIndex, RECEIPT_ROWS, ROWS, type Row } from "./fixture";

const report = (n: number, over: Partial<Row>): Row => ({
  program: "report", case_number: `report:${n}`, status_group: "waiting", filed_on: `2026-0${n}-01`, sources: "report", ...over,
});
const db = new DatabaseSync(":memory:");
makeIndex(db, [
  {
    table: "case_search",
    rows: [
      ...ROWS,
      report(1, { office: "San Jose, California", center: "NSC", premium: "yes" }),
      report(2, { office: "San Francisco, California", premium: "no" }),
      report(3, { post: "Mumbai" }),
    ],
  },
  { table: "uscis_receipts", rows: RECEIPT_ROWS },
  { table: "lca_search", rows: LCA_ROWS },
]);
const read: Reader = async (sql, args) => db.prepare(sql).all(...(args as never[])) as never;
const found = async (over: Partial<SearchQuery>) => {
  const got = await searchCases({ ...EMPTY_QUERY, ...over }, read);
  expect(got.total).toBe(got.rows.length);
  return got.rows.map((r) => r.case_number);
};

describe("a report's place, center and premium", () => {
  it("finds every report at an office or a consulate, by any part of the name, whatever its capitals", async () => {
    expect(await found({ place: "san jose" })).toEqual(["report:1"]);
    expect(await found({ place: "California San" })).toEqual(["report:2", "report:1"]);
    expect(await found({ place: "mumbai" })).toEqual(["report:3"]);
    expect(await found({ place: "100%" })).toEqual([]);
    expect(await found({ i140Centers: ["NSC"] })).toEqual(["report:1"]);
    expect(await found({ premium: ["no"] })).toEqual(["report:2"]);
    expect(await found({ place: "san", premium: ["yes"], filedFrom: "2026-01-01" })).toEqual(["report:1"]);
  });

  it("reads people's reports alone, and says why another program has none", async () => {
    expect(tablesFor({ ...EMPTY_QUERY, place: "mumbai" })).toEqual(["case_search"]);
    expect(countsOnly({ ...EMPTY_QUERY, place: "mumbai" })).toBe(false);
    for (const p of ["perm", "lca", "uscis"] as const) {
      const got = await searchCases({ ...EMPTY_QUERY, programs: [p], place: "san jose" }, read);
      expect([got.total, got.refused.some((r) => r.includes("reported"))]).toEqual([0, true]);
    }
  });

  it("names the place on its row, and takes each filter off by its own chip", async () => {
    const [row] = (await searchCases({ ...EMPTY_QUERY, place: "mumbai" }, read)).rows;
    expect(caseOf(row!)).toMatchObject({ place: "Mumbai", premium: null });
    const chips = chipsOf({ ...EMPTY_QUERY, place: "Mumbai", i140Centers: ["TSC"], premium: ["yes"] }, {});
    expect(chips.map((c) => c.label)).toEqual(["Reported at: Mumbai", "I-140 at the Texas Service Center", "Premium processing"]);
    expect(chips[0]!.without.place).toBeNull();
  });

  it("isn't read from an address until the server's columns are there", () => {
    const q = parseSearch(new URLSearchParams("place=San Jose, California&i140_center=nsc&premium=yes")).query;
    expect([q.place, q.i140Centers, q.premium]).toEqual(REPORT_PLACES_ON ? ["San Jose, California", ["NSC"], ["yes"]] : [null, [], []]);
    expect(searchToParams({ ...EMPTY_QUERY, place: "Mumbai", i140Centers: ["TSC"], premium: ["no"] }).toString()).toBe("place=Mumbai&i140_center=TSC&premium=no");
  });
});
