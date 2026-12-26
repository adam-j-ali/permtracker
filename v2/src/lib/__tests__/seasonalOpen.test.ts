import { describe, expect, it } from "vitest";

import { lastApplicationDay, stillTaking } from "../seasonalOpen";

/** The days DOL's job site turned from ACTIVE to INACTIVE on real postings, read Dec 26 2026. */
describe("how long a seasonal job takes applications", () => {
  it.each([
    ["H-2A", "2026-09-22", "2027-04-01", "2026-12-26"],
    ["H-2A", "2026-09-10", "2027-04-10", "2026-12-25"],
    ["H-2A", "2026-08-20", "2027-05-06", "2026-12-27"],
    ["H-2B", "2027-01-16", "2027-10-13", "2026-12-26"],
    ["H-2B", "2027-01-15", "2027-11-14", "2026-12-25"],
    ["H-2B", "2027-01-17", "2027-11-17", "2026-12-27"],
  ])("%s starting %s, ending %s: last day %s", (visa, begin, end, last) => {
    expect(lastApplicationDay(visa, begin, end)).toBe(last);
  });

  it("counts the last day, and not the day after", () => {
    expect(stillTaking("2026-12-26", "2026-12-26")).toBe(true);
    expect(stillTaking("2026-12-26", "2026-12-27")).toBe(false);
  });

  it("never calls a job open when a day it needs is missing, backwards or unknown", () => {
    expect(lastApplicationDay("H-2A", "2026-12-01", null)).toBeNull();
    expect(lastApplicationDay("H-2A", "2026-12-01", "2026-11-01")).toBeNull();
    expect(lastApplicationDay("H-2B", null, "2027-01-01")).toBeNull();
    expect(lastApplicationDay("CW-1", "2026-12-01", "2027-06-01")).toBeNull();
    expect(stillTaking(null, "2026-12-26")).toBe(false);
  });
});
