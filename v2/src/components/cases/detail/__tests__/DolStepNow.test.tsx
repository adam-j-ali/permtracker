import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";

import { CaseCorpusProvider } from "@/components/app/CaseCorpusProvider";
import type { AppCaseCorpus } from "@/lib/db/appCaseCorpus";
import type { StageStats } from "@/lib/stageStatsShape";

import { DolStepNow, dolStepStatus } from "../DolStepNow";

/** An audited or denied case's step, as DOL's live record shows it: measured figures, and never a day for this case. */
const STATS: StageStats = {
  asOf: "2026-12-22",
  source: "dol",
  since: "2026-08-30",
  stages: [
    { status: "RECONSIDERATION APPEALS", pending: 2632, meanAgeDays: 600 },
    { status: "BALCA APPEALS", pending: 898, meanAgeDays: 860 },
  ],
  exits: [
    { from: "RECONSIDERATION APPEALS", to: "CERTIFIED", n: 60 },
    { from: "RECONSIDERATION APPEALS", to: "NORD ISSUED", n: 30 },
    { from: "RECONSIDERATION APPEALS", to: "ANALYST REVIEW", n: 10 },
    { from: "BALCA APPEALS", to: "DENIED - BALCA DISMISSED", n: 60 },
    { from: "BALCA APPEALS", to: "CERTIFIED", n: 31 },
  ],
  durations: [{ stage: "RECONSIDERATION APPEALS", entered: 200, observedDays: 100, curve: [{ days: 30, eligible: 150, left: 10 }, { days: 90, eligible: 80, left: 30 }] }],
};

const show = (props: Parameters<typeof DolStepNow>[0], stats: StageStats | null = STATS) =>
  render(
    <CaseCorpusProvider corpus={{ stageStats: stats } as unknown as AppCaseCorpus}>
      <DolStepNow {...props} />
    </CaseCorpusProvider>,
  ).container;

describe("DolStepNow", () => {
  it("shows both choices while the employer can still ask for either", () => {
    const text = show({ step: "request-review", today: "2026-12-23" }).textContent!;
    expect(text).toContain("2,632 cases were at this step on December 22, 2026.");
    expect(text).toContain("Of 100 requests we've seen decided, 60% ended in certification, 10 went back for review or on hold, and 30 were refused.");
    expect(text).toContain("Of the 80 our daily check saw arrive and followed for at least 90 days, 30 had left by then.");
    expect(text).toContain("Of 91 cases we've seen leave it, the most common next status was Denied, BALCA dismissed (66%).");
    expect(text).not.toContain("This case has waited");
  });

  it("counts this case's own wait from the day it was asked for, beside its one step", () => {
    const box = show({ step: "at-balca", since: "2026-12-01", today: "2026-12-23" });
    expect(box.textContent).toContain("This case has waited 22 days so far.");
    expect(box.textContent).not.toContain("Reconsideration at DOL");
    expect([...box.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/perm-rfi-audit/balca-appeals"]);
  });

  it("reads DOL's own status where the case's dates name no step, and never over a date the case holds", () => {
    const only = (props: Parameters<typeof DolStepNow>[0]) => [...show(props).querySelectorAll("h3")].map((h) => h.textContent);
    expect(only({ step: null, status: "BALCA APPEALS", today: "2026-12-23" })).toEqual(["Review by BALCA"]);
    expect(only({ step: "request-review", status: "RECONSIDERATION APPEALS", today: "2026-12-23" })).toEqual(["Reconsideration at DOL"]);
    expect(only({ step: "at-balca", status: "RECONSIDERATION APPEALS", today: "2026-12-23" })).toEqual(["Review by BALCA"]);
    // An audit status DOL's record still shows says nothing about a case already denied.
    expect(only({ step: "request-review", status: "PENDING AUDIT RESPONSE", today: "2026-12-23" })).toEqual(["Reconsideration at DOL", "Review by BALCA"]);
  });

  it("takes a step from DOL's status only for a PERM number, and only an audit's, a supervised recruitment's or an appeal's", () => {
    const perm = "G-100-25200-000002";
    expect(dolStepStatus({ caseNumber: perm, liveStatus: "NORD ISSUED" })).toBe("NORD ISSUED");
    expect(dolStepStatus({ caseNumber: perm, liveStatus: "SUPERVISED RECRUITMENT" })).toBe("SUPERVISED RECRUITMENT");
    for (const liveStatus of ["ANALYST REVIEW", "CERTIFIED", "DENIED", null]) expect(dolStepStatus({ caseNumber: perm, liveStatus })).toBeNull();
    // A wage request's appeal is another chain, with its own words.
    expect(dolStepStatus({ caseNumber: "P-100-25200-000002", liveStatus: "BALCA APPEALS" })).toBeNull();
  });

  it("is absent with no step, no record or no measured figure", () => {
    expect(show({ step: null, today: "2026-12-23" }).textContent).toBe("");
    expect(show({ step: "reconsidering", today: "2026-12-23" }, null).textContent).toBe("");
    expect(show({ step: "audit", today: "2026-12-23" }).textContent).toBe("");
  });
});
