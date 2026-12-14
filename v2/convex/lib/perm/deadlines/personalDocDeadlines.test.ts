/**
 * The days the person's own passport, I-94 and visa stamp end, in the central deadline list: listed on any basis until
 * the person is a permanent resident, reminded like the work permit card's expiry, and each reminder's words.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { daysBetween } from "../../time";
import { buildDeadlineInput, type LooseDeadlineCaseData } from "./buildDeadlineInput";
import { extractActiveDeadlines, extractReminderDeadlines, isFilingOpening, shouldRemindForDeadline } from "./extractActiveDeadlines";
import { hasAnyActiveDeadline, isDeadlineActive } from "./isDeadlineActive";
import { DEADLINE_TIMEZONE_RULES } from "./timezones";
import { DEADLINE_LABELS, SUPERSESSION_REASONS } from "./types";
import { PERSONAL_DOC_DEADLINE_LABELS, PERSONAL_DOC_DEADLINE_NOTES, PERSONAL_DOC_DEADLINE_TYPES } from "./personalDocDeadlines";
import { deadlineTitle, generateNotificationMessage } from "../../notificationHelpers";

const TODAY = "2026-12-09";

/** Someone at the I-140 on an employment case, with the three days kept. */
const WAITING = {
  employerName: "Acme",
  caseStatus: "i140",
  progressStatus: "filed",
  eta9089FilingDate: "2025-01-10",
  eta9089CertificationDate: "2025-06-02",
  eta9089ExpirationDate: "2025-11-28",
  i140FilingDate: "2025-07-01",
  passportExpirationDate: "2027-06-30",
  i94ExpirationDate: "2027-01-08",
  visaStampExpirationDate: "2026-12-16",
};

const central = (c: object) => extractActiveDeadlines(buildDeadlineInput(c as LooseDeadlineCaseData), TODAY);
const docs = (c: object) =>
  central(c)
    .filter((d) => (PERSONAL_DOC_DEADLINE_TYPES as readonly string[]).includes(d.type))
    .map((d) => [d.type, d.date, d.daysUntil]);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T17:00:00Z`)); // noon Eastern
});
afterEach(() => vi.useRealTimers());

describe("the three days in the central list", () => {
  it("are listed by their own names, soonest first, each counted on the person's own day", () => {
    expect(docs(WAITING)).toEqual([
      ["visa_stamp_expiration", "2026-12-16", daysBetween(TODAY, "2026-12-16")],
      ["i94_expiration", "2027-01-08", daysBetween(TODAY, "2027-01-08")],
      ["passport_expiration", "2027-06-30", daysBetween(TODAY, "2027-06-30")],
    ]);
    for (const type of PERSONAL_DOC_DEADLINE_TYPES) {
      expect(DEADLINE_LABELS[type]).toBe(PERSONAL_DOC_DEADLINE_LABELS[type]);
      expect(DEADLINE_TIMEZONE_RULES[type]).toBe("local");
      expect(isFilingOpening(type)).toBe(false);
    }
  });

  it("hold on any basis, a family case and a TPS case too, before the I-485 is even filed", () => {
    const family = { caseBasis: "family", caseStatus: "i130", progressStatus: "filed", i130FilingDate: "2025-01-01", i94ExpirationDate: "2027-01-08" };
    expect(docs(family)).toEqual([["i94_expiration", "2027-01-08", daysBetween(TODAY, "2027-01-08")]]);
    expect(hasAnyActiveDeadline(buildDeadlineInput(family as LooseDeadlineCaseData))).toBe(true);
    expect(docs({ caseBasis: "tps", caseStatus: "i485", progressStatus: "filed", passportExpirationDate: "2027-06-30" })).toHaveLength(1);
  });

  it("stay listed once passed, a real miss, until a new day is entered", () => {
    expect(docs({ ...WAITING, visaStampExpirationDate: "2026-12-01" })[0]).toEqual(["visa_stamp_expiration", "2026-12-01", -8]);
  });

  it("end once the person is a permanent resident: the I-485 approved, the card in hand, or entered on the immigrant visa", () => {
    for (const resident of [{ i485FilingDate: "2025-01-02", i485ApprovalDate: "2026-12-01" }, { cardReceivedDate: "2026-12-01" }, { usEntryDate: "2026-12-01" }, { caseStatus: "complete" }]) {
      expect(docs({ ...WAITING, ...resident })).toEqual([]);
      expect(isDeadlineActive("i94_expiration", buildDeadlineInput({ ...WAITING, ...resident } as LooseDeadlineCaseData))).toEqual({
        isActive: false,
        supersededReason: SUPERSESSION_REASONS.PERMANENT_RESIDENT,
      });
    }
    // A denied I-485 leaves them: the I-94 matters more, not less.
    expect(docs({ ...WAITING, i485FilingDate: "2025-01-02", i485DenialDate: "2026-12-01" })).toHaveLength(3);
  });

  it("end with a closed or deleted case, and a case without a day has none", () => {
    expect(docs({ ...WAITING, caseStatus: "closed" })).toEqual([]);
    expect(docs({ ...WAITING, deletedAt: 1 })).toEqual([]);
    const { passportExpirationDate: _p, ...noPassport } = WAITING;
    expect(docs(noPassport).map(([type]) => type)).toEqual(["visa_stamp_expiration", "i94_expiration"]);
    expect(shouldRemindForDeadline("passport_expiration", buildDeadlineInput(noPassport as LooseDeadlineCaseData))).toBe(false);
  });

  it("an H-1B or H-2 case keeps only its own dates", () => {
    expect(docs({ caseType: "h1b", lcaFilingDate: "2026-03-01", i94ExpirationDate: "2027-01-08" })).toEqual([]);
  });
});

describe("their reminders", () => {
  it("are on the reminder list, each with its day", () => {
    expect(
      extractReminderDeadlines(WAITING as LooseDeadlineCaseData)
        .filter((d) => (PERSONAL_DOC_DEADLINE_TYPES as readonly string[]).includes(d.type))
        .map((d) => [d.type, d.date]),
    ).toEqual([
      ["visa_stamp_expiration", "2026-12-16"],
      ["i94_expiration", "2027-01-08"],
      ["passport_expiration", "2027-06-30"],
    ]);
  });

  it("say the I-94 is the one that matters for status, and a visa stamp's end isn't, in one plain line each", () => {
    expect(deadlineTitle("i94_expiration", 30)).toBe("I-94 expires in 30 days");
    expect(deadlineTitle("visa_stamp_expiration", 7)).toBe("Visa stamp expires in 7 days");
    expect(deadlineTitle("passport_expiration", -1)).toBe("Passport expired");
    const message = (deadlineType: "i94_expiration" | "visa_stamp_expiration" | "passport_expiration", daysUntilDeadline: number, deadlineDate: string) =>
      generateNotificationMessage("deadline_reminder", { deadlineType, daysUntilDeadline, deadlineDate, caseLabel: "your case" });
    expect(message("i94_expiration", 30, "2027-01-08")).toBe(`I-94 for your case expires on January 8, 2027. ${PERSONAL_DOC_DEADLINE_NOTES.i94_expiration}`);
    expect(PERSONAL_DOC_DEADLINE_NOTES.i94_expiration).toMatch(/matters most for your status/);
    expect(message("visa_stamp_expiration", 7, "2026-12-16")).toBe(
      `Visa stamp for your case expires on December 16, 2026. ${PERSONAL_DOC_DEADLINE_NOTES.visa_stamp_expiration}`,
    );
    expect(PERSONAL_DOC_DEADLINE_NOTES.visa_stamp_expiration).toMatch(/doesn't end your stay/);
    // The passport's needs no line.
    expect(message("passport_expiration", 1, "2026-12-10")).toBe("Passport for your case expires tomorrow (December 10, 2026).");
  });
});
