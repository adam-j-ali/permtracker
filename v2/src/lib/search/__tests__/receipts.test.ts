import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { facetsOf, searchCases, seriesOf, type Reader } from "../engine";
import { planList, tablesFor } from "../plan";
import { EMPTY_QUERY, parseSearch, searchToParams, type SearchQuery } from "../query";
import { LCA_ROWS, makeIndex, RECEIPT_ROWS, ROWS } from "./fixture";

/**
 * The USCIS receipts our sample checked, in the search (Dec 9 2026): by number, form, status in USCIS's own words, the
 * service center or online prefix, the block, the month USCIS received it and the day its status last moved, any of
 * them alone or together. USCIS publishes no employer for a receipt, so a filter only DOL's cases have finds none, and
 * the search says so; a receipt's own filter finds no DOL case. Receipts are read only when picked, asked about or
 * listed: the opening search stays DOL's cases.
 */

let main: DatabaseSync;
let lca: DatabaseSync;
beforeAll(() => {
  main = new DatabaseSync(":memory:");
  lca = new DatabaseSync(":memory:");
  makeIndex(main, [
    { table: "case_search", rows: ROWS },
    { table: "uscis_receipts", rows: RECEIPT_ROWS },
  ]);
  makeIndex(lca, [{ table: "lca_search", rows: LCA_ROWS }]);
});
afterAll(() => {
  main.close();
  lca.close();
});

const read: Reader = async (sql, args, table) => (table === "lca_search" ? lca : main).prepare(sql).all(...args) as Record<string, unknown>[];
const q = (over: Partial<SearchQuery>): SearchQuery => ({ ...EMPTY_QUERY, ...over });
/** The receipts a search lists, in its order. */
async function receipts(over: Partial<SearchQuery>): Promise<string[]> {
  const got = await searchCases(q({ per: 100, ...over }), read);
  return got.rows.map((r) => r.case_number);
}
const sorted = (list: string[]) => [...list].sort();

describe("which tables a search reads", () => {
  it("reads DOL's cases alone when nothing asks for a receipt, as the opening search always has", () => {
    expect(tablesFor(q({}))).toEqual(["case_search", "lca_search"]);
    expect(tablesFor(q({ programs: ["perm"] }))).toEqual(["case_search"]);
  });

  it("reads the receipts when picked, beside the DOL programs picked with them", () => {
    expect(tablesFor(q({ programs: ["uscis"] }))).toEqual(["uscis_receipts"]);
    expect(tablesFor(q({ programs: ["perm", "lca", "uscis"] }))).toEqual(["case_search", "lca_search", "uscis_receipts"]);
  });

  it("reads the receipts alone for a filter only a receipt has, whatever else is asked", () => {
    for (const over of [{ forms: ["I-485"] }, { centers: ["EAC"] }, { blocks: ["IOE00000"] }, { receivedFrom: "2026-03" }, { movedTo: "2026-11-30" }]) {
      expect(tablesFor(q(over)), JSON.stringify(over)).toEqual(["uscis_receipts"]);
    }
  });

  it("reads the table each listed number is in, receipts included", () => {
    expect(tablesFor(q({ numbers: ["IOE0000000002", "G-100-26045-000001"] }))).toEqual(["case_search", "uscis_receipts"]);
    expect(tablesFor(q({ numbers: ["EAC5590000001"] }))).toEqual(["uscis_receipts"]);
  });
});

describe("each of a receipt's filters alone", () => {
  it("by its form", async () => {
    expect(sorted(await receipts({ forms: ["I-485"] }))).toEqual(["IOE0000000002", "IOE0000000003"]);
    expect(sorted(await receipts({ forms: ["I-130", "I-129"] }))).toEqual(["EAC5512300003", "EAC5590000001", "EAC5590100002"]);
  });

  it("by its status in USCIS's own words, whatever the capitals typed", async () => {
    expect(sorted(await receipts({ programs: ["uscis"], statuses: ["CASE WAS APPROVED"] }))).toEqual(["EAC5512300003", "EAC5590100002", "IOE0000000002"]);
    const read = parseSearch(new URLSearchParams("programs=uscis&status=case was denied")).query;
    expect(await receipts(read)).toEqual(["EAC5590000001"]);
  });

  it("by its status group", async () => {
    expect(sorted(await receipts({ programs: ["uscis"], groups: ["waiting"] }))).toEqual(["IOE0000000001", "IOE0000000003", "LIN5590000007"]);
  });

  it("by its service center or online prefix", async () => {
    expect(sorted(await receipts({ centers: ["EAC"] }))).toEqual(["EAC5512300003", "EAC5590000001", "EAC5590100002"]);
    expect(sorted(await receipts({ centers: ["LIN", "IOE"] }))).toEqual(["IOE0000000001", "IOE0000000002", "IOE0000000003", "LIN5590000007"]);
  });

  it("by its block", async () => {
    expect(sorted(await receipts({ blocks: ["IOE00000"] }))).toEqual(["IOE0000000001", "IOE0000000002", "IOE0000000003"]);
    expect(await receipts({ blocks: ["EAC559000"] })).toEqual(["EAC5590000001"]);
    expect(await receipts({ blocks: ["EAC55123"] })).toEqual(["EAC5512300003"]);
  });

  it("by the months USCIS received it, both ends whole months", async () => {
    expect(sorted(await receipts({ receivedFrom: "2026-03", receivedTo: "2026-03" }))).toEqual(["IOE0000000002", "IOE0000000003"]);
    expect(sorted(await receipts({ receivedTo: "2025-12" }))).toEqual(["EAC5512300003", "EAC5590000001", "EAC5590100002"]);
    // A filing range reads as the months it touches: mid-March to April holds March's and April's receipts.
    expect(sorted(await receipts({ programs: ["uscis"], filedFrom: "2026-03-15", filedTo: "2026-04-02" }))).toEqual([
      "IOE0000000001",
      "IOE0000000002",
      "IOE0000000003",
    ]);
  });

  it("by the days its status last moved, never a receipt the sample saw no move for", async () => {
    expect(sorted(await receipts({ movedFrom: "2026-06-01", movedTo: "2026-11-30" }))).toEqual(["EAC5590000001", "IOE0000000002", "IOE0000000003"]);
    expect(await receipts({ movedFrom: "2026-11-20", movedTo: "2026-11-20" })).toEqual(["IOE0000000002"]);
  });

  it("by its number, alone or in a list with DOL's case numbers", async () => {
    const got = await searchCases(q({ numbers: ["IOE0000000002", "G-100-26045-000001", "IOE0000000099"] }), read);
    expect(sorted(got.rows.map((r) => r.case_number))).toEqual(["G-100-26045-000001", "IOE0000000002"]);
    expect(got.refused).toEqual(["IOE0000000099 isn't among the cases this search holds, so it isn't listed"]);
  });
});

describe("a receipt's filters together", () => {
  it("narrow each other: a form in a center, received in a month, moved in a window, in a status group", async () => {
    expect(await receipts({ forms: ["I-130"], centers: ["EAC"], groups: ["denied"] })).toEqual(["EAC5590000001"]);
    expect(await receipts({ forms: ["I-485"], receivedFrom: "2026-03", receivedTo: "2026-03", movedFrom: "2026-11-01" })).toEqual(["IOE0000000002"]);
    expect(await receipts({ blocks: ["IOE00000"], statuses: ["REQUEST FOR ADDITIONAL EVIDENCE WAS SENT"] })).toEqual(["IOE0000000003"]);
    expect(await receipts({ centers: ["EAC"], receivedFrom: "2025-06", decidedFrom: "2026-01-01" })).toEqual(["EAC5590000001"]);
  });

  it("sort by any of their columns while filtered", async () => {
    expect(await receipts({ centers: ["EAC", "IOE"], sort: "moved-desc" })).toEqual([
      "IOE0000000002",
      "IOE0000000003",
      "EAC5590000001",
      "EAC5512300003",
      "IOE0000000001",
      "EAC5590100002",
    ]);
    expect(await receipts({ forms: ["I-485", "I-765"], sort: "case-desc" })).toEqual(["IOE0000000003", "IOE0000000002", "IOE0000000001"]);
  });
});

describe("what a receipt has and a DOL case doesn't, and the other way round", () => {
  it("finds no receipt for a filter only DOL's cases have, and says why", async () => {
    for (const over of [{ employers: ["acme-corp"] }, { states: ["CA"] }, { wageMin: 1 }, { text: "acme" }, { firms: ["fragomen"] }]) {
      const got = await searchCases(q({ programs: ["uscis"], ...over }), read);
      expect(got.total, JSON.stringify(over)).toBe(0);
      expect(got.refused.join(" "), JSON.stringify(over)).toMatch(/USCIS publishes no employer/);
    }
  });

  it("finds no DOL case for a receipt's own filter when both are picked, and says why", async () => {
    const got = await searchCases(q({ programs: ["perm", "uscis"], forms: ["I-485"] }), read);
    expect(got.rows.map((r) => r.case_number).sort()).toEqual(["IOE0000000002", "IOE0000000003"]);
    expect(got.refused.join(" ")).toMatch(/a USCIS receipt's, so no DOL case is listed/);
  });

  it("never invents an employer: a receipt's row carries none", async () => {
    const got = await searchCases(q({ programs: ["uscis"] }), read);
    for (const r of got.rows) expect(r.employer ?? null).toBeNull();
  });
});

describe("a receipts' counts and bars", () => {
  it("counts by form, center, USCIS's words and status group, each within the other filters", async () => {
    expect(await facetsOf(q({ programs: ["uscis"] }), "form", read)).toEqual([
      { value: "I-130", n: 2 },
      { value: "I-485", n: 2 },
      { value: "I-129", n: 1 },
      { value: "I-765", n: 1 },
    ]);
    expect(await facetsOf(q({ programs: ["uscis"], forms: ["I-130"] }), "center", read)).toEqual([{ value: "EAC", n: 2 }]);
    expect(await facetsOf(q({ programs: ["uscis"], centers: ["IOE"] }), "status", read)).toEqual([
      { value: "CASE WAS APPROVED", n: 1 },
      { value: "CASE WAS RECEIVED", n: 1 },
      { value: "REQUEST FOR ADDITIONAL EVIDENCE WAS SENT", n: 1 },
    ]);
    expect(await facetsOf(q({ programs: ["uscis"] }), "status_group", read)).toEqual([
      { value: "approved", n: 3 },
      { value: "waiting", n: 3 },
      { value: "denied", n: 1 },
    ]);
    // The program chips leave the program pick out, as every chip leaves its own: each table's programs, counted.
    expect(await facetsOf(q({ programs: ["uscis", "perm"] }), "program", read)).toEqual([
      { value: "uscis", n: 7 },
      { value: "perm", n: 6 },
      { value: "h2a", n: 1 },
      { value: "pwd", n: 1 },
      { value: "report", n: 1 },
    ]);
  });

  it("gives DOL's own counts nothing from a receipt's field, and a receipt nothing from DOL's, asking no database", async () => {
    const seen: string[] = [];
    const counting: Reader = async (sql, args, table) => {
      seen.push(sql);
      return read(sql, args, table);
    };
    expect(await facetsOf(q({ programs: ["perm"] }), "form", counting)).toEqual([]);
    expect(await facetsOf(q({ programs: ["uscis"] }), "state", counting)).toEqual([]);
    expect(seen).toEqual([]);
  });

  it("draws the bars by the month USCIS received each receipt", async () => {
    const points = await seriesOf(q({ programs: ["uscis"], receivedFrom: "2026-02", receivedTo: "2026-04" }), "month", "filed", read, "2026-12-01");
    expect(points.map((p) => [p.label, p.total])).toEqual([
      ["Feb 2026", 0],
      ["Mar 2026", 2],
      ["Apr 2026", 1],
    ]);
  });
});

describe("a receipt's filters in the address", () => {
  const p = (s: string) => new URLSearchParams(s);

  it("reads each one and writes the shortest address back", () => {
    const { query, refused } = parseSearch(p("form=i-485,I-765&center=eac&block=IOE00000&received=2026-03&moved_from=2026-11-01&moved_to=2026-11-30"));
    expect(refused).toEqual([]);
    expect(query).toMatchObject({
      forms: ["I-485", "I-765"],
      centers: ["EAC"],
      blocks: ["IOE00000"],
      receivedFrom: "2026-03",
      receivedTo: "2026-03",
      movedFrom: "2026-11-01",
      movedTo: "2026-11-30",
    });
    expect(searchToParams(query).toString()).toBe("form=I-485%2CI-765&center=EAC&block=IOE00000&received=2026-03&moved=2026-11");
    expect(parseSearch(searchToParams(query)).query).toEqual(query);
  });

  it("reads a year or a day as its months, and a backwards range the right way round", () => {
    expect(parseSearch(p("received_from=2025&received_to=2026-02-14")).query).toMatchObject({ receivedFrom: "2025-01", receivedTo: "2026-02" });
    expect(parseSearch(p("received_from=2027&received_to=2025")).query).toMatchObject({ receivedFrom: "2025-01", receivedTo: "2027-12" });
    expect(parseSearch(p("block=ioe-0000-000-012")).query.blocks).toEqual(["IOE00000"]);
  });

  it("names what it can't read, and searches the rest", () => {
    const { query, refused } = parseSearch(p("form=hello&center=EA&block=XYZ12&received=2026-13&moved_from=tuesday&form=I-140"));
    expect(query.forms).toEqual(["I-140"]);
    expect(query.centers).toEqual([]);
    expect(refused).toEqual([
      `"hello" isn't a USCIS form (like I-485)`,
      `"EA" isn't a receipt's three letters (like IOE or EAC)`,
      `"XYZ12" isn't a receipt block (like IOE09366 or EAC359021)`,
      `"2026-13" isn't a month USCIS received a case (like 2026-04)`,
      `"2026-13" isn't a month USCIS received a case (like 2026-04)`,
      `"tuesday" isn't a move date (a year, a month like 2026-04, or a day like 2026-04-15)`,
    ]);
  });

  it("keeps the opening search's lists of receipts by planList's count, never a words count", () => {
    expect(planList(q({ programs: ["uscis"], groups: ["approved"] }), "uscis_receipts").countSql).toMatch(/uscis_receipts_counts/);
    expect(planList(q({ programs: ["uscis"], centers: ["EAC"] }), "uscis_receipts").countSql).toMatch(/uscis_receipts_counts/);
    expect(planList(q({ programs: ["uscis"], blocks: ["EAC2612"] }), "uscis_receipts").countSql).toMatch(/^SELECT COUNT\(\*\) AS n FROM uscis_receipts /);
  });
});
