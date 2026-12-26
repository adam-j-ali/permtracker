import { describe, expect, it } from "vitest";

import { dacaRenewalFiled, dacaRenewalLines, dacaRenewalWindow, dacaWeekLines, initialRequestWaiting } from "@convex/lib/daca";
import { withoutPersonalOnlyDetails } from "@convex/lib/perm/greenCard";
import { caseRoadView, dacaStepStates, nowStepLabel } from "@convex/lib/road/caseRoadView";
import { DACA_ROAD } from "@convex/lib/road/steps";
import { roadDays } from "@convex/lib/roadDays";
import { switchedDetailsRefused } from "@convex/lib/roadSwitches";
import { roadStepLines } from "@/lib/caseRoadView";
import { officialWindow, type StepFiguresPayload } from "@/lib/caseStepEstimates";
import { dacaPostedTimes } from "@/lib/caseStepFigures";
import { myCaseRoad } from "@/lib/myCase/road";
import type { UscisPosted } from "@/lib/uscisPosted";

// A DACA road: the I-821D filed, its biometrics, the work permit, the decision, the renewal. A wrong step or day here
// tells someone they're further along than they are, or that they have longer to renew than they do.
const daca = (fields: Record<string, unknown> = {}) => ({ caseStatus: "i485" as const, caseBasis: "daca" as const, ...fields });
const states = (fields: Record<string, unknown> = {}) => DACA_ROAD.map((s) => dacaStepStates(daca(fields))[s.id]);

describe("the DACA road's steps, in order", () => {
  it("is the I-821D, the biometrics, the work permit, the decision, then the renewal", () => {
    expect(caseRoadView(daca()).map((s) => s.id)).toEqual(["dacaFiled", "dacaBiometrics", "dacaWorkPermit", "dacaDecision", "dacaRenewal"]);
    expect(states()).toEqual(["now", "ahead", "ahead", "ahead", "ahead"]);
  });

  it("waits on the decision after the biometrics, and on a filed work permit beside it", () => {
    expect(states({ i821dReceiptNumber: "IOE0000000000" })).toEqual(["done", "now", "ahead", "ahead", "ahead"]);
    expect(states({ i821dFilingDate: "2026-02-01", i821dBiometricsDate: "2026-03-01", eadFilingDate: "2026-02-01" })).toEqual([
      "done",
      "done",
      "now",
      "now",
      "ahead",
    ]);
  });

  it("never marks a work permit that was never filed as done once DACA is approved", () => {
    const s = states({ i821dFilingDate: "2026-02-01", i821dApprovalDate: "2026-05-01" });
    expect(s.slice(2)).toEqual(["ahead", "done", "now"]);
  });

  it("stops at the decision on a denial that stands, and reads a later approval as approved", () => {
    expect(states({ i821dFilingDate: "2026-02-01", i821dDenialDate: "2026-05-01" }).slice(3)).toEqual(["stopped", "ahead"]);
    expect(nowStepLabel(daca({ i821dFilingDate: "2026-02-01", i821dDenialDate: "2026-05-01" }))).toBe("DACA denied");
    expect(states({ i821dFilingDate: "2026-02-01", i821dDenialDate: "2026-05-01", i821dApprovalDate: "2026-08-01" })[3]).toBe("done");
  });

  it("puts the case page's steps in the same states as the road", () => {
    const fields = { i821dFilingDate: "2026-02-01", i821dBiometricsDate: "2026-03-01", eadFilingDate: "2026-02-01" };
    const page = myCaseRoad(daca(fields));
    expect(page.steps.map((s) => s.key)).toEqual(DACA_ROAD.map((s) => s.id));
    expect(page.steps.map((s) => s.state)).toEqual(states(fields));
  });
});

describe("the renewal USCIS recommends", () => {
  // USCIS's DACA page (updated 01/24/2025): "between 120 and 150 days (4 to 5 months) before the expiration date".
  // The days below are counted separately (Python's date arithmetic), never by the code under test.
  const ends = { dacaExpirationDate: "2027-06-30" };

  it("opens 150 days before the end and closes 120 days before it, both days in the window", () => {
    expect(dacaRenewalWindow(ends, "2027-01-30")).toMatchObject({ state: "upcoming", opens: "2027-01-31", closes: "2027-03-02" });
    expect(dacaRenewalWindow(ends, "2027-01-31")?.state).toBe("open");
    expect(dacaRenewalWindow(ends, "2027-03-02")?.state).toBe("open");
    expect(dacaRenewalWindow(ends, "2027-03-03")?.state).toBe("passed");
    expect(dacaRenewalWindow(ends, "2027-06-30")?.state).toBe("passed");
    expect(dacaRenewalWindow(ends, "2027-07-01")?.state).toBe("ended");
    // Across February 29 2028: still 150 and 120 calendar days.
    expect(dacaRenewalWindow({ dacaExpirationDate: "2028-03-01" }, "2027-01-01")).toMatchObject({ opens: "2027-10-03", closes: "2027-11-02" });
    expect(dacaRenewalWindow({}, "2027-01-01")).toBeNull();
  });

  it("counts a renewal only when it's filed on or after the approval of the period it renews", () => {
    expect(dacaRenewalFiled({ i821dApprovalDate: "2025-07-01", dacaRenewalFilingDate: "2027-02-10" })).toBe(true);
    expect(dacaRenewalFiled({ i821dApprovalDate: "2025-07-01", dacaRenewalFilingDate: "2023-02-10" })).toBe(false);
    expect(dacaRenewalFiled({ i821dApprovalDate: "2025-07-01" })).toBe(false);
    const approved = { i821dFilingDate: "2025-03-01", i821dApprovalDate: "2025-07-01", ...ends };
    expect(states(approved)[4]).toBe("now");
    expect(states({ ...approved, dacaRenewalFilingDate: "2027-02-10" })[4]).toBe("done");
    expect(nowStepLabel(daca({ ...approved, dacaRenewalFilingDate: "2027-02-10" }))).toBe("Renewal filed");
  });

  it("never tells someone whose renewal is with USCIS to file one, until it's decided", () => {
    const renewing = daca({ ...ends, dacaRequestType: "renewal", i821dFilingDate: "2027-02-10" });
    const day = (iso: string) => iso;
    expect(dacaRenewalLines(renewing, "2027-03-20", day)).toEqual([]);
    expect(dacaWeekLines(renewing, "2027-02-20", day)).toEqual([]);
    expect(roadDays(renewing, "2027-01-02")).toEqual([]);
    // The renewal is the decision being waited on: the road's own renewal step isn't ticked by it.
    expect(dacaStepStates(renewing).dacaRenewal).toBe("ahead");
    // A first request says nothing about renewing the period in force, and a denied renewal is no renewal.
    expect(dacaRenewalLines({ ...renewing, dacaRequestType: "initial" }, "2027-03-20", day)).toHaveLength(1);
    expect(dacaRenewalLines({ ...renewing, i821dDenialDate: "2027-03-01" }, "2027-03-20", day)).toHaveLength(1);
    // Once approved, the end date is the new period's and its own window is told.
    expect(dacaRenewalLines({ ...renewing, i821dApprovalDate: "2027-05-01", dacaExpirationDate: "2029-04-30" }, "2028-12-05", day)).toHaveLength(1);
  });

  it("tells the Monday email while the window is near, open or just past, and nothing once it's filed or over", () => {
    const day = (d: string) => d;
    expect(dacaWeekLines(ends, "2026-12-01", day)).toEqual([]);
    expect(dacaWeekLines(ends, "2027-01-03", day)).toEqual(["USCIS's recommended window for your DACA renewal opens 2027-01-31."]);
    expect(dacaWeekLines(ends, "2027-02-01", day)).toEqual(["USCIS recommends filing your DACA renewal by 2027-03-02. Your DACA ends 2027-06-30."]);
    expect(dacaWeekLines(ends, "2027-04-01", day)).toEqual(["Your DACA ends 2027-06-30. USCIS recommended filing the renewal by 2027-03-02."]);
    expect(dacaWeekLines(ends, "2027-07-01", day)).toEqual([]);
    expect(dacaWeekLines({ ...ends, dacaRenewalFilingDate: "2027-02-01" }, "2027-02-08", day)).toEqual([]);
  });
});

describe("the DACA road's estimate, counted from its own filing", () => {
  // Shaped as USCIS's December 9 2026 posting: a renewal's time, and a note with no time for a first request and for
  // the (c)(33) work permit.
  const posted: UscisPosted = {
    published: "2026-12-09",
    postings: ["2026-12-09"],
    longestGapDays: 40,
    project: "",
    series: [],
    newest: [
      { form: "I-821D", subtype: "149-CAT", office: "SCD", posted: 3.5, postedText: null, requestDate: "2026-08-27", label: "Renewal", officeLabel: null },
      { form: "I-821D", subtype: "149-ECA", office: "SCD", posted: null, postedText: "See notes", requestDate: null, label: "Request for Deferred Action", officeLabel: null },
      { form: "I-765", subtype: "147-C33", office: "SCD", posted: null, postedText: "See notes", requestDate: null, label: "Based on an approved, concurrently filed, I-821D [(c)(33)]", officeLabel: null },
    ],
  };
  const times = dacaPostedTimes(posted, "2026-12-13");
  const none = { official: null, measured: null, community: null };
  const figures = { steps: { i485: none, ead: none, i821: none, tpsEad: none, i140: none, i821d: none, dacaEad: none }, daca: times, unreadable: [] } as StepFiguresPayload;

  it("reads a renewal's posted time, and none where USCIS posts a note", () => {
    expect(times?.i821d.renewal?.min).toBe(3.5);
    expect(times?.i821d.initial).toBeNull();
    expect(times?.ead).toBeNull();
  });

  it("dates a renewal from its filing, and never a first request, an unknown kind or a decided one", () => {
    // 3.5 months of 30.44 days, 107 days after the filing.
    expect(officialWindow("i821d", figures, { dacaRequestType: "renewal", i821dFilingDate: "2026-01-01" })).toEqual({ from: "2026-04-18", to: "2026-04-18" });
    expect(officialWindow("i821d", figures, { dacaRequestType: "initial", i821dFilingDate: "2026-01-01" })).toBeNull();
    expect(officialWindow("i821d", figures, { i821dFilingDate: "2026-01-01" })).toBeNull();
    expect(officialWindow("i821d", figures, { dacaRequestType: "renewal", i821dFilingDate: "2026-01-01", i821dApprovalDate: "2026-03-01" })).toBeNull();
    expect(officialWindow("dacaEad", figures, { eadFilingDate: "2026-01-01" })).toBeNull();
  });

  it("says when a renewal is likely decided with the day USCIS posted the time, on every form of the line", () => {
    const c = { caseBasis: "daca", caseStatus: "i140", dacaRequestType: "renewal", i821dFilingDate: "2026-01-01", i821dBiometricsDate: "2026-01-20" } as never;
    const line = (today: string) => roadStepLines(figures, c, (d) => d, today).dacaDecision;
    expect(line("2026-02-01")).toBe("By USCIS's posted time (as of 2026-12-09), 8 in 10 are decided by 2026-04-18.");
    expect(line("2026-04-18")).toBe("By USCIS's posted time (as of 2026-12-09), the decision is likely any day now.");
    expect(line("2026-04-19")).toBe("By USCIS's posted time (as of 2026-12-09), the decision was likely by 2026-04-18. That day has passed.");
  });

  it("names a first request that waits, so USCIS's own sentence on first requests shows beside it", () => {
    expect(initialRequestWaiting({ dacaRequestType: "initial" })).toBe(true);
    expect(initialRequestWaiting({ dacaRequestType: "initial", i821dApprovalDate: "2026-03-01" })).toBe(false);
    expect(initialRequestWaiting({ dacaRequestType: "renewal" })).toBe(false);
  });
});

describe("a DACA case's privacy", () => {
  const held = {
    caseBasis: "daca",
    i821dReceiptNumber: "IOE0000000000",
    dacaRequestType: "renewal",
    i821dFilingDate: "2026-01-01",
    dacaExpirationDate: "2027-06-30",
    dacaRenewalFilingDate: "2027-02-01",
  };

  it("never reaches the assistant: its fields and that it's a DACA case are left out", () => {
    expect(withoutPersonalOnlyDetails({ ...held, employerName: "Acme" })).toEqual({ employerName: "Acme" });
  });

  it("keeps nothing while DACA_ROAD is off, and takes a clear", () => {
    expect(switchedDetailsRefused({ caseBasis: "daca" }, { tps: true, daca: false })).toHaveLength(1);
    expect(switchedDetailsRefused({ dacaExpirationDate: "2027-06-30" }, { tps: true, daca: false })[0]).toMatch(/^\[V-DACA-01\] daca:/);
    expect(switchedDetailsRefused({ dacaExpirationDate: null, i821dReceiptNumber: "" }, { tps: true, daca: false })).toEqual([]);
    expect(switchedDetailsRefused(held, { tps: false, daca: true })).toEqual([]);
  });
});
