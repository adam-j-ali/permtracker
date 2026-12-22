import { describe, expect, it } from "vitest";

import { ADJOURNMENT_CODES, adjournmentCode } from "@convex/lib/asylumCourt";
import type { CourtHearing } from "@convex/lib/courtHearings";

import { asylumCourtClock, savedCourtClock } from "../asylumCourtClock";

let n = 0;
const at = (date: string, adjournment?: string): CourtHearing => ({ id: `hearing-1-${n++}`, date, kind: "master", ...(adjournment ? { adjournment } : {}) });

// Every day count below was worked out apart from this code, with Python's datetime.
const FILED = "2026-01-10";
const TODAY = "2026-12-22";
const count = (hearings: CourtHearing[], more: { decidedOn?: string; remandedOn?: string; today?: string } = {}) =>
  asylumCourtClock({ filedOn: FILED, today: TODAY, hearings, ...more });
const daysOf = (r: ReturnType<typeof count>) => (r?.state === "counted" ? r.clock.days : r);

describe("EOIR's adjournment codes (Policy Manual, Part VII, Appendix M)", () => {
  it("are the page's 60, with 8A and 8B offered once more for a change of venue", () => {
    const own = ADJOURNMENT_CODES.filter((c) => !c.value.endsWith("-venue"));
    const by = (e: string) => own.filter((c) => c.effect === e).map((c) => c.code);
    expect(own).toHaveLength(60);
    expect(new Set(ADJOURNMENT_CODES.map((c) => c.value)).size).toBe(62);
    expect(by("stops")).toEqual(["01", "02", "11", "12", "36", "8A", "8B"]);
    expect(by("neutral")).toEqual(["22", "5A", "5D", "8C", "9B"]);
    expect(by("runs")).toHaveLength(48);
    expect(adjournmentCode("8B-venue")).toMatchObject({ code: "8B", effect: "runs" });
    expect(adjournmentCode("ZZ")).toBeNull();
  });
});

describe("the work permit clock in immigration court", () => {
  it("counts from the filing day while every code runs it", () => {
    // Jan 10 to Mar 1 2026: 50 days, so the I-765 100 days on (Jun 9) and a card 130 days on (Jul 9).
    const r = count([at("2026-02-10", "17")], { today: "2026-03-01" });
    expect(r).toMatchObject({ state: "counted", stoppedOn: null, clock: { days: 50, running: true, applyOn: "2026-06-09", cardOn: "2026-07-09" } });
  });

  it("stops on the hearing's day and starts again on the day of the next one whose code runs it", () => {
    // Stopped Mar 1 at 50; restarted Jun 1; Jun 1 to Dec 22 is 204: 254.
    const hearings = [at("2026-06-01", "13"), at("2026-03-01", "01")];
    expect(daysOf(count(hearings))).toBe(254);
    expect(count([hearings[1]!])).toMatchObject({ stoppedOn: "2026-03-01", clock: { days: 50, running: false, applyOn: null, cardOn: null } });
  });

  it("leaves it as it was at a neutral code, stopped or running", () => {
    expect(count([at("2026-03-01", "02"), at("2026-04-01", "22")])).toMatchObject({ clock: { days: 50, running: false } });
    expect(daysOf(count([at("2026-03-01", "9B")]))).toBe(346);
  });

  it("reads a stop last when one day has two entries, so the count is never too long", () => {
    for (const pair of [["01", "17"], ["17", "01"]]) expect(count(pair.map((c) => at("2026-03-01", c)))).toMatchObject({ clock: { days: 50, running: false } });
  });

  it("counts nothing while a hearing already held has no code, and names its day", () => {
    expect(count([at("2026-06-01"), at("2026-03-01", "17"), at("2026-02-01")])).toEqual({ state: "missing", days: ["2026-02-01", "2026-06-01"] });
    // Neither today's hearing nor one ahead needs a code yet, and one before the filing never touched the clock.
    expect(daysOf(count([at(TODAY), at("2027-02-01"), at("2025-12-01")]))).toBe(346);
  });

  it("stops at the judge's decision, and stays stopped until a higher court sends the case back", () => {
    // Jan 10 to May 1 2026: 111 days.
    expect(count([at("2026-05-01", "8B")], { decidedOn: "2026-05-01" })).toEqual({ state: "decided", days: 111, on: "2026-05-01" });
    expect(count([at("2026-05-01")], { decidedOn: "2026-05-01" })).toEqual({ state: "decided", days: 111, on: "2026-05-01" });
    // A hearing during the appeal needs no code and changes nothing.
    expect(count([at("2026-07-01")], { decidedOn: "2026-05-01" })).toMatchObject({ state: "decided", days: 111 });
  });

  it("adds the days on appeal at a remand and runs on from it", () => {
    // 50 to the stop on Mar 1; the appeal May 1 to Oct 1 is 153; Oct 1 to Dec 22 is 82: 285.
    const r = count([at("2026-03-01", "12")], { decidedOn: "2026-05-01", remandedOn: "2026-10-01" });
    expect(r).toMatchObject({ state: "counted", appealDays: 153, clock: { days: 285, running: true, canApplyNow: true } });
    // Stopped again at a hearing on Nov 1, 31 days after the remand: 50 + 153 + 31 = 234.
    expect(count([at("2026-03-01", "12"), at("2026-11-01", "02")], { decidedOn: "2026-05-01", remandedOn: "2026-10-01" })).toMatchObject({
      stoppedOn: "2026-11-01",
      clock: { days: 234, running: false },
    });
  });

  it("ignores a decision or a remand that hasn't come, and refuses a decision before the filing", () => {
    expect(daysOf(count([], { decidedOn: "2027-01-05" }))).toBe(346);
    expect(count([], { decidedOn: "2026-05-01", remandedOn: "2027-01-05" })).toMatchObject({ state: "decided" });
    expect(count([], { decidedOn: "2026-01-05" })).toBeNull();
  });
});

describe("the count on a saved case", () => {
  it("needs the filing day, and a hearing already held or a decision", () => {
    const hearings = [at("2026-03-01", "01")];
    expect(savedCourtClock({ courtHearings: hearings }, TODAY)).toBeNull();
    expect(savedCourtClock({ i589FilingDate: FILED }, TODAY)).toBeNull();
    expect(savedCourtClock({ i589FilingDate: FILED, courtHearings: [at("2027-01-20")] }, TODAY)).toBeNull();
    expect(savedCourtClock({ i589FilingDate: FILED, courtHearings: hearings }, TODAY)).toMatchObject({ clock: { days: 50 } });
    expect(savedCourtClock({ i589FilingDate: FILED, asylumJudgeDecisionDate: "2026-05-01" }, TODAY)).toMatchObject({ state: "decided", days: 111 });
  });
});
