import { describe, expect, it } from "vitest";

import { parseFlagSummaryDoc } from "../flagCases";

/**
 * The status sweeps stamp a program's summary with the instant it was written, in UTC ("2026-12-03T00:10:00Z"). Pages
 * print its day ("Checked December 3"), and after 7 PM Eastern the UTC date is already tomorrow, so the parser hands
 * pages the Eastern day of that instant. A day written as a day is kept as it is.
 */
describe("parseFlagSummaryDoc's asOf", () => {
  const now = Date.parse("2026-12-03T01:00:00Z");
  const doc = (asOf: unknown) =>
    JSON.stringify({ total: 3, pending: 1, decided: 2, byStatus: { CERTIFIED: 2 }, byMonth: [], asOf });

  it("is the Eastern day of a UTC instant, the evening included", () => {
    expect(parseFlagSummaryDoc(doc("2026-12-03T00:10:00Z"), now, now)?.asOf).toBe("2026-12-02");
    expect(parseFlagSummaryDoc(doc("2026-12-02T15:00:00Z"), now, now)?.asOf).toBe("2026-12-02");
  });

  it("keeps a day as it was written, and reads nothing unreadable as a day", () => {
    expect(parseFlagSummaryDoc(doc("2026-12-02"), now, now)?.asOf).toBe("2026-12-02");
    expect(parseFlagSummaryDoc(doc("yesterday"), now, now)?.asOf).toBeNull();
    expect(parseFlagSummaryDoc(doc(5), now, now)?.asOf).toBeNull();
  });
});
