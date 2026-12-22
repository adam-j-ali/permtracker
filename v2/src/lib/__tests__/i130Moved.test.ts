import { describe, expect, it } from "vitest";

import { i130Move, i130MovedAnswer, officePace } from "../i130Moved";

const q = (quarterEnd: string, centers: number, field: number, total: number) => ({ quarterEnd, centers, field, total });
const REAL = [
  q("2025-12-31", 2057451, 278432, 2348518),
  q("2026-03-31", 2059164, 287655, 2359470),
  q("2026-06-30", 140610, 2251141, 2404546),
  q("2026-09-30", 34126, 2436587, 2483356),
];

describe("i130Move", () => {
  it("finds the quarter the service centers emptied and says it from USCIS's counts", () => {
    const m = i130Move(REAL)!;
    expect(m.before.quarterEnd).toBe("2026-03-31");
    expect(i130MovedAnswer(m)).toBe(
      "USCIS moved nearly all of them. On March 31, 2026 its service centers held 2,059,164 waiting I-130s, 87% of them. By September 30, 2026 they held 34,126, and field offices held 2,436,587, 98%.");
  });
  it("says nothing when they haven't moved", () => {
    expect(i130Move(REAL.slice(0, 2))).toBeNull();
    expect(i130Move([])).toBeNull();
  });
  it("sets an office's decisions against its pile, never from a withheld count", () => {
    expect(officePace({ approved: 1625, denied: 266, pending: 86866 })).toMatchObject({ decided: 1891, pending: 86866 });
    expect(officePace({ approved: null, denied: 266, pending: 86866 })).toBeNull();
  });
});
