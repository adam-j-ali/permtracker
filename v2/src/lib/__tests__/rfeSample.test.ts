import { describe, expect, it } from "vitest";

import { rfeMargin, rfeWait } from "@/lib/rfeSample";
import type { StepTime, StepTimesDoc } from "@/lib/uscisSteps";

const fig = (over: Partial<StepTime>): StepTime => ({
  form: "I-140", office: null, id: "evidence-decided", from: "evidence", to: "decided", reported: null, entered: 5057, reached: 93,
  skipped: 0, observedDays: 33, p25: null, median: null, medianLow: null, medianHigh: null, p75: null, curve: [], ...over,
});
const doc = (...figures: StepTime[]): StepTimesDoc => ({ as_of: "2026-12-21", since: "2026-11-25", days: 26, figures });

describe("the wait after a request for evidence", () => {
  it("gives the newest point enough requests were followed to, never a thinner one", () => {
    const wait = rfeWait(doc(fig({ curve: [[0, 716, 0], [28, 564, 46], [32, 57, 24]] })), "I-140");
    expect(wait).toMatchObject({ kind: "by", days: 28, watched: 564 });
    expect(wait?.kind === "by" && wait.pct.toFixed(1)).toBe("8.2");
  });

  it("gives the median once there is one, and nothing from too few or another form or office", () => {
    expect(rfeWait(doc(fig({ median: 32, medianLow: 29 })), "I-140")).toEqual({ kind: "median", days: 32, low: 29, high: null, watched: 5057 });
    expect(rfeWait(doc(fig({ curve: [[0, 716, 0], [7, 40, 2]] })), "I-140")).toBeNull();
    expect(rfeWait(doc(fig({ office: "Texas", median: 32 })), "I-140")).toBeNull();
    expect(rfeWait(null, "I-140")).toBeNull();
  });

  it("rounds a margin up, from the wider side", () => {
    expect(rfeMargin({ share: 6.3, low: 5.41, high: 7.2 })).toBe(0.9);
    expect(rfeMargin({ share: 1.16, low: 1.07, high: 1.24 })).toBe(0.1);
  });
});
