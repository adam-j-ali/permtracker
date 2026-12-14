import { describe, expect, it } from "vitest";

import { caseRoadView, nowStepLabel, tpsStepStates } from "@convex/lib/road/caseRoadView";
import { TPS_ROAD } from "@convex/lib/road/steps";
import { designationEvents, reregisteredForCurrentPeriod, reregistrationWindow, tpsWeekLines } from "@convex/lib/tps";
import { DESIGNATIONS } from "@convex/lib/tpsDesignations";
import { officialWindow, type StepFiguresPayload } from "@/lib/caseStepEstimates";
import { tpsPostedTimes } from "@/lib/caseStepFigures";
import { myCaseRoad } from "@/lib/myCase/road";
import type { UscisPosted } from "@/lib/uscisPosted";

// A TPS road: the I-821 filed, its biometrics, the work permit, the decision, re-registering. A wrong step or date here
// tells someone they're further along than they are, or that they've re-registered when they haven't.
const tps = (fields: Record<string, unknown> = {}) => ({ caseStatus: "i485" as const, caseBasis: "tps" as const, tpsCountry: "SV", ...fields });
const states = (fields: Record<string, unknown> = {}) => TPS_ROAD.map((s) => tpsStepStates(tps(fields))[s.id]);

describe("the TPS road's steps, in order", () => {
  it("is the I-821, the biometrics, the work permit, the decision, then re-registration", () => {
    expect(caseRoadView(tps()).map((s) => s.id)).toEqual(["tpsFiled", "tpsBiometrics", "tpsWorkPermit", "tpsDecision", "tpsReregistration"]);
  });

  it("starts at the I-821 when nothing is saved", () => {
    expect(states()).toEqual(["now", "ahead", "ahead", "ahead", "ahead"]);
  });

  it("is at the biometrics once the I-821's receipt alone is saved", () => {
    expect(states({ i821ReceiptNumber: "IOE0000000000" })).toEqual(["done", "now", "ahead", "ahead", "ahead"]);
  });

  it("waits on the decision after the biometrics, and on a filed work permit beside it", () => {
    expect(states({ i821FilingDate: "2025-02-01", i821BiometricsDate: "2025-03-01" })).toEqual(["done", "done", "ahead", "now", "ahead"]);
    expect(states({ i821FilingDate: "2025-02-01", i821BiometricsDate: "2025-03-01", eadFilingDate: "2025-02-01" })).toEqual([
      "done",
      "done",
      "now",
      "now",
      "ahead",
    ]);
  });

  it("never marks a work permit that was never filed as done once TPS is approved", () => {
    const s = states({ i821FilingDate: "2025-02-01", i821ApprovalDate: "2025-08-01" });
    expect(s[2]).toBe("ahead");
    expect(s[3]).toBe("done");
    expect(s[4]).toBe("now");
  });

  it("stops at the decision on a denial, and nothing after it is under way", () => {
    expect(states({ i821FilingDate: "2025-02-01", i821BiometricsDate: "2025-03-01", i821DenialDate: "2025-09-01" })).toEqual([
      "done",
      "done",
      "ahead",
      "stopped",
      "ahead",
    ]);
    expect(nowStepLabel(tps({ i821FilingDate: "2025-02-01", i821DenialDate: "2025-09-01" }))).toBe("TPS denied");
  });

  it("reads an approval after a denial (a reopened case) as approved, and a denial after an approval as withdrawn", () => {
    expect(states({ i821FilingDate: "2025-02-01", i821DenialDate: "2025-05-01", i821ApprovalDate: "2025-09-01" })[3]).toBe("done");
    expect(states({ i821FilingDate: "2025-02-01", i821ApprovalDate: "2025-05-01", i821DenialDate: "2025-09-01" })[3]).toBe("stopped");
  });

  it("puts the case page's steps in the same states as the road", () => {
    const fields = { i821FilingDate: "2025-02-01", i821BiometricsDate: "2025-03-01", eadFilingDate: "2025-02-01" };
    const page = myCaseRoad(tps(fields));
    expect(page.steps.map((s) => s.key)).toEqual(TPS_ROAD.map((s) => s.id));
    expect(page.steps.map((s) => s.state)).toEqual(states(fields));
  });
});

describe("the TPS road's dates", () => {
  it("puts each saved day on its own step, the work permit's card end beside it", () => {
    const r = caseRoadView(
      tps({
        i821FilingDate: "2025-02-01",
        i821BiometricsDate: "2025-03-01",
        eadFilingDate: "2025-02-01",
        eadApprovalDate: "2025-07-01",
        eadExpirationDate: "2026-09-09",
        i821ApprovalDate: "2025-08-01",
      }),
    );
    const on = (id: string) => r.find((s) => s.id === id)!.events.map((e) => `${e.label} ${e.date}`);
    expect(on("tpsFiled")).toEqual(["I-821 filed 2025-02-01"]);
    expect(on("tpsBiometrics")).toEqual(["Biometrics 2025-03-01"]);
    expect(on("tpsWorkPermit")).toEqual(["Work permit filed 2025-02-01", "Work permit approved 2025-07-01", "Work permit card expires 2026-09-09"]);
    expect(on("tpsDecision")).toEqual(["TPS approved 2025-08-01"]);
    // The card's end never closes the step: the work permit's span ends at its approval.
    expect(r.find((s) => s.id === "tpsWorkPermit")!.ended).toBe("2025-07-01");
  });
});

describe("re-registration", () => {
  it("is open from its first day through its last, both counted, by the notice's own days", () => {
    // 90 FR 5953: "the 60-day re-registration period runs from January 17, 2025, through March 18, 2025."
    expect(reregistrationWindow("SV", "2025-01-16")?.state).toBe("upcoming");
    expect(reregistrationWindow("SV", "2025-01-17")?.state).toBe("open");
    expect(reregistrationWindow("SV", "2025-03-18")?.state).toBe("open");
    expect(reregistrationWindow("SV", "2025-03-19")?.state).toBe("closed");
  });

  it("has no window for a terminated country, or one with no entry", () => {
    expect(reregistrationWindow("HT", "2025-02-01")).toBeNull();
    expect(reregistrationWindow("FR", "2025-02-01")).toBeNull();
  });

  it("counts a filing only for the period in force: on or after its window opened", () => {
    expect(reregisteredForCurrentPeriod({ tpsCountry: "SV", tpsReregistrationDate: "2025-01-17" })).toBe(true);
    expect(reregisteredForCurrentPeriod({ tpsCountry: "SV", tpsReregistrationDate: "2023-07-01" })).toBe(false);
    expect(reregisteredForCurrentPeriod({ tpsCountry: "SV" })).toBe(false);
  });

  it("is the road's last step: done once re-registered for the period, under way after the approval until then", () => {
    const approved = { i821FilingDate: "2023-05-01", i821ApprovalDate: "2023-11-01" };
    expect(states(approved)[4]).toBe("now");
    expect(states({ ...approved, tpsReregistrationDate: "2023-07-01" })[4]).toBe("now");
    expect(states({ ...approved, tpsReregistrationDate: "2025-02-10" })[4]).toBe("done");
    expect(nowStepLabel(tps({ ...approved, tpsReregistrationDate: "2025-02-10" }))).toBe("Re-registered for this period");
  });

  it("puts the window's days on the last step until the person re-registers, and no end USCIS says goes on", () => {
    expect(designationEvents({ tpsCountry: "SV" })).toEqual([
      { label: "Re-registration opens", date: "2025-01-17" },
      { label: "Re-registration closes", date: "2025-03-18" },
    ]);
    expect(designationEvents({ tpsCountry: "SV", tpsReregistrationDate: "2025-02-10" })).toEqual([]);
    expect(designationEvents({ tpsCountry: "LB" })).toEqual([{ label: "TPS for Lebanon ends", date: "2027-02-12" }]);
  });

  it("tells the Monday email about an open window or an end ahead, and nothing once it has passed", () => {
    const day = (d: string) => d;
    expect(tpsWeekLines({ tpsCountry: "SV" }, "2025-02-01", day)).toEqual(["Re-registration for El Salvador is open through 2025-03-18."]);
    expect(tpsWeekLines({ tpsCountry: "SV", tpsReregistrationDate: "2025-01-20" }, "2025-02-01", day)).toEqual([]);
    expect(tpsWeekLines({ tpsCountry: "SV" }, "2026-12-14", day)).toEqual([]);
    expect(tpsWeekLines({ tpsCountry: "LB" }, "2026-12-14", day)).toEqual(["TPS for Lebanon ends 2027-02-12."]);
    expect(tpsWeekLines({ tpsCountry: "LB" }, "2027-02-13", day)).toEqual([]);
  });

  it("keeps every designation's days real and in order", () => {
    const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
    for (const d of DESIGNATIONS) {
      if (d.reregistration) expect(isDay(d.reregistration.opens) && isDay(d.reregistration.closes) && d.reregistration.opens <= d.reregistration.closes, d.name).toBe(true);
      if (d.period) expect(isDay(d.period.from) && isDay(d.period.to) && d.period.from <= d.period.to, d.name).toBe(true);
      if (d.endsOn) expect(isDay(d.endsOn), d.name).toBe(true);
      expect(d.status === "designated" || d.reregistration === null, d.name).toBe(true);
    }
    expect(new Set(DESIGNATIONS.map((d) => d.country)).size).toBe(DESIGNATIONS.length);
  });
});

describe("the TPS road's estimate, counted from its own filing", () => {
  const posted: UscisPosted = {
    published: "2026-12-09",
    postings: ["2026-12-09"],
    longestGapDays: 40,
    project: "",
    series: [],
    newest: [
      { form: "I-821", subtype: "821SV_I", office: "SCD", posted: 25, postedText: null, requestDate: null, label: "El Salvador Initial", officeLabel: null },
      { form: "I-821", subtype: "821SV_R", office: "SCD", posted: 19, postedText: null, requestDate: null, label: "El Salvador Re-registration", officeLabel: null },
      { form: "I-821", subtype: "821UA_R", office: "SCD", posted: 20, postedText: null, requestDate: null, label: "Ukraine Re-registration", officeLabel: null },
      { form: "I-765", subtype: "147-ELSAL", office: "SCD", posted: 19, postedText: null, requestDate: null, label: "Based on TPS for El Salvador [(c)(19), (a)(12)]", officeLabel: null },
      { form: "I-765", subtype: "147-OTH", office: "SCD", posted: 18.5, postedText: null, requestDate: null, label: "All other applications for employment authorization", officeLabel: null },
      { form: "I-765", subtype: "147-OTH", office: "NBC", posted: 10.5, postedText: null, requestDate: null, label: "All other applications for employment authorization", officeLabel: null },
    ],
  };
  const tpsTimes = tpsPostedTimes(posted, "2026-12-13");
  const none = { official: null, measured: null, community: null };
  const figures: StepFiguresPayload = { steps: { i485: none, ead: none, i821: none, tpsEad: none }, tps: tpsTimes, unreadable: [] };

  it("reads each country's own posted time, a first application's before its re-registration", () => {
    expect(tpsTimes?.i821.SV?.min).toBe(25);
    expect(tpsTimes?.i821.UA?.min).toBe(20);
    expect(tpsTimes?.ead.SV?.min).toBe(19);
    // USCIS's catch-all at the office it posts TPS work permits under.
    expect(tpsTimes?.ead.other?.min).toBe(18.5);
  });

  it("dates the I-821's decision from its filing, by the case's country, and stops once it's decided", () => {
    const w = officialWindow("i821", figures, { tpsCountry: "SV", i821FilingDate: "2026-01-01" });
    // 25 months of 30.44 days, 761 days after the filing.
    expect(w).toEqual({ from: "2028-02-01", to: "2028-02-01" });
    expect(officialWindow("i821", figures, { tpsCountry: "SV", i821FilingDate: "2026-01-01", i821ApprovalDate: "2026-06-01" })).toBeNull();
    expect(officialWindow("i821", figures, { tpsCountry: "SD", i821FilingDate: "2026-01-01" })).toBeNull();
  });

  it("dates a work permit from another country by USCIS's catch-all category", () => {
    expect(officialWindow("tpsEad", figures, { tpsCountry: "UA", eadFilingDate: "2026-01-01" })).toEqual({ from: "2027-07-18", to: "2027-07-18" });
  });
});
