import { describe, expect, it } from "vitest";

import { approvedNow } from "@/lib/approvedNow";
import { FILED_BARS, whoseTurn, type MonthSoFarDoc } from "@/lib/uscisMonthPace";

const filed = { "2024-02": 30, "2026-03": 40, "2026-05": 50, "2026-06": 20 };
const doc: MonthSoFarDoc = {
  month: "2026-06",
  to: "2026-06-20",
  forms: { "I-485": { days: [], filed, undated: 9 }, "I-130": { days: [], filed: { "2026-05": 3 }, undated: 0 } },
  before: null,
};

describe("the months being approved now, under the receipt box", () => {
  it("agrees with the form's own page, and draws every month in between, a month with none as zero", () => {
    const [card, ...rest] = approvedNow(doc);
    const page = whoseTurn(doc, "I-485")!;
    expect(rest).toEqual([]);
    expect(card).toMatchObject({ form: "I-485", half: page.half, counted: 140, href: "/uscis-decisions/i-485#whose-turn" });
    expect(card!.months).toHaveLength(FILED_BARS);
    expect(card!.months.slice(-4)).toEqual([
      ["2026-03", 40, "29%"],
      ["2026-04", 0, "none"],
      ["2026-05", 50, "36%"],
      ["2026-06", 20, "14%"],
    ]);
    expect(card!.older).toEqual({ before: card!.months[0]![0], share: page.older!.share });
  });

  it("shows nothing before the document exists", () => {
    expect(approvedNow(null)).toEqual([]);
  });
});
