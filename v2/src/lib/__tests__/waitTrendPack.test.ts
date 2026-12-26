import { describe, expect, it } from "vitest";

import { packTrend, unpackTrend } from "@/lib/waitTrendPack";
import type { SeriesMonth } from "@/lib/pwdNow";

describe("the packed wait trend", () => {
  it("comes back as it went, across a year's end, with a gap, our own months and one under way", () => {
    const series: SeriesMonth[] = [
      { m: "2025-09", n: 900, p25: 480, p50: 501.5, p75: 530, from: "files" },
      { m: "2025-10", gap: true },
      { m: "2025-11", gap: true },
      { m: "2025-12", n: 1, p25: 0, p50: 0, p75: 0, from: "sweep" },
      { m: "2026-01", n: 40, p25: 1, p50: 2, p75: 3, from: "sweep", partial: true },
    ];
    expect(unpackTrend(packTrend(series))).toEqual(series);
  });
});
