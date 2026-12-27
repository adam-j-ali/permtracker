import { describe, expect, it } from "vitest";

import { expectedStage, SOON_DAYS, withStage } from "../expectedStage";
import { MAX_BAND_DAYS } from "../perm/calculators/decisionPace";
import { addDaysToISO } from "../dateValidation";

const TODAY = "2026-12-27";
const day = (n: number) => addDaysToISO(TODAY, n);
/** A window opening `from` days from today and closing `to` days from it. */
const opening = (from: number, to: number) => ({ opens: day(from), to: day(to) });

describe("expectedStage", () => {
  it("turns soon on the first day the window is within reach, and says nothing the day before", () => {
    expect(expectedStage(opening(SOON_DAYS + 1, 40), TODAY)).toBeNull();
    expect(expectedStage(opening(SOON_DAYS, 40), TODAY)).toBe("soon");
    expect(expectedStage(opening(2, 40), TODAY)).toBe("soon");
  });

  it("is any day now from the eve of the first day through the last, then late the day after", () => {
    expect(expectedStage(opening(1, 20), TODAY)).toBe("any-day");
    expect(expectedStage(opening(0, 20), TODAY)).toBe("any-day");
    expect(expectedStage(opening(-20, 0), TODAY)).toBe("any-day");
    expect(expectedStage(opening(-20, -1), TODAY)).toBe("late");
  });

  it("reads a window of one day the same way", () => {
    expect(expectedStage(opening(2, 2), TODAY)).toBe("soon");
    expect(expectedStage(opening(0, 0), TODAY)).toBe("any-day");
    expect(expectedStage(opening(-1, -1), TODAY)).toBe("late");
  });

  it("never calls a wide window near, and still says when it's over", () => {
    expect(expectedStage(opening(-5, -5 + MAX_BAND_DAYS), TODAY)).toBe("any-day");
    expect(expectedStage(opening(-5, -4 + MAX_BAND_DAYS), TODAY)).toBeNull();
    expect(expectedStage(opening(5, 900), TODAY)).toBeNull();
    expect(expectedStage(opening(-900, -1), TODAY)).toBe("late");
  });

  it("gives a window that wasn't tested near its day no near word, only the late one", () => {
    expect(expectedStage({ to: day(3) }, TODAY)).toBeNull();
    expect(expectedStage({ to: day(0), opens: null }, TODAY)).toBeNull();
    expect(expectedStage({ to: day(-1) }, TODAY)).toBe("late");
  });

  it("calls a case DOL's line has passed late, though its range opens tomorrow", () => {
    expect(expectedStage({ ...opening(1, 20), passed: true }, TODAY)).toBe("late");
  });

  it("puts the stage's words before a line that has no room for the sign", () => {
    expect(withStage("late", "A decision was likely by Dec 1, 2026.")).toBe("Later than expected. A decision was likely by Dec 1, 2026.");
    expect(withStage(null, "Likely decided around March 2027.")).toBe("Likely decided around March 2027.");
  });

  it("says nothing with no window: a decided case, one nothing dates", () => {
    expect(expectedStage(null, TODAY)).toBeNull();
    expect(expectedStage(undefined, TODAY)).toBeNull();
  });
});
