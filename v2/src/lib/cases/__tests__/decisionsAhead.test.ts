import { describe, expect, it } from "vitest";

import { caseStepEstimate, caseStepInputOf } from "@/lib/caseStepEstimate";
import { TEST_CORPUS } from "../../../../test-utils/app-corpus";
import { decisionsAhead, decisionsAnswer, decisionScale } from "../decisionsAhead";

const TODAY = "2026-10-30";
const perm = (name: string, filed: string, more: object = {}) => ({ name, caseStatus: "eta9089", pwdFilingDate: "2025-01-02", pwdDeterminationDate: "2025-06-02", eta9089FilingDate: filed, ...more });
const wage = { name: "wage", caseStatus: "pwd", pwdFilingDate: "2026-10-10" };
const list = (rows: Parameters<typeof decisionsAhead>[0], corpus: typeof TEST_CORPUS | null = TEST_CORPUS) => decisionsAhead(rows, corpus, () => null, TODAY);

describe("the decisions coming", () => {
  it("lists the soonest first, each on the day its own case page gives", () => {
    const rows = [perm("later", "2026-02-10"), perm("sooner", "2026-01-15"), wage];
    const got = list(rows);
    expect(new Set(got.map((d) => d.what))).toEqual(new Set(["PERM decision", "Wage determination"]));
    const days = got.map((d) => d.w!.likely!);
    expect(days).toEqual([...days].sort());
    for (const d of got) {
      const page = caseStepEstimate(caseStepInputOf(d.c, TEST_CORPUS, TODAY));
      expect(d.w!.likely).toBe(page.step === "perm" && page.perm.estimate?.kind === "date" ? page.perm.estimate.estimatedDate : page.step === "pwd" ? page.pwd.date : "none");
    }
  });

  it("puts a PERM DOL's line has gone past first, with how long it has waited and no day", () => {
    const [first, second] = list([perm("in line", "2026-01-15"), perm("passed", "2025-06-10")]);
    expect(first).toMatchObject({ c: { name: "passed" }, when: "Longer than most", w: null, long: "Filed Jun 10, 2025, 507 days ago" });
    expect(second!.c).toMatchObject({ name: "in line" });
  });

  it("says nothing of a decided case, a closed one, or any case when DOL's figures couldn't be read", () => {
    expect(list([perm("certified", "2026-01-15", { eta9089CertificationDate: "2026-10-20" }), perm("closed", "2026-01-15", { caseStatus: "closed" })])).toEqual([]);
    expect(list([wage], null)).toEqual([]);
  });
});

describe("the line over them", () => {
  const w = { step: "perm", from: "2026-12-01", to: "2027-01-10", source: "estimate" } as const;
  const next = { w, when: "Likely around Jan 2, 2027" };
  const now = { w, when: "Any day now" };
  const long = { w: null, when: "Longer than most" };
  it.each([
    [[next], "The next decision is likely around Jan 2, 2027"],
    [[now, now, next], "2 decisions could come any day now, and the next is likely around Jan 2, 2027"],
    [[long, next], "1 case is taking longer than most, and the next decision is likely around Jan 2, 2027"],
    [[long, long, now], "2 cases are taking longer than most, and 1 decision could come any day now"],
    [[long], "1 case is taking longer than most"],
  ])("%#", (rows, words) => expect(decisionsAnswer(rows)).toBe(words));
});

describe("the months over the bars", () => {
  it("runs from this month to the last window's, five names at most, with the year where it turns", () => {
    const scale = decisionScale([{ step: "perm", from: "2027-01-05", to: "2027-07-20", source: "estimate" }], TODAY);
    expect(scale.ticks.map((t) => t.label)).toEqual(["Oct ’26", "Dec", "Feb ’27", "Apr", "Jun"]);
    expect([scale.at("2026-10-01"), scale.at("2027-08-01")]).toEqual([0, 100]);
  });
});
