import { describe, expect, it } from "vitest";

import { quarterMonthKeys, receiptsCoverage } from "@/lib/uscisCoverage";
import type { FormTotal } from "@/lib/uscisForms";
import type { SampleMonthsDoc } from "@/lib/uscisSample";

const g = { count: 0, estimated: 0, share: 0, low: 0, high: 0 };
const groups = { approved: g, denied: g, withdrawn: g, closed: g, revoked: g, rfe: g, waiting: g };
const month = (counted: number, whole = 1) => ({ _whole: whole, _walked_share: whole, "I-485": { counted, walked_cases: counted, drawn_cases: 0, rest_unknown: false, rest_share: null, groups } });
const sample = (by_month: Record<string, ReturnType<typeof month>>) => ({ as_of: "2026-12-24", groups: Object.keys(groups), by_month }) as unknown as SampleMonthsDoc;
const total = (fy: number, quarter: number, received: number | null) => ({ slot: { fy, quarter, gap: false }, received, approved: null, denied: null, completed: null, pending: null }) as unknown as FormTotal;

const WHOLE = { "2026-06": month(9_999), "2026-07": month(300), "2026-08": month(200), "2026-09": month(190) };

describe("how much of USCIS's total our counts hold", () => {
  it("maps a fiscal quarter to its own months", () => {
    expect(quarterMonthKeys(2026, 4)).toEqual(["2026-07", "2026-08", "2026-09"]);
    expect(quarterMonthKeys(2027, 1)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(quarterMonthKeys(2027, 2)).toEqual(["2027-01", "2027-02", "2027-03"]);
  });

  it("sets the newest reported quarter's three months beside USCIS's count, and says why the rest is missing", () => {
    const got = receiptsCoverage(sample(WHOLE), "I-485", [total(2026, 3, 5_000), total(2026, 4, 1_000), total(2027, 1, null)])!;
    expect(got).toMatchObject({ ours: 690, theirs: 1_000 });
    expect(got.line).toBe("These months hold 69 of every 100 I-485s USCIS received: 690 of the 1,000 it reports for Jul to Sep 2026. The rest have a service center number, or an IOE number we can't place in a month.");
    expect(got.decisions).toContain("USCIS's newest report covers Jul to Sep 2026.");
  });

  it("says nearly every one when the two counts meet, on either side", () => {
    expect(receiptsCoverage(sample(WHOLE), "I-485", [total(2026, 4, 689)])!.line).toBe("These months hold nearly every I-485 USCIS received: we count 690 for Jul to Sep 2026, and USCIS reports 689.");
  });

  it("gives nothing where the two don't count the same thing", () => {
    const of = (months: Record<string, ReturnType<typeof month>>, received = 1_000, form = "I-485") => receiptsCoverage(sample(months), form, [total(2026, 4, received)]);
    expect(of({ ...WHOLE, "2026-08": month(200, 0) })).toBeNull();
    const { "2026-09": _gone, ...short } = WHOLE;
    expect(of(short)).toBeNull();
    expect(of(WHOLE, 600)).toBeNull();
    expect(of(WHOLE, 1_000, "I-140")).toBeNull();
    expect(receiptsCoverage(null, "I-485", [total(2026, 4, 1_000)])).toBeNull();
  });

  it("drops the decisions note once USCIS reports a quarter we counted whole", () => {
    const months = { "2027-01": month(300), "2027-02": month(300), "2027-03": month(300) };
    const later = { ...sample(months), as_of: "2027-05-01" };
    expect(receiptsCoverage(later, "I-485", [total(2027, 2, 1_000)])!.decisions).toBeNull();
  });
});
