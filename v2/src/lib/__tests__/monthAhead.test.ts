import { describe, expect, it } from "vitest";

import { estimateMonthsAhead, outlookView } from "@/lib/monthAhead";
import type { OpenOddsDoc } from "@/lib/openOdds";
import type { SampleMonthsDoc } from "@/lib/uscisSample";
import { monthFromIndex, monthIndex } from "@convex/lib/months";

const AS_OF = "2026-12-28";
const NEWEST = monthIndex("2026-11");
const MONTHS = 30;

/** Every month `leaves` of the cases still open are decided: the open share falls the same way month by month. */
function odds(leaves: number, form = "I-485"): OpenOddsDoc {
  const inSpan = 1 - (1 - leaves) ** (28 / 30.44);
  const rows = Array.from({ length: MONTHS }, (_, i) => [monthFromIndex(NEWEST - 1 - i), 100_000, Math.round(100_000 * inSpan), 0] as [string, number, number, number]);
  return { from: "2026-12-01", to: "2026-12-28", forms: { [form]: rows.reverse() } };
}
function sample(openAt: (age: number) => number, form = "I-485"): SampleMonthsDoc {
  const by_month = Object.fromEntries(
    Array.from({ length: MONTHS }, (_, age) => {
      const open = openAt(age);
      const group = (share: number) => ({ count: Math.round(1000 * share), share, low: share, high: share, estimated: 1000 * share });
      return [monthFromIndex(NEWEST - age), { [form]: { counted: 1000, drawn_cases: 1000, groups: { waiting: group(open), approved: group(1 - open) } } }];
    }),
  );
  return { as_of: AS_OF, groups: [], by_month } as unknown as SampleMonthsDoc;
}

describe("estimateMonthsAhead", () => {
  it("carries a steady pace forward, and finds the month half are decided", () => {
    const got = estimateMonthsAhead(odds(0.1), sample((age) => 0.9 ** age), "I-485")!;
    const newest = got.months[0]!;
    expect(newest).toMatchObject({ month: "2026-11", now: 0, half: "2027-07" });
    [100 * (1 - 0.9 ** 3), 100 * (1 - 0.9 ** 6), 100 * (1 - 0.9 ** 12)].forEach((want, i) => expect(newest.by[i]).toBeCloseTo(want, -1));
    expect(got.horizons.every((h) => h.missed === 1)).toBe(true);
    expect(got.months.find((m) => m.month === "2025-12")!.half).toBeNull();
  });

  it("says half are past two years only when the pace is known that far", () => {
    const slow = estimateMonthsAhead(odds(0.01), sample((age) => 0.99 ** age), "I-485")!;
    expect(slow.months[0]!.half).toBe("later");
    expect(slow.months.at(-1)!.half).toBeNull();
    expect(outlookView(slow, "2026-11")!.headline).toContain("two years");
  });

  it("shows nothing for a form whose older months stand elsewhere, and nothing for the N-400", () => {
    expect(estimateMonthsAhead(odds(0.01), sample((age) => 0.9 ** age), "I-485")).toBeNull();
    expect(estimateMonthsAhead(odds(0.1, "N-400"), sample((age) => 0.9 ** age, "N-400"), "N-400")).toBeNull();
    expect(estimateMonthsAhead(null, sample(() => 1), "I-485")).toBeNull();
  });

  it("has nothing to say about a month nearly all decided", () => {
    const got = estimateMonthsAhead(odds(0.3), sample((age) => 0.7 ** age), "I-485")!;
    expect(outlookView(got, "2025-06")).toBeNull();
    expect(outlookView(got, "2026-10")!.bars.map((b) => b.when)).toEqual(["Now", "By March 2027", "By June 2027", "By December 2027"]);
  });
});
