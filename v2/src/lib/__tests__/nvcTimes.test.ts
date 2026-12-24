import { describe, expect, it } from "vitest";

import { NVC_STEPS, nvcReaches, nvcStepsIn, nvcWeeks } from "../nvcTimes";

const [cases, documents, questions] = NVC_STEPS as [(typeof NVC_STEPS)[number], (typeof NVC_STEPS)[number], (typeof NVC_STEPS)[number]];
const newest = { asOf: "2026-12-21", createdThrough: "2026-12-14", reviewedThrough: "2026-10-08", creationLagDays: 7, reviewLagDays: 74, inquiriesThrough: "2026-12-15", inquiryLagDays: 6 };
const older = { asOf: "2026-12-07", createdThrough: "2026-11-02", reviewedThrough: "2026-09-24", creationLagDays: 35, reviewLagDays: 74 };
const oldest = { asOf: "2026-10-26", createdThrough: "2026-10-17", reviewedThrough: "2026-08-18", creationLagDays: 9, reviewLagDays: 69 };
const readings = [newest, older, oldest];

describe("when the National Visa Center reaches a day", () => {
  it("has reached every day up to the one State's page gives, that day included", () => {
    expect(nvcReaches(documents, "2026-10-08", readings)).toEqual({ reached: true, through: "2026-10-08" });
    expect(nvcReaches(documents, "2026-07-01", readings)).toMatchObject({ reached: true });
  });

  it("adds the days behind to a later day, with the quickest and slowest recent weeks at the ends", () => {
    expect(nvcReaches(documents, "2026-11-01", readings)).toEqual({ reached: false, through: "2026-10-08", on: "2027-01-14", from: "2027-01-09", to: "2027-01-14" });
  });

  it("never names a day the page has already ruled out", () => {
    // December 15 plus 7 days is December 22; plus the quickest pace it can't be before the day after the page.
    expect(nvcReaches(cases, "2026-12-15", readings)).toEqual({ reached: false, through: "2026-12-14", on: "2026-12-22", from: "2026-12-22", to: "2027-01-19" });
    expect(nvcReaches(questions, "2026-12-16", [{ ...newest, inquiryLagDays: 1 }])).toMatchObject({ on: "2026-12-22", from: "2026-12-22" });
  });

  it("is silent where State's page gives nothing", () => {
    expect(nvcReaches(questions, "2026-12-16", [older])).toBeNull();
    expect(nvcReaches(cases, "2026-12-16", [])).toBeNull();
    expect(nvcStepsIn(older).map((s) => s.key)).toEqual(["cases", "documents"]);
    expect(nvcWeeks(questions, readings)).toEqual([{ asOf: "2026-12-21", lag: 6 }]);
  });
});
