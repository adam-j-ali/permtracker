/** The I-765 page's OPT section: the (c)(3) posted line read across the two offices that have posted it, and the lede. */
import { describe, expect, it } from "vitest";

import type { PostedReading } from "@/lib/postedOffices";
import { optLede, optPostedLine, packOpt } from "@/lib/uscisLoads";

const reading = (office: string, published: string, months: number | null): PostedReading => ({
  office, officeLabel: null, published, months, postedText: null, requestDate: null,
});
const row = (quarterEnd: string, fy: number, quarter: number, code: string, pending: number | null) => ({
  quarterEnd, fy, quarter, code, received: 10, approved: 8, denied: 1, pending,
});

describe("the OPT section's figures", () => {
  it("reads the two offices' postings as one line by day, leaving out a posting with no figure", () => {
    const line = optPostedLine([reading("SCD", "2025-09-29", 3), reading("SCD", "2025-10-21", null), reading("SCD", "2026-12-15", 6.5), reading("YSC", "2025-09-18", 2.5)])!;
    expect(line.points).toEqual([["2025-09-18", 2.5], ["2025-09-29", 3], ["2026-12-15", 6.5]]);
    expect(line.now).toContain("6.5 months as of its December 15, 2026 posting");
    expect(optPostedLine([reading("SCD", "2026-12-15", 6.5)])).toBeNull();
  });

  it("packs a quarter's kinds together and says who was waiting, leaving out a withheld count", () => {
    const [first, last] = packOpt([row("2026-06-30", 2026, 3, "C03B", 70225), row("2026-09-30", 2026, 4, "C03B", 37843), row("2026-09-30", 2026, 4, "C03C", null)]);
    expect(first!.kinds.C03B!.pending).toBe(70225);
    expect(optLede(last!)).toContain("37,843 for OPT after graduating.");
  });
});
