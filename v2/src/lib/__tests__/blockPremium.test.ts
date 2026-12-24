import { describe, expect, it } from "vitest";

import { blockPremium, type PetitionDays } from "../blockPremium";
import blocks from "./petitionDays.fixture.json";

/** Four online blocks' I-140 decisions by day, counts only, read from the sample on Dec 24 2026. */
const DAYS = blocks as unknown as Record<string, PetitionDays>;
const RECEIVED = {
  IOE09362: { from: "2026-03-27", to: "2026-04-03" },
  IOE09368: { from: "2026-05-08", to: "2026-05-15" },
  IOE09374: { from: "2026-06-22", to: "2026-07-02" },
  IOE09382: { from: "2026-09-04", to: "2026-09-14" },
} as const;
const AS_OF = "2026-12-24";
const read = (b: keyof typeof RECEIVED, asOf = AS_OF) => blockPremium(DAYS[b]!, RECEIVED[b], asOf);

describe("a block's likely premium I-140s", () => {
  it("counts the approvals up to the last of the 15 business days", () => {
    const got = read("IOE09374")!;
    expect(got.fast).toEqual({ by: "2026-07-24", n: 2019 });
    expect(got.rest).toEqual({ n: 7259 - 2019, open: 2834 });
  });

  it("finds that pile in every block measured, on that block's own last day", () => {
    expect((Object.keys(RECEIVED) as (keyof typeof RECEIVED)[]).map((b) => read(b)?.fast.by)).toEqual(["2026-04-24", "2026-06-08", "2026-07-24", "2026-10-05"]);
  });

  it("names the 45-day pile only where the block shows one", () => {
    expect(read("IOE09374")!.late).toEqual({ by: "2026-09-04", n: expect.any(Number) });
    expect(read("IOE09374")!.late!.n).toBeGreaterThan(400);
    expect(read("IOE09368")!.late).toBeNull();
    expect(read("IOE09382")!.late).toBeNull();
  });

  it("puts every dated approval in one week, the first pile never split across two", () => {
    const got = read("IOE09374")!;
    const approved = DAYS.IOE09374!.days.reduce((n, [, a]) => n + a, 0);
    expect(got.weeks.reduce((n, w) => n + w.fast + w.late + w.other, 0)).toBe(approved);
    expect(got.weeks.filter((w) => w.fast > 0 && w.other > 0)).toEqual([]);
    expect(got.weeks.find((w) => w.to === got.fast.by)?.fast).toBeGreaterThan(0);
  });

  it("says nothing until two weeks past the period, with no received days, or where the days don't pile up", () => {
    expect(read("IOE09374", "2026-08-06")).toBeNull();
    expect(blockPremium(DAYS.IOE09374!, undefined, AS_OF)).toBeNull();
    expect(blockPremium(null, RECEIVED.IOE09374, AS_OF)).toBeNull();
    expect(blockPremium(DAYS.IOE09374!, { from: "2026-06-01", to: "2026-07-02" }, AS_OF)).toBeNull();
    const flat = { ...DAYS.IOE09374!, days: Array.from({ length: 28 }, (_, i) => [`2026-07-${String(i + 1).padStart(2, "0")}`, 40, 0] as const).concat([["2026-08-07", 400, 0]]) };
    expect(blockPremium(flat, RECEIVED.IOE09374, AS_OF)).toBeNull();
  });
});
