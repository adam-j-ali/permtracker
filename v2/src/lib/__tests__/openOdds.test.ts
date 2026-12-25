import { describe, expect, it } from "vitest";

import { bestLine, formOdds, oddsHeadline, oddsLine, oddsOf, oneIn, orderLine, runWords, type OpenOddsDoc } from "../openOdds";

/** Shares are of the cases still waiting when the span began, a small month is never shown, and no line forecasts. */
const doc: OpenOddsDoc = {
  from: "2026-11-30",
  to: "2026-12-19",
  forms: {
    "I-485": [
      ["2025-05", 1000, 10, 5],
      ["2025-06", 1000, 10, 0],
      ["2025-07", 1000, 10, 0],
      ["2026-05", 1000, 80, 4],
      ["2026-06", 1000, 80, 0],
      ["2026-07", 1000, 80, 0],
      ["2026-08", 40, 20, 0],
    ],
    "I-539": [["2026-01", 300, 3, 0]],
  },
};

describe("openOdds", () => {
  it("leaves out a month with too few waiting", () => {
    expect(oddsOf(doc, "I-485", "2026-08")).toBeNull();
    expect(oddsOf(doc, "I-485", "2026-07")).toMatchObject({ waiting: 1000, approved: 80 });
    expect(oddsOf(null, "I-485", "2026-07")).toBeNull();
  });

  it("sets the fastest three months beside the same months a year earlier", () => {
    const o = formOdds(doc, "I-485")!;
    expect(o.best).toEqual({ from: "2026-05", to: "2026-07", waiting: 3000, approved: 240 });
    expect(o.yearOlder).toEqual({ from: "2025-05", to: "2025-07", waiting: 3000, approved: 30 });
    expect(bestLine(o)).toBe("I-485s filed May to July 2026 are moving fastest");
    expect(orderLine(o)).toBe("89% of the I-485s approved were filed after November 2025, while 2,965 filed by then were still waiting.");
    expect(formOdds(doc, "I-539")).toBeNull();
  });

  it("says one month in full, with the ones that ended another way", () => {
    const m = oddsOf(doc, "I-485", "2025-05")!;
    expect(oddsHeadline(doc, m)).toBe("About 1 in 100 were approved in 20 days");
    expect(oddsLine(doc, "I-485", m)).toBe(
      "We check 1,000 I-485s filed in May 2025 that were still waiting on November 30, 2026. By December 19, 2026, 10 (1.0%) were approved, and 5 ended another way, such as a denial.",
    );
    expect(oddsHeadline(doc, { month: "2025-05", waiting: 500, approved: 0, ended: 0 })).toBe("None were approved in 20 days");
  });

  it("rounds one in many only as far as it stays true", () => {
    expect([oneIn(80, 1000), oneIn(3, 100), oneIn(1, 640), oneIn(60, 100), oneIn(0, 5)]).toEqual(["1 in 13", "1 in 35", "1 in 640", null, null]);
    expect(runWords({ from: "2025-11", to: "2026-01" })).toBe("November 2025 to January 2026");
  });
});
