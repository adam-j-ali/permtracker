import { describe, expect, it } from "vitest";

import cases from "../../../scripts/data/road_cases.json";
import { isYoung, nextSteps, receiptRoad, roadLine, stepOf, stepTarget, withNewestCheck, type StepTimesDoc } from "../uscisSteps";

describe("which status is which step (scripts/data/uscis_steps.json)", () => {
  it("reads a title by its words, and falls back to its group", () => {
    expect(stepOf("Case Was Received and A Receipt Notice Was Sent", "waiting")).toBe("received");
    expect(stepOf("Case Was Updated To Show Fingerprints Were Taken", "waiting")).toBe("biometrics");
    expect(stepOf("Response To USCIS' Request For Evidence Was Received", "waiting")).toBe("evidence-answered");
    expect(stepOf("Card Was Mailed To Me", "approved")).toBe("card");
    expect(stepOf("Case Approved", "approved")).toBe("approved");
    expect(stepOf("Case Was Rejected", "rejected")).toBe("closed");
    expect(stepOf("A Title Nobody Has Seen", "rfe")).toBe("evidence");
    expect(stepOf("A Title Nobody Has Seen", "waiting")).toBe("other");
  });
});

describe("a receipt's road, the same as scripts/lib_step_times.py", () => {
  for (const c of cases.cases) {
    it(c.name, () => {
      const road = receiptRoad(
        c.visits.map((v) => ({ status: v.status, grp: v.grp, firstSeen: v.first_seen, lastSeen: v.last_seen, uscOn: v.usc_on })),
      );
      expect(road.receivedOn).toBe(c.received_on);
      expect(road.steps.map((s) => ({ step: s.step, on: s.on, exact: s.exact, after_days: s.afterDays }))).toEqual(c.steps);
    });
  }

  it("a move recorded before its window was kept still names the day USCIS gave", () => {
    const road = receiptRoad([
      { status: "Case Was Received", grp: "waiting", firstSeen: null, lastSeen: null, uscOn: null },
      { status: "Biometrics Appointment Was Scheduled", grp: "waiting", firstSeen: "2026-11-29", lastSeen: "2026-11-29", uscOn: null },
    ]);
    expect(road.steps.map((s) => s.on)).toEqual([null, null]);
    expect(road.lastSeen).toBe("2026-11-29");
  });

  it("a received day from elsewhere times the steps when USCIS's page gave none", () => {
    const road = receiptRoad(
      [{ status: "Biometrics Appointment Was Scheduled", grp: "waiting", firstSeen: "2026-11-25", lastSeen: "2026-11-25", uscOn: "2026-11-20" }],
      "2026-11-01",
    );
    expect(road.receivedOn).toBe("2026-11-01");
    expect(road.steps[0].afterDays).toBe(19);
  });
});

describe("the road in one line, for an email or a share", () => {
  const visits = cases.cases[0].visits.map((v) => ({
    status: v.status,
    grp: v.grp,
    firstSeen: v.first_seen,
    lastSeen: v.last_seen,
    uscOn: v.usc_on,
  }));

  it("names each step with its days from the one before, and stops at a decision", () => {
    expect(roadLine(receiptRoad(visits), "2027-01-20")).toBe("Received Nov 3, biometrics 32 days later, approved 23 days later");
  });

  it("says how long the newest step has lasted while the case waits", () => {
    expect(roadLine(receiptRoad(visits.slice(0, 2)), "2027-01-15")).toBe(
      "Received Nov 3, biometrics 32 days later, waiting 41 days since",
    );
  });

  it("leaves out what nothing dates, and says nothing when nothing is dated", () => {
    const undated = [{ status: "Case Was Received", grp: "waiting", firstSeen: null, lastSeen: null, uscOn: null }];
    expect(roadLine(receiptRoad(undated), "2026-12-01")).toBeNull();
  });
});

describe("the step times doc", () => {
  const fig = (id: string, from: string, to: string, median: number | null, office: string | null = null) => ({
    form: "I-485", office, id, from, to, reported: null, entered: 40, reached: 30, skipped: 0, observedDays: 60,
    p25: null, median, medianLow: null, medianHigh: null, p75: null, curve: [],
  });
  const doc = {
    as_of: "2026-12-20",
    since: "2026-11-25",
    days: 25,
    figures: [
      fig("received-decided", "received", "decided", 90),
      fig("received-biometrics", "received", "biometrics", 24),
      fig("received-interview", "received", "interview", null),
      fig("received-biometrics", "received", "biometrics", 20, "NBC"),
    ],
  } as StepTimesDoc;

  it("names the next steps from where a case stands, measured ones only, soonest first, every office together", () => {
    expect(nextSteps(doc, "I-485", "received").map((f) => f.id)).toEqual(["received-biometrics", "received-decided"]);
    expect(nextSteps(doc, "I-765", "received")).toEqual([]);
    expect(nextSteps(null, "I-485", "received")).toEqual([]);
  });

  it("says a decision plainly, and knows a young measurement", () => {
    expect(stepTarget("decided")).toBe("a decision");
    expect(stepTarget("biometrics")).toBe("biometrics");
    expect(isYoung(doc)).toBe(true);
    expect(isYoung({ days: 400 })).toBe(false);
  });
});

describe("withNewestCheck", () => {
  const visits = [
    { status: "Case Was Received", grp: "waiting", firstSeen: "2026-11-04", lastSeen: "2026-11-20", uscOn: "2026-11-03" },
    { status: "Biometrics Appointment Was Scheduled", grp: "waiting", firstSeen: "2026-11-21", lastSeen: "2026-11-21", uscOn: null },
  ];

  it("ends the current status on the day the cases table last checked it (the history keeps that row's first day only)", () => {
    const got = withNewestCheck(visits, { status: "Biometrics Appointment Was Scheduled", grp: "waiting", since_on: "2026-11-21", checked_on: "2026-12-01" });
    expect(got[1]!.lastSeen).toBe("2026-12-01");
    expect(got[0]!.lastSeen).toBe("2026-11-20");
  });

  it("adds the newest status when the case moved after the history loaded, so the timeline never lags its card", () => {
    const got = withNewestCheck(visits, { status: "Case Was Approved", grp: "approved", since_on: "2026-12-01", checked_on: "2026-12-02" });
    expect(got).toHaveLength(3);
    expect(got[2]).toEqual({ status: "Case Was Approved", grp: "approved", firstSeen: "2026-12-01", lastSeen: "2026-12-02", uscOn: null });
  });

  it("leaves the history alone when the newest status is older or isn't known", () => {
    const scheduled = { status: "Biometrics Appointment Was Scheduled", grp: "waiting", since_on: "2026-11-01" };
    expect(withNewestCheck(visits, { ...scheduled, status: "Case Was Approved", checked_on: "2026-11-02" })).toEqual(visits);
    expect(withNewestCheck(visits, { ...scheduled, checked_on: "2026-11-10" })).toEqual(visits);
    expect(withNewestCheck(visits, null)).toEqual(visits);
    expect(withNewestCheck([], { ...scheduled, checked_on: "2026-12-01" })).toEqual([]);
  });
});
