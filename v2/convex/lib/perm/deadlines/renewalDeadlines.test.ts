/**
 * A green card case's work permit and travel document dates in the central deadline list: the work permit card's
 * expiry, the first day its renewal can be filed (USCIS's 180 days, calculators/eadRenewal.ts) and the travel
 * document's expiry. Each applies while the I-485 is pending, and only then.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { daysBetween } from "../../time";
import { eadRenewalOpens } from "../calculators/eadRenewal";
import { buildDeadlineInput, type LooseDeadlineCaseData } from "./buildDeadlineInput";
import {
  extractActiveDeadlines,
  extractReminderDeadlines,
  getActiveDeadlineTypes,
  isFilingOpening,
  shouldRemindForDeadline,
} from "./extractActiveDeadlines";
import { hasAnyActiveDeadline, isDeadlineActive } from "./isDeadlineActive";
import { DEADLINE_TIMEZONE_RULES } from "./timezones";
import { ALL_DEADLINE_TYPES, DEADLINE_LABELS, SUPERSESSION_REASONS } from "./types";
import {
  RENEWAL_DEADLINE_LABELS,
  RENEWAL_DEADLINE_NOTES,
  RENEWAL_DEADLINE_TYPES,
  RENEWAL_OPENINGS,
  isRenewalDeadlineType,
  renewalDeadlineDate,
  renewalFieldsOf,
} from "./renewalDeadlines";

const TODAY = "2026-12-09";

/** An employment case at the I-485, filed with its work permit and travel document, both approved. */
const PENDING = {
  employerName: "Acme",
  caseStatus: "i485",
  progressStatus: "filed",
  eta9089FilingDate: "2025-01-10",
  eta9089CertificationDate: "2025-06-02",
  eta9089ExpirationDate: "2025-11-28",
  i140FilingDate: "2025-07-01",
  i485FilingDate: "2025-07-01",
  eadExpirationDate: "2027-07-31",
  apExpirationDate: "2027-03-15",
} as const;

const input = (doc: object) => buildDeadlineInput(doc as LooseDeadlineCaseData);
const central = (doc: object) => extractActiveDeadlines(input(doc), TODAY);
const brief = (doc: object) => central(doc).map((d) => [d.type, d.date, d.daysUntil]);

describe("the three kinds", () => {
  it("are named once, each by the words the lists print, and sit outside the PERM list", () => {
    expect([...RENEWAL_DEADLINE_TYPES]).toEqual(["ead_renewal_opens", "ead_expiration", "ap_expiration"]);
    expect(RENEWAL_DEADLINE_LABELS).toEqual({
      ead_renewal_opens: "Work permit renewal opens",
      ead_expiration: "Work permit card expires",
      ap_expiration: "Travel document expires",
    });
    for (const type of RENEWAL_DEADLINE_TYPES) {
      expect(DEADLINE_LABELS[type]).toBe(RENEWAL_DEADLINE_LABELS[type]);
      expect(isRenewalDeadlineType(type)).toBe(true);
      expect(ALL_DEADLINE_TYPES).not.toContain(type);
      // A USCIS filing and a card's own day: the person's day, never DOL's.
      expect(DEADLINE_TIMEZONE_RULES[type]).toBe("local");
    }
    expect(isRenewalDeadlineType("pwd_expiration")).toBe(false);
  });

  it("the renewal's first day is a filing's opening, and the only one: the travel document has no window", () => {
    expect([...RENEWAL_OPENINGS]).toEqual(["ead_renewal_opens"]);
    expect(isFilingOpening("ead_renewal_opens")).toBe(true);
    expect(isFilingOpening("ead_expiration")).toBe(false);
    expect(isFilingOpening("ap_expiration")).toBe(false);
    expect(Object.keys(RENEWAL_DEADLINE_NOTES)).toEqual(["ead_renewal_opens"]);
  });
});

describe("a pending I-485's dates", () => {
  it("lists the renewal's first day, the card's expiry and the travel document's, each counted from today", () => {
    const opens = eadRenewalOpens(PENDING.eadExpirationDate);
    expect(central(PENDING).map((d) => [d.type, d.label, d.date, d.daysUntil, d.timezoneRule])).toEqual([
      ["ead_renewal_opens", "Work permit renewal opens", opens, daysBetween(TODAY, opens), "local"],
      ["ap_expiration", "Travel document expires", "2027-03-15", daysBetween(TODAY, "2027-03-15"), "local"],
      ["ead_expiration", "Work permit card expires", "2027-07-31", daysBetween(TODAY, "2027-07-31"), "local"],
    ]);
    expect(renewalDeadlineDate("ead_renewal_opens", PENDING)).toBe(opens);
    expect(daysBetween(opens, PENDING.eadExpirationDate)).toBe(180);
  });

  it("counts an I-485 whose receipt notice is in as filed", () => {
    const { i485FilingDate: _filed, ...rest } = PENDING;
    expect(central({ ...rest, i485ReceiptDate: "2025-07-08" }).map((d) => d.type)).toEqual([
      "ead_renewal_opens",
      "ap_expiration",
      "ead_expiration",
    ]);
  });

  it("drops the renewal's first day once it has passed (the window is open), and shows a passed expiry as passed", () => {
    // The card expires in 100 days: the renewal opened 80 days ago.
    const soon = { ...PENDING, eadExpirationDate: "2027-03-19", apExpirationDate: "2026-12-01" };
    expect(brief(soon)).toEqual([
      ["ap_expiration", "2026-12-01", daysBetween(TODAY, "2026-12-01")],
      ["ead_expiration", "2027-03-19", daysBetween(TODAY, "2027-03-19")],
    ]);
    expect(daysBetween(TODAY, "2026-12-01")).toBeLessThan(0);
    // An expired card, like a PWD expired unfiled, stays as a miss until a new day is entered.
    const expired = { ...PENDING, eadExpirationDate: "2026-11-30" };
    expect(central(expired).find((d) => d.type === "ead_expiration")?.daysUntil).toBe(daysBetween(TODAY, "2026-11-30"));
  });

  it("has only the dates the case holds: no expiry, no deadline", () => {
    const { eadExpirationDate: _ead, apExpirationDate: _ap, ...none } = PENDING;
    expect(central(none)).toEqual([]);
    expect(brief({ ...none, apExpirationDate: "2027-03-15" })).toEqual([
      ["ap_expiration", "2027-03-15", daysBetween(TODAY, "2027-03-15")],
    ]);
    for (const type of RENEWAL_DEADLINE_TYPES) {
      expect(isDeadlineActive(type, input(none))).toEqual({ isActive: false, supersededReason: SUPERSESSION_REASONS.NO_DATE });
    }
  });

  it("holds for a family-based case and for one whose category needs no labor certification", () => {
    const family = { ...PENDING, caseBasis: "family", eta9089FilingDate: undefined, i140FilingDate: undefined };
    expect(central(family).map((d) => d.type)).toEqual(["ead_renewal_opens", "ap_expiration", "ead_expiration"]);
    const eb1a = { ...PENDING, ebCategory: "EB-1A" };
    expect(central(eb1a).map((d) => d.type)).toEqual(["ead_renewal_opens", "ap_expiration", "ead_expiration"]);
  });
});

describe("when the I-485 isn't pending", () => {
  const off = (doc: object) => RENEWAL_DEADLINE_TYPES.map((t) => isDeadlineActive(t, input(doc)));
  const all = (reason: string) => RENEWAL_DEADLINE_TYPES.map(() => ({ isActive: false, supersededReason: reason }));

  it("before it's filed, nothing", () => {
    const { i485FilingDate: _filed, ...unfiled } = PENDING;
    expect(central(unfiled)).toEqual([]);
    expect(off(unfiled)).toEqual(all(SUPERSESSION_REASONS.I485_NOT_FILED));
  });

  it("once it's approved or denied, nothing", () => {
    expect(central({ ...PENDING, i485ApprovalDate: "2026-11-02" })).toEqual([]);
    expect(off({ ...PENDING, i485ApprovalDate: "2026-11-02" })).toEqual(all(SUPERSESSION_REASONS.I485_APPROVED));
    expect(central({ ...PENDING, i485DenialDate: "2026-11-02" })).toEqual([]);
    expect(off({ ...PENDING, i485DenialDate: "2026-11-02" })).toEqual(all(SUPERSESSION_REASONS.I485_DENIED));
    // An approval wins over a denial on the same case, as it does for the stage.
    expect(off({ ...PENDING, i485DenialDate: "2026-10-02", i485ApprovalDate: "2026-11-02" })).toEqual(
      all(SUPERSESSION_REASONS.I485_APPROVED),
    );
  });

  it("once the card has arrived, or the case is closed (a withdrawn case is) or deleted, nothing", () => {
    expect(central({ ...PENDING, caseStatus: "complete" })).toEqual([]);
    expect(off({ ...PENDING, caseStatus: "complete" })).toEqual(all(SUPERSESSION_REASONS.GREEN_CARD_RECEIVED));
    expect(central({ ...PENDING, caseStatus: "closed" })).toEqual([]);
    expect(off({ ...PENDING, caseStatus: "closed" })).toEqual(all(SUPERSESSION_REASONS.CASE_CLOSED));
    expect(central({ ...PENDING, deletedAt: 1 })).toEqual([]);
  });

  it("never on an H-1B or H-2 case", () => {
    expect(off({ ...PENDING, caseType: "h1b" })).toEqual(all(SUPERSESSION_REASONS.WORK_VISA_CASE));
  });
});

describe("what reads the list", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${TODAY}T17:00:00Z`)); // noon Eastern
  });
  afterEach(() => vi.useRealTimers());

  it("a reminder names the renewal's first day, which the person files on, and the two expiries", () => {
    expect(extractReminderDeadlines(PENDING as unknown as LooseDeadlineCaseData).map((d) => d.type)).toEqual([
      "ead_renewal_opens",
      "ap_expiration",
      "ead_expiration",
    ]);
    expect(shouldRemindForDeadline("ead_expiration", input(PENDING))).toBe(true);
    expect(shouldRemindForDeadline("ap_expiration", input({ ...PENDING, apExpirationDate: undefined }))).toBe(false);
  });

  it("the active kinds and whether a case has any read them too", () => {
    expect(getActiveDeadlineTypes(input(PENDING))).toEqual(["ead_renewal_opens", "ead_expiration", "ap_expiration"]);
    const { eta9089ExpirationDate: _x, ...noI140Due } = PENDING;
    expect(hasAnyActiveDeadline(input(noI140Due))).toBe(true);
    expect(hasAnyActiveDeadline(input({ ...noI140Due, i485ApprovalDate: "2026-11-02" }))).toBe(false);
  });
});

describe("what the rules read", () => {
  it("carries the I-485's dates and the two expiries, each only when the case holds it", () => {
    expect(renewalFieldsOf({ ...PENDING, i485ReceiptDate: "", i485ApprovalDate: null })).toEqual({
      i485FilingDate: "2025-07-01",
      eadExpirationDate: "2027-07-31",
      apExpirationDate: "2027-03-15",
    });
    expect(input(PENDING)).toMatchObject({ i485FilingDate: "2025-07-01", eadExpirationDate: "2027-07-31" });
    // A case without them gives the rules no new key at all, not even an empty one.
    const plain = input({ caseStatus: "pwd", pwdExpirationDate: "2027-06-30" });
    for (const key of ["i485FilingDate", "i485ReceiptDate", "i485ApprovalDate", "i485DenialDate", "eadExpirationDate", "apExpirationDate"]) {
      expect(key in plain).toBe(false);
    }
  });

  it("gives no renewal day for an expiry that isn't a real day", () => {
    expect(renewalDeadlineDate("ead_renewal_opens", { eadExpirationDate: "2027-02-30" })).toBeUndefined();
    expect(central({ ...PENDING, eadExpirationDate: "2027-02-30" }).map((d) => d.type)).toEqual(["ap_expiration"]);
  });
});
