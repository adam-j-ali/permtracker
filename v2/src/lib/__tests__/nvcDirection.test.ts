import { describe, expect, it } from "vitest";

import { nvcDirection } from "../nvcDirection";

const weeks = (...lags: number[]) => lags.map((lag, i) => ({ asOf: new Date(Date.UTC(2026, 11, 21 - 7 * i)).toISOString().slice(0, 10), lag }));

describe("which way the National Visa Center's wait is going", () => {
  it("compares with four weeks ago, never last week", () => {
    expect(nvcDirection(weeks(7, 13, 35, 28, 21))).toMatchObject({ dir: "down", tone: "good", text: "14 days faster than a month ago" });
    expect(nvcDirection(weeks(74, 74, 74, 74, 70))).toMatchObject({ dir: "up", tone: "bad", text: "4 days slower than a month ago" });
  });

  it("a day or two is no change", () => {
    expect(nvcDirection(weeks(72, 60, 60, 60, 70))).toMatchObject({ dir: "level", tone: "neutral" });
  });

  it("says nothing with no reading about a month old", () => {
    expect(nvcDirection(weeks(6))).toBeNull();
    expect(nvcDirection(weeks(6, 7, 9))).toBeNull();
    expect(nvcDirection([{ asOf: "2026-12-21", lag: 7 }, { asOf: "2026-08-03", lag: 40 }])).toBeNull();
    expect(nvcDirection([])).toBeNull();
  });
});
