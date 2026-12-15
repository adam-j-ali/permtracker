import { describe, expect, it } from "vitest";

import { caseRoadView } from "@/lib/caseRoadView";

import { dayCount, roadGlance } from "../roadGlance";

const TODAY = "2026-12-13";

describe("a road read at a glance", () => {
  it("dates a step under way from its own filing, and names what's next", () => {
    // Arrange: a PERM filed March 4 and still pending.
    const steps = caseRoadView({
      caseStatus: "eta9089",
      caseBasis: "employment",
      ebCategory: "EB-3-professional",
      pwdFilingDate: "2025-09-02",
      pwdDeterminationDate: "2026-01-20",
      eta9089FilingDate: "2026-03-04",
    });
    // Act
    const g = roadGlance(steps, TODAY);
    // Assert
    expect(g.here).toEqual({ index: 2, name: "PERM", state: "now" });
    expect(g.since).toMatchObject({ label: "PERM filed", date: "2026-03-04", days: 284, own: true });
    expect(g.next).toBe("I-140");
    expect(g.latest).toMatchObject({ label: "PERM filed", date: "2026-03-04" });
    expect(g.first).toMatchObject({ label: "Wage request filed", date: "2025-09-02" });
    expect(g.onRoadDays).toBe(467);
    expect(g.comingUp).toBeNull();
  });

  it("dates the wait in line, which has no date of its own, from the last date before it", () => {
    const steps = caseRoadView({
      caseStatus: "i140",
      caseBasis: "employment",
      ebCategory: "EB-2",
      eta9089FilingDate: "2025-07-02",
      eta9089CertificationDate: "2026-08-19",
      i140FilingDate: "2026-08-28",
      i140ApprovalDate: "2026-09-11",
    });
    const g = roadGlance(steps, TODAY);
    expect(g.here?.name).toBe("Visa availability");
    expect(g.since).toMatchObject({ label: "I-140 approved", step: "I-140", days: 93, own: false });
  });

  it("splits the dates around today: the newest past one, and the nearest one ahead with the days until it", () => {
    const steps = caseRoadView({
      caseStatus: "i485",
      caseBasis: "employment",
      ebCategory: "EB-2",
      greenCardPath: "adjustment",
      i140ApprovalDate: "2026-01-14",
      i485FilingDate: "2026-06-03",
      eadApprovalDate: "2026-10-02",
      i485InterviewDate: "2027-01-21",
    });
    const g = roadGlance(steps, TODAY);
    expect(g.here?.name).toBe("I-485");
    expect(g.since).toMatchObject({ label: "I-485 filed", days: 193 });
    expect(g.latest).toMatchObject({ label: "Work permit approved", date: "2026-10-02" });
    expect(g.comingUp).toEqual({ label: "Interview", date: "2027-01-21", step: "I-485", inDays: 39 });
  });

  it("dates a stop from its own last date, the denial, and names no next step", () => {
    const steps = caseRoadView({
      caseStatus: "eta9089",
      caseBasis: "employment",
      ebCategory: "EB-2",
      eta9089FilingDate: "2025-05-01",
      eta9089DenialDate: "2026-02-10",
    });
    const g = roadGlance(steps, TODAY);
    expect(g.here).toMatchObject({ name: "PERM", state: "stopped" });
    expect(g.since).toMatchObject({ label: "PERM denied", date: "2026-02-10", own: true });
    expect(g.next).toBeNull();
  });

  it("reads a finished road from its last date, and an empty one as nothing to say", () => {
    const finished = roadGlance(
      [
        { name: "I-140", state: "done", events: [{ label: "I-140 approved", date: "2025-01-02" }] },
        { name: "Green card", state: "done", events: [{ label: "Card received", date: "2025-11-20" }] },
      ],
      TODAY,
    );
    expect(finished.finished).toBe(true);
    expect(finished.here).toBeNull();
    expect(finished.since).toMatchObject({ label: "Card received", days: 388 });

    const empty = roadGlance([{ name: "I-140", state: "now", events: [] }], TODAY);
    expect(empty.since).toBeNull();
    expect(empty.latest).toBeNull();
    expect(empty.first).toBeNull();
    expect(empty.onRoadDays).toBeNull();
  });

  it("writes a count with its unit agreeing", () => {
    expect(dayCount(1)).toBe("1 day");
    expect(dayCount(0)).toBe("0 days");
    expect(dayCount(1407)).toBe("1,407 days");
  });
});
