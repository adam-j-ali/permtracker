import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const median = vi.fn();
const waits = vi.fn();
const sample = vi.fn();
vi.mock("../officialHeadlines", () => ({ getOfficialHeadlines: async () => ({}) }));
vi.mock("../pwdDayQueue", () => ({ getPermWaitTrend: () => waits() }));
vi.mock("../uscisQuarterly", () => ({ getUscisFormMedian: (f: string, line: string) => median(f, line) }));
vi.mock("../uscisSample", () => ({ getSampleSteps: () => sample() }));

const { getStepMarks } = await import("../stepMarks");

const figure = (over: object) => ({ form: "I-485", office: null, id: "received-biometrics", reported: "i485-bio", median: 12, reached: 14653, ...over });

describe("getStepMarks", () => {
  it("puts each source's figure on the step that measures the same span, and no other", async () => {
    median.mockImplementation(async (form: string) => ({ medianMonths: form === "I-485" ? 7.2 : 6.7, quarterEnd: "2026-09-30" }));
    waits.mockResolvedValue({ months: [{ m: "2026-11", n: 9000, p50: 480 }] });
    sample.mockResolvedValue({
      as_of: "2026-12-21",
      figures: [figure({}), figure({ office: "NBC" }), figure({ reported: "i485-gc", median: null }), figure({ reported: null })],
    });
    const got = await getStepMarks(["perm", "i485"]);
    expect(got.map((m) => [m.steps[0], m.kind, m.days])).toEqual([
      ["i485-gc", "official", 219],
      ["i485-ead", "official", 204],
      ["i485-ap", "official", 204],
      ["perm", "measured", 480],
      ["i485-bio", "measured", 12],
    ]);
    // USCIS's employment-based line, and the I-765 and I-131 filed with an I-485.
    expect(median.mock.calls).toEqual([
      ["I-485", "(Employment)"], ["I-765", "(Adjustment Of Status)"], ["I-131", "Advance Parole Document for Aliens Inside"],
    ]);
  });

  it("loses only the mark whose read failed", async () => {
    median.mockRejectedValue(new Error("db down"));
    waits.mockRejectedValue(new Error("db down"));
    sample.mockResolvedValue({ as_of: "2026-12-21", figures: [figure({})] });
    expect((await getStepMarks(["perm", "i485"])).map((m) => m.days)).toEqual([12]);
  });
});
