import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";

import { caseCsv, caseEnding, caseFacts, courtCases, type CaseReader, type CourtCase } from "@/lib/search/courtCases";
import { courtValueLabel, markShared, type CourtName, type NameDim } from "@/lib/search/courts";
import { parseSearch, searchToParams } from "@/lib/search/query";

import { COUNT_NAMES } from "./courtsFixture";
import { CASES_AS_OF, makeCaseFile } from "./courtCasesFixture";

/** Court cases one by one: which rows an address lists and in what order, what needs narrowing first, and the words. */

const db = new DatabaseSync(":memory:");
makeCaseFile(db);
afterAll(() => db.close());

const names: CourtName[] = markShared(COUNT_NAMES.map(([dim, code, name]) => ({ dim: dim as NameDim, code, name })));
const read: CaseReader = async (sql, args) => db.prepare(sql).all(...(args as never[])) as Record<string, unknown>[];

async function ask(address: string) {
  const { query, refused } = parseSearch(new URLSearchParams(address));
  const answer = await courtCases(query.court, query.text, names, query.page, query.per, read);
  return { ...answer, refused: [...refused, ...answer.refused] };
}
const ids = async (address: string) => (await ask(address)).rows.map((r) => r.id);

describe("the cases an address lists", () => {
  it("reads one court's decided cases newest first, each value as EOIR's code and each day as a day", async () => {
    const a = await ask("court_cases=decided&court=ATL");
    expect(a.rows.map((r) => r.decided)).toEqual(["2026-09-30", "2025-10-01", "2025-09-30"]);
    expect(a.total).toBe(3);
    expect(a.file).toEqual({ asOf: CASES_AS_OF, firstFy: 2025, lastFy: 2026 });
    expect(a.rows[2]).toEqual({
      id: 1, decided: "2025-09-30", hearing: "2025-09-30", received: "2020-01-10", court: "ATL", judge: "J1", nationality: "MX", custody: "N",
      case_type: "RMV", represented: false, outcome: "removal", absentia: true, decision: "RMV X", eoirWords: "Remove",
    });
  });

  it("holds every filter the counts have, together", async () => {
    expect(await ids("court_cases=decided&nationality=HO&court_outcome=removal")).toEqual([5, 3]);
    expect(await ids("court_cases=decided&nationality=HO&represented=no")).toEqual([3]);
    expect(await ids("court_cases=decided&court=ATL&in_absentia=yes")).toEqual([1]);
    expect(await ids("court_cases=decided&court=MIA&judge=-")).toEqual([4]);
    expect(await ids("court_cases=decided&q=garcia%20honduras")).toEqual([5, 3]);
    expect(await ids("court_cases=decided&judge=~smith&custody=D")).toEqual([]);
  });

  it("takes a fiscal year from October 1 to September 30, and a range by its own days", async () => {
    expect(await ids("court_cases=decided&court_fy=2025")).toEqual([1]);
    expect(await ids("court_cases=decided&court_fy=2026")).toEqual([5, 4, 3, 2]);
    expect(await ids("court_days=2026-03")).toEqual([4, 3]);
    expect(await ids("court_cases=decided&court_days_from=2025-10-01&court_days_to=2026-03-01")).toEqual([2]);
    expect(await ids("court_cases=decided&court_fy=2025&court_days=2026-03")).toEqual([]);
    expect(await ids("court_cases=decided&court_days_from=2026-10-01")).toEqual([]);
  });

  it("lists waiting cases from the soonest hearing, the ones already past after, the ones with no day last", async () => {
    expect(await ids("court_cases=waiting&court=MIA")).toEqual([1, 3, 5]);
    expect(await ids("court_cases=waiting&court=MIA&case_sort=hearing-desc")).toEqual([1, 3, 5]);
    expect(await ids("court_cases=waiting&court=ATL&case_sort=hearing-desc")).toEqual([2, 4]);
    // A range across the file's own date takes the days on both sides of it, and none between their row numbers.
    expect(await ids("court_cases=waiting&court_days_from=2026-11-01&court_days_to=2026-12-31")).toEqual([1, 3]);
  });

  it("sorts by any column, what isn't recorded last either way", async () => {
    expect(await ids("court_cases=decided&court_fy=2026&case_sort=judge-asc")).toEqual([5, 3, 2, 4]);
    expect(await ids("court_cases=decided&court_fy=2026&case_sort=judge-desc")).toEqual([2, 5, 3, 4]);
    expect(await ids("court_cases=decided&court_fy=2026&case_sort=received-asc")).toEqual([5, 2, 3, 4]);
    expect(await ids("court_cases=decided&court_fy=2026&case_sort=received-desc")).toEqual([3, 2, 5, 4]);
    expect(await ids("court_cases=decided&court_fy=2025,2026&case_sort=decided-asc&per=2&page=2")).toEqual([3, 4]);
  });

  it("needs a court, a judge, a nationality or a range of days before it reads anything", async () => {
    for (const address of ["court_cases=decided", "court_cases=decided&court_outcome=relief&custody=D", "court_cases=decided&q=removal"]) {
      const a = await ask(address);
      expect([address, a.needs, a.rows, a.total]).toEqual([address, true, [], 0]);
    }
    expect((await ask("court_cases=decided&q=miami")).needs).toBe(false);
  });

  it("says which filters don't narrow a waiting case, and never counts them as narrowing", async () => {
    const a = await ask("court_cases=waiting&court_fy=2026&court_outcome=relief");
    expect(a.needs).toBe(true);
    expect(a.refused.join()).toMatch(/Fiscal year, Outcome: about a judge's decision/);
    expect((await ask("court_cases=waiting&court=MIA&court_outcome=relief")).total).toBe(3);
  });

  it("matches nothing, in words, when a name isn't one", async () => {
    const a = await ask("court_cases=decided&judge=~zzz");
    expect([a.total, a.needs]).toEqual([0, false]);
    expect(a.refused).toContain('No judge has "zzz" in its name');
  });
});

describe("the address", () => {
  it("reads back to the same list", () => {
    for (const address of ["programs=courts&court=MIA&court_cases=waiting&case_sort=judge-asc", "programs=courts&court_cases=decided&court_days=2026-03"]) {
      expect(searchToParams(parseSearch(new URLSearchParams(address)).query).toString()).toBe(address);
    }
  });

  it("names what it can't read and lists the rest", () => {
    const { query, refused } = parseSearch(new URLSearchParams("court_cases=waiting&case_sort=outcome-asc&court_days=soon"));
    expect(query.court.cases).toEqual({ kind: "waiting", from: null, to: null, sort: null });
    expect(refused.join(" ")).toMatch(/"soon" isn't a court date.*"outcome-asc" isn't an order court cases take/);
  });
});

describe("in words", () => {
  const row = async (address: string): Promise<CourtCase> => (await ask(address)).rows[0]!;

  it("says how each case ended and what that means for the person", async () => {
    const missed = await row("court_cases=decided&court_fy=2025");
    expect(caseEnding(missed)).toMatchObject({ label: "Removed in absentia", tint: "bad" });
    const facts = caseFacts(missed, "decided", CASES_AS_OF, "Removal");
    expect(facts[0]).toMatch(/wasn't in court/);
    expect(facts).toContain("The court received the case on January 10, 2020, 2,090 days before the decision.");
    expect(facts).toContain("The last hearing was the day of the decision.");
    expect(caseEnding(await row("court_cases=decided&court=MIA&judge=-"))).toMatchObject({ label: "Credible fear found", tint: "good" });
    expect(caseEnding({ outcome: "none", absentia: false, decision: "CFR L", eoirWords: "Lifted Detained Status" })).toEqual({ label: "Lifted detained status", tint: "flat", means: null });
  });

  it("tells a hearing ahead from the last one behind", async () => {
    const list = (await ask("court_cases=waiting&court=MIA")).rows;
    const said = list.map((r) => caseFacts(r, "waiting", CASES_AS_OF, "Removal").find((f) => /hearing/.test(f)));
    expect(said).toEqual([
      "On December 1, 2026, the day of EOIR's file, the next hearing was set for December 1, 2026.",
      "The last hearing day recorded is November 20, 2026, with none set after it.",
      "No hearing day is recorded.",
    ]);
  });

  it("writes a file with every column, codes beside names", async () => {
    const { header, row: cells } = caseCsv("decided", (dim, code) => courtValueLabel(dim, code, names.find((n) => n.dim === dim && n.code === code)?.name));
    const r = await row("court_cases=decided&court_fy=2025");
    expect(Object.fromEntries(header.map((h, i) => [h, cells(r)[i]]))).toEqual({
      Decided: "2025-09-30", Outcome: "Ordered removed", "In absentia": "yes", "Decision in EOIR's words": "Remove", "Last hearing set": "2025-09-30",
      "Court code": "ATL", Court: "Atlanta, Georgia", "Judge code": "J1", Judge: "Maria Garcia", "Nationality code": "MX", Nationality: "Mexico",
      Represented: "no", "Custody code": "N", Custody: "Never detained", "Case type code": "RMV", "Case type": "Removal", Received: "2020-01-10",
    });
  });
});
