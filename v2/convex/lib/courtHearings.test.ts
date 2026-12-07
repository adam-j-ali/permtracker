/**
 * An immigration court case's hearings on a saved case: the court, picked from the courts the site's
 * /immigration-courts pages list, and each hearing's date and kind. They're private to the account: they remind the
 * person before each hearing and, if asked, go on the person's calendar. No A-number is asked for or kept, and a
 * hearing holds no free text.
 */
import { describe, expect, it } from "vitest";

import {
  COURT_DETAIL_FIELDS,
  HEARINGS_MAX,
  HEARING_DATES_OPEN,
  HEARING_KINDS,
  HEARING_KIND_LABELS,
  courtDetailsRefused,
  courtHearingsProblem,
  hearingRemindersDue,
  hearingTitle,
  upcomingHearings,
  withoutCourtDetails,
  type CourtHearing,
} from "./courtHearings";

const hearing = (date: string, kind: CourtHearing["kind"] = "master", id = `hearing-1765000000000-${date.replaceAll("-", "")}`): CourtHearing => ({
  id,
  date,
  kind,
});

describe("the kinds of hearing", () => {
  it("are three, in plain words", () => {
    expect(HEARING_KINDS).toEqual(["master", "individual", "other"]);
    expect(HEARING_KIND_LABELS).toEqual({
      master: "Master calendar hearing",
      individual: "Individual hearing (merits)",
      other: "Other hearing",
    });
  });

  it("each titles its calendar event, an other one as a court hearing", () => {
    expect(hearingTitle("master")).toBe("Master calendar hearing");
    expect(hearingTitle("individual")).toBe("Individual hearing");
    expect(hearingTitle("other")).toBe("Immigration court hearing");
  });
});

describe("the switch the Privacy Policy holds", () => {
  it("is on, since the Case Data list names the court and the hearings", () => {
    expect(HEARING_DATES_OPEN).toBe(true);
    expect(courtDetailsRefused({ immigrationCourt: "miami-florida", courtHearings: [hearing("2027-01-10")] })).toBeNull();
  });

  it("refuses a court or a hearing while off, and takes a clear or an absent field", () => {
    expect(courtDetailsRefused({ immigrationCourt: "miami-florida" }, false)).toMatch(/immigration court/);
    expect(courtDetailsRefused({ courtHearings: [hearing("2027-01-10")] }, false)).toMatch(/hearings/);
    expect(courtDetailsRefused({ immigrationCourt: null, courtHearings: [] }, false)).toBeNull();
    expect(courtDetailsRefused({ immigrationCourt: "" }, false)).toBeNull();
    expect(courtDetailsRefused({}, false)).toBeNull();
  });

  it("names the two fields it holds", () => {
    expect(COURT_DETAIL_FIELDS).toEqual(["immigrationCourt", "courtHearings"]);
  });
});

describe("what a save may keep", () => {
  it("takes a court page's address segment and real days", () => {
    expect(courtHearingsProblem({ immigrationCourt: "annandale-virginia-ann", courtHearings: [hearing("2027-02-28")] })).toBeNull();
    expect(courtHearingsProblem({})).toBeNull();
    expect(courtHearingsProblem({ immigrationCourt: null, courtHearings: [] })).toBeNull();
  });

  it("refuses a court that isn't a court page's address", () => {
    expect(courtHearingsProblem({ immigrationCourt: "Miami, Florida" })).toMatch(/court from the list/);
    expect(courtHearingsProblem({ immigrationCourt: "x".repeat(81) })).toMatch(/court from the list/);
  });

  it("refuses a day that isn't on the calendar", () => {
    expect(courtHearingsProblem({ courtHearings: [hearing("2027-02-30")] })).toMatch(/real day/);
    expect(courtHearingsProblem({ courtHearings: [hearing("01/10/2027", "master", "hearing-1765000000000-abc")] })).toMatch(/real day/);
  });

  it("refuses an id that could carry text into a calendar file, and the same id twice", () => {
    expect(courtHearingsProblem({ courtHearings: [hearing("2027-01-10", "master", "hearing-1\nSUMMARY:x")] })).toMatch(/id/);
    expect(courtHearingsProblem({ courtHearings: [hearing("2027-01-10", "master", "A123456789")] })).toMatch(/id/);
    const twice = hearing("2027-01-10");
    expect(courtHearingsProblem({ courtHearings: [twice, { ...twice, date: "2027-03-01" }] })).toMatch(/twice/);
  });

  it(`keeps at most ${HEARINGS_MAX} hearings`, () => {
    const many = Array.from({ length: HEARINGS_MAX + 1 }, (_, i) => hearing("2027-01-10", "master", `hearing-1765000000000-a${i}`));
    expect(courtHearingsProblem({ courtHearings: many.slice(0, HEARINGS_MAX) })).toBeNull();
    expect(courtHearingsProblem({ courtHearings: many })).toMatch(new RegExp(`${HEARINGS_MAX}`));
  });
});

describe("the hearings still ahead", () => {
  it("are today's and later, soonest first", () => {
    const list = [hearing("2027-03-01", "individual"), hearing("2026-12-01"), hearing("2027-01-10"), hearing("2027-01-09")];
    expect(upcomingHearings(list, "2027-01-10").map((h) => h.date)).toEqual(["2027-01-10", "2027-03-01"]);
    expect(upcomingHearings(undefined, "2027-01-10")).toEqual([]);
  });
});

describe("the reminders due today", () => {
  it("come on each reminder day before a hearing and on its day, never after", () => {
    const list = [hearing("2027-01-17"), hearing("2027-02-09", "individual"), hearing("2027-01-10", "other"), hearing("2027-01-09")];
    expect(hearingRemindersDue(list, "2027-01-10", [1, 7, 30])).toEqual([
      { hearing: list[2], daysUntil: 0 },
      { hearing: list[0], daysUntil: 7 },
      { hearing: list[1], daysUntil: 30 },
    ]);
    expect(hearingRemindersDue(list, "2027-01-11", [1, 7, 30])).toEqual([]);
  });

  it("read the person's own reminder days", () => {
    expect(hearingRemindersDue([hearing("2027-01-24")], "2027-01-10", [14])).toEqual([{ hearing: hearing("2027-01-24"), daysUntil: 14 }]);
  });
});

describe("leaving them out of what isn't the reminder or the calendar", () => {
  it("drops the court and the hearings and keeps the rest", () => {
    const doc = { _id: "c1", employerName: "Acme", immigrationCourt: "miami-florida", courtHearings: [hearing("2027-01-10")] };
    const out = withoutCourtDetails(doc);
    expect(out).toEqual({ _id: "c1", employerName: "Acme" });
    expect("immigrationCourt" in out).toBe(false);
    expect("courtHearings" in out).toBe(false);
  });
});
