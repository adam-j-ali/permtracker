import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PLAN_STAGES } from "./perm/calculators/greenCardPlan";
import {
  ADD_NUMBER_LINE,
  type DaySevenPrefs,
  daySevenContent,
  daySevenSubject,
  signupDayFor,
} from "./daySeven";

/**
 * The day-7 email's words, worked out from the account's own cases: the waiting side's road (the step it's on, what
 * happens on that step, and what we watch), the case manager's cases (how many, the next deadline, what we watch), or
 * a short version for an account with no case of its own (none, or only the onboarding sample).
 */

const TODAY = "2026-12-14";

// The central deadline rules read the clock: hold it at mid-morning Eastern on TODAY.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
});
afterAll(() => {
  vi.useRealTimers();
});
const PREFS: DaySevenPrefs = { watchSavedCases: true, statusEmails: false, deadlineReminders: true, mondayEveryWeek: false };

type Row = Record<string, unknown> & { _id: string; _creationTime: number; caseStatus: string };
const row = (id: string, fields: Record<string, unknown> = {}): Row => ({
  _id: id,
  _creationTime: 1,
  caseStatus: "pwd",
  employerName: "",
  beneficiaryIdentifier: "",
  ...fields,
});

const detailOf = (key: string) => PLAN_STAGES.find((s) => s.key === key)!.detail.split(". ")[0]!.replace(/\.?$/, ".");

const content = (side: "waiting" | "managing", cases: Row[], prefs: Partial<DaySevenPrefs> = {}) =>
  daySevenContent({ side, name: "Jordan", cases: cases as never, prefs: { ...PREFS, ...prefs }, today: TODAY });

describe("signupDayFor: the sign-up day whose accounts are owed their email today", () => {
  it("is the Eastern day seven days before", () => {
    // Arrange, Act, Assert
    expect(signupDayFor("2026-12-14")).toBe("2026-12-07");
    expect(signupDayFor("2027-01-03")).toBe("2026-12-27");
  });
});

describe("daySevenContent: never written around the sample", () => {
  it("gives an account whose only case is the onboarding sample the version that invites adding one", () => {
    // Arrange
    const cases = [row("sample", { isSample: true, caseStatus: "recruitment" })];
    // Act
    const out = content("managing", cases);
    // Assert
    expect(out).toMatchObject({ side: "managing", body: { kind: "none" } });
  });

  it("gives an account with no case at all the short version", () => {
    expect(content("waiting", [])).toEqual({ side: "waiting", name: "Jordan", body: { kind: "none" } });
    expect(content("managing", [])).toEqual({ side: "managing", name: "Jordan", body: { kind: "none" } });
  });

  it("leaves a deleted case out as if it weren't there", () => {
    expect(content("waiting", [row("gone", { deletedAt: 5, ownRoad: true })])).toEqual({
      side: "waiting",
      name: "Jordan",
      body: { kind: "none" },
    });
  });
});

describe("daySevenContent: the waiting side's road", () => {
  it("names the road, the step it's on as its page does, and what happens on that step", () => {
    // Arrange: an I-140 filed and not yet decided
    const mine = row("mine", { ownRoad: true, caseStatus: "i140", i140FilingDate: "2026-11-02", i140ReceiptNumber: "IOE0000000034" });
    // Act
    const out = content("waiting", [mine]);
    // Assert
    expect(out?.body).toEqual({
      kind: "road",
      title: "Your green card",
      step: "Now: I-140",
      track: { states: ["now", "ahead", "ahead", "ahead"], next: "Visa availability" },
      normal: detailOf("i140"),
      watch: [],
      href: "/cases/mine",
    });
  });

  it("says DOL's record is checked, and how a change reaches them, when the case carries a DOL number", () => {
    const filed = row("mine", { ownRoad: true, caseStatus: "eta9089", eta9089FilingDate: "2026-10-01", caseNumber: "G-100-26274-123456" });
    expect((content("waiting", [filed])?.body as { watch: string[] }).watch).toEqual([
      "We check DOL's record for this case, and a change shows in your notifications the day we see it.",
    ]);
    expect((content("waiting", [filed], { statusEmails: true })?.body as { watch: string[] }).watch).toEqual([
      "We check DOL's record for this case and email you the day its status changes.",
    ]);
  });

  it("asks for the DOL number on a PERM step that has none, and says nothing it can't do when checks are off", () => {
    const early = row("mine", { ownRoad: true, caseStatus: "pwd", pwdFilingDate: "2026-11-20" });
    expect((content("waiting", [early])?.body as { watch: string[] }).watch).toEqual([ADD_NUMBER_LINE]);
    expect((content("waiting", [early], { watchSavedCases: false })?.body as { watch: string[] }).watch).toEqual([]);
  });

  it("checks nothing for a case the person switched off", () => {
    const off = row("mine", { ownRoad: true, caseStatus: "eta9089", eta9089FilingDate: "2026-10-01", caseNumber: "G-100-26274-123456", watchEnabled: false });
    expect((content("waiting", [off])?.body as { watch: string[] }).watch).toEqual([]);
  });

  it("names the Monday summary only when it goes every week", () => {
    const mine = row("mine", { ownRoad: true, caseStatus: "i140", i140FilingDate: "2026-11-02" });
    expect((content("waiting", [mine], { mondayEveryWeek: true })?.body as { watch: string[] }).watch).toEqual([
      "Each Monday, your summary email shows where it stands.",
    ]);
  });

  it("takes the person's own road before a family member's, and a spouse's when it's the only one", () => {
    const spouse = row("spouse", { householdRole: "spouse", caseStatus: "i140", i140FilingDate: "2026-11-02" });
    const mine = row("mine", { ownRoad: true, caseStatus: "i140", i140FilingDate: "2026-11-02", _creationTime: 2 });
    expect((content("waiting", [spouse, mine])?.body as { title: string }).title).toBe("Your green card");
    expect((content("waiting", [spouse])?.body as { title: string }).title).toBe("Your spouse's green card");
  });

  it("promises a waiting person's own case an email before each deadline only once those emails go out", () => {
    // Arrange: their own H-1B, so there's no road to write about
    const cases = [row("mine", { ownRoad: true, caseType: "h1b", caseStatus: "i140" })] as never;
    const watch = (recruitment: boolean) =>
      daySevenContent({ side: "waiting", name: "Jordan", cases, prefs: PREFS, today: TODAY, switches: { n400: false, opt: false, recruitment, ownWords: true } })!.body;
    const line = "We email you before each deadline, worked out from the dates you enter.";
    // Act, Assert
    expect(watch(false)).toMatchObject({ kind: "cases", watch: expect.not.arrayContaining([line]) });
    expect(watch(true)).toMatchObject({ kind: "cases", watch: expect.arrayContaining([line]) });
  });

  it("falls back to the cases version when the account keeps no green card road", () => {
    const h1b = row("visa", { caseType: "h1b", ownVisa: true, caseStatus: "pwd" });
    expect(content("waiting", [h1b])?.body.kind).toBe("cases");
  });
});

describe("daySevenContent: the case manager's cases", () => {
  it("counts the cases saved, never the sample, and names the next deadline with its case", () => {
    // Arrange: a wage determination expiring in three weeks, beside the sample
    const sample = row("sample", { isSample: true, caseStatus: "recruitment", pwdExpirationDate: "2026-12-20" });
    const acme = row("acme", {
      caseStatus: "pwd",
      employerName: "Acme Corp",
      beneficiaryIdentifier: "A. Person",
      pwdFilingDate: "2026-06-01",
      pwdDeterminationDate: "2026-09-01",
      pwdExpirationDate: "2027-01-04",
    });
    // Act
    const out = content("managing", [sample, acme]);
    // Assert
    expect(out?.body).toEqual({
      kind: "cases",
      count: 1,
      next: { what: "PWD expiration", caseName: "A. Person at Acme Corp", day: "Monday, January 4", href: "/cases/acme" },
      watch: ["We email you before each deadline, worked out from the dates you enter."],
    });
  });

  it("counts the cases with a DOL number that are checked, and drops the reminders line when reminders are off", () => {
    const one = row("one", { caseStatus: "eta9089", eta9089FilingDate: "2026-10-01", caseNumber: "G-100-26274-123456" });
    const two = row("two", { caseStatus: "eta9089", eta9089FilingDate: "2026-10-02", caseNumber: "G-100-26275-123457" });
    const three = row("three", { caseStatus: "pwd" });
    const out = content("managing", [one, two, three], { deadlineReminders: false, statusEmails: true });
    expect(out?.body).toMatchObject({
      kind: "cases",
      count: 3,
      watch: ["We check DOL's record for the 2 cases with a DOL case number and email you the day one changes."],
    });
  });

  it("names no deadline when none is ahead", () => {
    const quiet = row("quiet", { caseStatus: "i140", i140FilingDate: "2026-11-02" });
    expect(content("managing", [quiet])?.body).toMatchObject({ kind: "cases", count: 1, next: null });
  });
});

describe("daySevenSubject", () => {
  it("speaks to each version in a few plain words", () => {
    const road = content("waiting", [row("mine", { ownRoad: true, caseStatus: "i140", i140FilingDate: "2026-11-02" })])!;
    const cases = content("managing", [row("acme", { caseStatus: "pwd" })])!;
    const none = content("waiting", [])!;
    expect(daySevenSubject(road)).toBe("A week in: where your green card stands");
    expect(daySevenSubject(cases)).toBe("A week in: your cases and what's next");
    expect(daySevenSubject({ ...cases, side: "waiting" })).toBe("A week in: where your case stands");
    expect(daySevenSubject(none)).toBe("A week in: how's PERM Tracker working for you?");
  });

  it("never exclaims or uses a dash for a pause", () => {
    for (const s of [
      daySevenSubject(content("waiting", [])!),
      daySevenSubject(content("managing", [row("a", { caseStatus: "pwd" })])!),
    ]) {
      expect(s).not.toMatch(/[!—–]/);
    }
  });
});
