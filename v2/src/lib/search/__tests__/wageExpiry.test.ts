import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { calculatePWDExpiration } from "@convex/lib/perm";
import { dayFromNumber, dayNumber } from "@convex/lib/time";
import { chipsOf } from "../address";
import { caseOf } from "../caseOf";
import { facetsOf, searchCases, seriesOf, type Reader, type SearchRow } from "../engine";
import { EMPTY_QUERY, parseSearch, searchToParams, type SearchQuery } from "../query";
import { decidedDaysFor, wageExpiresOn } from "../wageExpiry";
import { LCA_ROWS, makeIndex, ROWS, type Row } from "./fixture";

/** Wage requests around the rule's edges, one our check saw decided before DOL published it, and two with no wage. */
const wage = (n: number, status: string, status_group: string, decided_on: string | null, over: Partial<Row> = {}): Row => ({
  program: "pwd", case_number: `P-100-26001-00000${n}`, status, status_group, filed_on: "2026-01-02", decided_on, employer: "Acme Corp", employer_slug: "acme-corp", sources: "file", ...over,
});
const WAGES: Row[] = [
  wage(1, "DETERMINATION ISSUED", "approved", "2026-04-01"), // June 30, 2026
  wage(2, "DETERMINATION ISSUED", "approved", "2026-04-02"), // July 1, 2026
  wage(3, "REDETERMINATION MODIFIED", "approved", "2026-06-30"), // September 28, 2026
  wage(4, "DETERMINATION ISSUED", "approved", "2026-07-01"), // June 30, 2027
  wage(5, "DETERMINATION ISSUED", "approved", "2026-07-02", { decided_seen: 1, sources: "live" }),
  wage(6, "WITHDRAWN", "withdrawn", "2026-07-02"),
  wage(7, "IN PROCESS", "waiting", null),
];

let main: DatabaseSync;
let lca: DatabaseSync;
beforeAll(() => {
  main = new DatabaseSync(":memory:");
  lca = new DatabaseSync(":memory:");
  makeIndex(main, [{ table: "case_search", rows: [...ROWS, ...WAGES] }]);
  makeIndex(lca, [{ table: "lca_search", rows: LCA_ROWS }]);
});
afterAll(() => {
  main.close();
  lca.close();
});
const read: Reader = async (sql, args, table) => (table === "lca_search" ? lca : main).prepare(sql).all(...args) as Record<string, unknown>[];
const q = (over: Partial<SearchQuery>): SearchQuery => ({ ...EMPTY_QUERY, ...over });
const found = async (over: Partial<SearchQuery>) => (await searchCases(q(over), read)).rows.map((r) => Number(r.case_number.slice(-1))).sort();

describe("expiry days as decision days", () => {
  it("finds exactly the determinations that expire in the range, for every day of three years", () => {
    const days = Array.from({ length: 1100 }, (_, i) => dayFromNumber(dayNumber("2024-01-01") + i));
    for (const [from, to] of [["2025-06-30", "2025-06-30"], ["2025-07-01", "2025-07-01"], ["2025-06-01", "2025-09-28"], ["2025-10-01", "2026-06-29"], ["2026-06-30", null], [null, "2025-09-27"]] as const) {
      const range = decidedDaysFor(from, to);
      for (const d of days) {
        const expires = calculatePWDExpiration(d);
        const wanted = (!from || expires >= from) && (!to || expires <= to);
        expect((!range.from || d >= range.from) && (!range.to || d <= range.to), `${d} in ${from} to ${to}`).toBe(wanted);
      }
    }
  });
});

describe("a search by the day a wage expires", () => {
  it("lists the issued wages that expire then, with either end alone or both", async () => {
    expect(await found({ expiresFrom: "2026-06-30", expiresTo: "2026-06-30" })).toEqual([1]);
    expect(await found({ expiresFrom: "2026-07-01", expiresTo: "2026-09-28" })).toEqual([2, 3]);
    expect(await found({ expiresFrom: "2026-09-29" })).toEqual([4]);
    expect(await found({ expiresTo: "2026-07-01" })).toEqual([1, 2]);
    expect(await found({ expiresFrom: "2026-10-01", expiresTo: "2026-12-31" })).toEqual([]);
  });

  it("works with the other filters, and says when they can't hold a wage", async () => {
    expect(await found({ expiresTo: "2027-06-30", decidedFrom: "2026-06-01", employers: ["acme-corp"] })).toEqual([3, 4]);
    expect(await found({ expiresTo: "2027-06-30", statuses: ["REDETERMINATION MODIFIED"] })).toEqual([3]);
    for (const over of [{ programs: ["perm" as const] }, { groups: ["waiting" as const] }, { statuses: ["WITHDRAWN"] }]) {
      const got = await searchCases(q({ expiresFrom: "2026-01-01", ...over }), read);
      expect(got.total).toBe(0);
      expect(got.refused.join(" ")).toContain("Only a wage DOL issued");
    }
  });

  it("counts the same cases in its chips and its bars", async () => {
    const asked = q({ expiresFrom: "2026-06-30" });
    expect(await facetsOf(asked, "status_group", read)).toEqual([{ value: "approved", n: 4 }]);
    const bars = await seriesOf(asked, "month", "decided", read, "2026-12-24");
    expect(bars.reduce((n, p) => n + p.total, 0)).toBe(4);
  });

  it("is kept in the address and shown as a filter that comes off", () => {
    const asked = parseSearch(new URLSearchParams("programs=pwd&expires=2027-06")).query;
    expect(asked).toMatchObject({ expiresFrom: "2027-06-01", expiresTo: "2027-06-30" });
    expect(searchToParams(asked).toString()).toBe("programs=pwd&expires=2027-06");
    const chip = chipsOf(asked, {}).find((c) => c.id === "expires")!;
    expect(chip.label).toBe("Wage expires in Jun 2027");
    expect(chip.without).toMatchObject({ expiresFrom: null, expiresTo: null });
  });
});

describe("a row's expiry day", () => {
  it("is the rule's, only for an issued wage whose decision day is DOL's own", async () => {
    const rows = (await searchCases(q({ programs: ["pwd"], sort: "case-asc" }), read)).rows as SearchRow[];
    const by = Object.fromEntries(rows.filter((r) => r.case_number.startsWith("P-100-26001")).map((r) => [r.case_number.slice(-1), caseOf(r).expiresOn]));
    expect(by).toEqual({ 1: "2026-06-30", 2: "2026-07-01", 3: "2026-09-28", 4: "2027-06-30", 5: null, 6: null, 7: null });
    expect(wageExpiresOn({ program: "perm", status: "DETERMINATION ISSUED", decided_on: "2026-07-01", decided_seen: 0 })).toBeNull();
  });
});
