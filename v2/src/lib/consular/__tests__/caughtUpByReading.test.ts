/** How many posts were caught up on employment cases at each State update, by the same rule as today's figure. */
import { describe, expect, it } from "vitest";

import { caughtUpByReading } from "@/lib/consular/scheduling";

describe("caughtUpByReading", () => {
  it("counts each update's posts, and those scheduling employment cases in that update's own month", () => {
    const got = caughtUpByReading([
      { as_of: "2026-07-08", post_key: "a", category: "employment", month: "2026-07" },
      { as_of: "2026-07-08", post_key: "a", category: "family", month: "2025-01" },
      { as_of: "2026-07-08", post_key: "b", category: "employment", month: "2026-05" },
      { as_of: "2026-11-06", post_key: "a", category: "employment", month: "2026-11" },
      { as_of: "2026-11-06", post_key: "b", category: "employment", month: "2026-11" },
      { as_of: "2026-11-06", post_key: "c", category: "employment", month: null },
    ]);
    expect(got).toEqual([
      { asOf: "2026-07-08", caughtUp: 1, listed: 2 },
      { asOf: "2026-11-06", caughtUp: 2, listed: 3 },
    ]);
  });

  it("returns the updates oldest first whatever order the rows come in", () => {
    const got = caughtUpByReading([
      { as_of: "2026-11-06", post_key: "a", category: "employment", month: "2026-11" },
      { as_of: "2026-07-08", post_key: "a", category: "employment", month: "2026-07" },
    ]);
    expect(got.map((r) => r.asOf)).toEqual(["2026-07-08", "2026-11-06"]);
  });
});
