import { describe, expect, it } from "vitest";
import { easternHour } from "../time";
import { EVENING_HOUR } from "../telegramDailyParts";

// The evening message's two UTC crons (convex/crons.ts): exactly one of them is 8 PM Eastern on any day of the year.
describe("the evening message's hour", () => {
  it("is the 01:50 UTC run in winter and the 00:50 UTC run in summer", () => {
    expect(easternHour(Date.parse("2026-12-20T01:50:00Z"))).toBe(EVENING_HOUR);
    expect(easternHour(Date.parse("2026-12-20T00:50:00Z"))).not.toBe(EVENING_HOUR);
    expect(easternHour(Date.parse("2026-07-15T00:50:00Z"))).toBe(EVENING_HOUR);
    expect(easternHour(Date.parse("2026-07-15T01:50:00Z"))).not.toBe(EVENING_HOUR);
  });
});
