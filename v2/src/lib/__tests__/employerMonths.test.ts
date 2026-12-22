import { describe, expect, it } from "vitest";

import { spanFigures, type EmployerMonthsStored } from "@/lib/employerMonths";
import { summariseDays, summariseWaits } from "@/lib/waitSummary";

const held: EmployerMonthsStored = {
  filed: { "2026-09": 4 },
  waits: { "2026-09": { "400": 2, "500": 1 }, "2026-10": { "450": 2 } },
  moves: { "2026-10": [2, 0, 0, 1] },
  recent: {},
};

describe("employer months", () => {
  it("leaves a figure nothing was held for out, never 0", () => {
    expect(spanFigures(held, { from: "2026-11", to: "2026-11" })).toEqual({});
    const oct = spanFigures(held, { from: "2026-10", to: "2026-10" });
    expect(oct.filed).toBeUndefined();
    expect(oct.denied).toBeUndefined();
    expect(oct.certified).toBe(2);
  });

  it("takes a span's median from the added days, as from the cases themselves", () => {
    const all = spanFigures(held, { from: "2026-09", to: "2026-10" });
    expect(all.days).toEqual({ "400": 2, "450": 2, "500": 1 });
    const stamp = Date.parse("2026-10-01T16:00:00Z");
    const filed = (days: number) => new Date(stamp - days * 86_400_000).toISOString().slice(0, 10);
    const pairs = [400, 400, 450, 450, 500].map((d) => ({ filed: filed(d), stamp }));
    expect(summariseDays(all.days!)).toEqual(summariseWaits(pairs));
    expect(summariseDays(all.days!).p50).toBe(450);
  });

  it("gives no median under the employer floor", () => {
    expect(summariseDays({ "400": 4 })).toEqual({ n: 4, p25: null, p50: null, p75: null });
  });
});
