import { describe, expect, it } from "vitest";

import { formatUTC } from "../dates";
import { daysBetween } from "../../time";
import {
  EAD_RENEWAL_EARLIEST_DAYS,
  EAD_RENEWAL_LATEST_ADVISED_DAYS,
  EAD_RENEWAL_NOTE,
  eadRenewalOpens,
} from "./eadRenewal";
import { addDaysUTC } from "../dates/dateUtils";

/** The central helpers' own answer: the expiry read as a UTC day, the 180 days taken off, written back as a day. */
function expected(expiry: string): string {
  const [y, m, d] = expiry.split("-").map(Number) as [number, number, number];
  return formatUTC(addDaysUTC(new Date(Date.UTC(y, m - 1, d)), -EAD_RENEWAL_EARLIEST_DAYS));
}

describe("when a work permit renewal can first be filed", () => {
  it("is USCIS's 180 days before the card expires, its advice to file at least 90 before kept beside it", () => {
    expect(EAD_RENEWAL_EARLIEST_DAYS).toBe(180);
    expect(EAD_RENEWAL_LATEST_ADVISED_DAYS).toBe(90);
  });

  it("is the expiry less 180 calendar days, by the central date helpers", () => {
    for (const expiry of ["2027-05-31", "2026-12-09", "2028-03-01", "2027-01-01"]) {
      const opens = eadRenewalOpens(expiry);
      // The helpers' own answer, and the distance the central day count measures between the two days.
      expect(opens).toBe(expected(expiry));
      expect(daysBetween(opens, expiry)).toBe(EAD_RENEWAL_EARLIEST_DAYS);
    }
  });

  it("counts across a leap day as the calendar does", () => {
    // 2028 is a leap year: the 180 days back from August 1 2028 pass February 29.
    expect(daysBetween(eadRenewalOpens("2028-08-01"), "2028-08-01")).toBe(180);
    expect(eadRenewalOpens("2028-08-01")).toBe(expected("2028-08-01"));
  });

  it("refuses a value that isn't a real day, so a list never shows a made-up date", () => {
    expect(() => eadRenewalOpens("2027-02-30")).toThrow();
    expect(() => eadRenewalOpens("May 2027")).toThrow();
  });

  it("says both of USCIS's numbers plainly, and nothing more", () => {
    expect(EAD_RENEWAL_NOTE).toBe(
      "USCIS generally recommends filing Form I-765 to renew a work permit up to 180 days before the card expires, and says to file at least 90 days before.",
    );
  });
});
