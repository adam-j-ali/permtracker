/**
 * The filing month follow's rules: the server's months read by the pages' own reached rule, the months a person may
 * pick, and and what the one email links to.
 */
import { describe, expect, it } from "vitest";

import { formReached, type SampleMonthsDoc } from "@convex/lib/sampleMonths";
import { followableMonths, isReached, monthFollowRefusal, monthTarget, parseMonthUpdate } from "@convex/lib/monthAlerts";

const fig = (decided: number, counted = 100) => ({
  counted,
  drawn_cases: counted,
  groups: {
    approved: { share: decided, low: decided, high: decided, count: Math.round(decided * counted) },
    waiting: { share: 1 - decided, low: 1 - decided, high: 1 - decided, count: counted - Math.round(decided * counted) },
  },
});

const BODY = {
  asOf: "2026-12-13",
  by_month: {
    "2026-08": { _walked_share: 0, "I-765": fig(0.9), "I-485": fig(0.7) },
    "2026-09": { _walked_share: 0, "I-765": fig(0.6), "I-485": fig(0.8, 20) },
    "2026-10": { _walked_share: 0, "I-765": fig(0.3), "N-400": fig(1) },
    "2026-12": { _walked_share: 0, "I-765": fig(0) },
  },
};

describe("the server's months", () => {
  it("reach the month the pages print, by the same rule", () => {
    const parsed = parseMonthUpdate(BODY)!;
    const doc = { as_of: BODY.asOf, groups: [], by_month: BODY.by_month } as unknown as SampleMonthsDoc;
    const i765 = parsed.forms.find((f) => f.form === "I-765")!;
    expect(i765).toEqual({ form: "I-765", reached: formReached(doc, "I-765")!.reached.month, newest: "2026-12" });
    expect(i765.reached).toBe("2026-09");
    // Too few cases in September to count: the I-485 has reached August.
    expect(parsed.forms.find((f) => f.form === "I-485")!.reached).toBe("2026-08");
    expect(parsed.forms.find((f) => f.form === "I-130")).toEqual({ form: "I-130", reached: null, newest: null });
  });

  it("are refused whole when misshapen", () => {
    expect(parseMonthUpdate(null)).toBeNull();
    expect(parseMonthUpdate({ ...BODY, asOf: "December" })).toBeNull();
    expect(parseMonthUpdate({ ...BODY, by_month: { "2026-13": {} } })).toBeNull();
  });
});

describe("the months a person may follow", () => {
  const doc = { as_of: BODY.asOf, groups: [], by_month: BODY.by_month } as unknown as SampleMonthsDoc;

  it("are the months the sample holds that USCIS hasn't reached, the filling month too, newest first", () => {
    expect(followableMonths(doc, "I-765")).toEqual(["2026-12", "2026-10"]);
    expect(isReached("2026-09", "2026-09")).toBe(true);
    expect(isReached("2026-10", null)).toBe(false);
  });

  it("refuse in plain words a month already reached or not yet held", () => {
    const state = { reached: "2026-09", newest: "2026-12" };
    expect(monthFollowRefusal("I-765", "2026-10", state, "2026-12")).toBeNull();
    expect(monthFollowRefusal("I-765", "2026-09", state, "2026-12")).toBe(
      "USCIS has already reached I-765s filed in September 2026, so there's nothing to wait for.",
    );
    expect(monthFollowRefusal("I-765", "2027-01", state, "2026-12")).toMatch(/doesn't hold I-765s filed in January 2027 yet/);
    expect(monthFollowRefusal("I-765", "2026-10", null, "2026-12")).toBe("We don't have figures for I-765s yet.");
  });

});

describe("the one email", () => {
  it("sends an N-400 follower to their field office's line and says offices differ", () => {
    const n400 = monthTarget("N-400")!;
    expect(n400.links("2025-09").map(([, path]) => path)).toEqual(["/uscis-processing-times/n-400/2025-09", "/n400-by-field-office"]);
    expect(n400.news("2025-09", "2025-09", "2026-12-13")[1]).toContain("field offices and service centers each move at their own pace");
    expect(monthTarget("N-600")).toBeNull();
  });
});
