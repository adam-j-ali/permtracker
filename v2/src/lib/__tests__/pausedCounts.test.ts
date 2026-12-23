import { describe, expect, it } from "vitest";

import { SEVENTY_FIVE_KEYS } from "@/lib/consular/facts";
import { PAUSED_KEY_BY_CODE, pausedCounts, pausedLine } from "@/lib/consular/pausedCounts";

const got = [
  { month: "2026-08", key: "nigeria", n: 80 },
  { month: "2026-09", key: "nigeria", n: 120 },
  { month: "2026-09", key: "nepal", n: 1 },
];

describe("the 75 countries' newest month", () => {
  it("has a two-letter code for every country on the list, and no other", () => {
    expect([...Object.values(PAUSED_KEY_BY_CODE)].sort()).toEqual([...SEVENTY_FIVE_KEYS].sort());
  });

  it("words the newest month with the change from the month before", () => {
    const counts = pausedCounts(got, SEVENTY_FIVE_KEYS)!;
    expect(pausedLine(counts, "nigeria", "Nigeria")).toBe(
      "State issued 120 immigrant visas charged to Nigeria in September 2026, up from 80 in August 2026.",
    );
    // A posted month with no row for a country is none issued.
    expect(pausedLine(counts, "nepal", "Nepal")).toBe("State issued 1 immigrant visa charged to Nepal in September 2026, up from 0 in August 2026.");
  });

  it("says nothing for a country off the list, or when State has posted no month", () => {
    expect(pausedLine(pausedCounts(got, SEVENTY_FIVE_KEYS)!, "india", "India")).toBeNull();
    expect(pausedCounts([], SEVENTY_FIVE_KEYS)).toBeNull();
  });

  it("leaves the change out when the month before isn't posted", () => {
    const counts = pausedCounts(got.filter((r) => r.month === "2026-09"), SEVENTY_FIVE_KEYS)!;
    expect(pausedLine(counts, "nigeria", "Nigeria")).toBe("State issued 120 immigrant visas charged to Nigeria in September 2026.");
  });
});
