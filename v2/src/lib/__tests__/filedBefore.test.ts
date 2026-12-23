import { describe, expect, it } from "vitest";

import type { SampleMonthsDoc } from "@convex/lib/sampleMonths";
import { filedBefore, roughCount } from "@/lib/filedBefore";
import type { UscisMonthly } from "@/lib/uscisMonthly";

/** 18 months to November 2026: 1,000 received a month, and `open` of each still waiting. */
const MONTHS = Array.from({ length: 18 }, (_, i) => new Date(Date.UTC(2025, 5 + i, 1)).toISOString().slice(0, 7));
const PENDING = 20_000;

const sample = (open = 0.5, counted = 400): SampleMonthsDoc =>
  ({
    as_of: "2026-12-23",
    groups: [],
    by_month: Object.fromEntries(
      MONTHS.map((m) => [m, { "N-400": { counted, groups: { waiting: { share: open }, approved: { share: 1 - open } } } }]),
    ),
  }) as unknown as SampleMonthsDoc;

/** USCIS's own "over six months": 20,000 less six months at 500 open is 17,000. */
const monthly = (over6 = 17_000, drop?: string): UscisMonthly =>
  ({
    newest: "2026-11",
    months: MONTHS,
    missing: [],
    source: "",
    lines: [
      {
        form: "N-400",
        line: "Naturalization",
        basis: "",
        points: MONTHS.map((month) => ({ month, received: month === drop ? null : 1000, pending: PENDING, pending_6mo: over6 })),
      },
    ],
  }) as unknown as UscisMonthly;

describe("filedBefore", () => {
  it("takes the month and every later one off USCIS's pending count", () => {
    const r = filedBefore(monthly(), sample(), "N-400", "2026-09")!;
    expect(r).toMatchObject({ asOf: "2026-11", before: 18_500, same: 500, after: 1000, fewerThan: false, pending: PENDING });
    expect(r.check).toEqual({ ours: 17_000, uscis: 17_000 });
  });

  it("says only a ceiling past twelve months back", () => {
    expect(filedBefore(monthly(), sample(), "N-400", "2025-12")).toMatchObject({ before: 14_000, fewerThan: false });
    expect(filedBefore(monthly(), sample(), "N-400", "2025-11")).toMatchObject({ before: 14_000, fewerThan: true, same: null });
  });

  it("says nothing when the same sum misses USCIS's own over-six-months count", () => {
    expect(filedBefore(monthly(15_000), sample(), "N-400", "2026-09")).toBeNull();
  });

  it("says nothing on a month with no count, a thin sample, a form left out or a month after USCIS's newest", () => {
    expect(filedBefore(monthly(17_000, "2026-10"), sample(), "N-400", "2026-09")).toBeNull();
    expect(filedBefore(monthly(), sample(0.5, 50), "N-400", "2026-09")).toBeNull();
    expect(filedBefore(monthly(), sample(), "I-765", "2026-09")).toBeNull();
    expect(filedBefore(monthly(), sample(), "N-400", "2026-12")).toBeNull();
  });
});

describe("roughCount", () => {
  it("keeps two figures, and rounds a ceiling up", () => {
    expect(roughCount(2_259_440)).toBe("2.3 million");
    expect(roughCount(322_512)).toBe("320,000");
    expect(roughCount(322_512, true)).toBe("330,000");
    expect(roughCount(996_000)).toBe("1 million");
  });
});
