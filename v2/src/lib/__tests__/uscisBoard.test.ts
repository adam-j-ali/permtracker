/**
 * The USCIS board's receipt months (/uscis-receipt-blocks, U1 stage 4): one form's months packed from the sample's
 * months document, the bars built from them in the browser, a month's blocks, the month table's rows and the wait.
 */
import { describe, expect, it } from "vitest";

import { formView, monthLines, monthsCsv, monthWait, monthWaitText, MONTHS_CSV_MAX, packBlocks, packForm } from "../uscisBoard";
import { monthBlocks, openedMonths, receiptMonthBars, unpackLine, type PackedForm } from "../uscisMonthBars";
import type { SampleMonthsDoc } from "../uscisSample";

/** A form's figure from counts by group; drawn: true is a month the sample only drew from (its counts are the draw's). */
const fig = (c: Partial<Record<string, number>>, drawn = false) => {
  const counted = Object.values(c).reduce((a, b) => a + (b ?? 0), 0);
  const gr = (k: number) => {
    const share = k / counted;
    return { count: k, estimated: drawn ? k * 20 : k, share, low: drawn ? Math.max(0, share - 0.05) : share, high: drawn ? Math.min(1, share + 0.05) : share };
  };
  return {
    counted, walked_cases: drawn ? 0 : counted, drawn_cases: drawn ? counted : 0, rest_unknown: false, rest_share: drawn ? 1 : null,
    groups: { approved: gr(c.approved ?? 0), denied: gr(c.denied ?? 0), withdrawn: gr(c.withdrawn ?? 0), closed: gr(c.closed ?? 0),
              revoked: gr(c.revoked ?? 0), rfe: gr(c.rfe ?? 0), waiting: gr(c.waiting ?? 0) },
  };
};
const whole = (c: Partial<Record<string, number>>) => ({ _whole: 1, _walked_share: 1, "I-485": fig(c) });
const drawn = (c: Partial<Record<string, number>>) => ({ _whole: 0, _walked_share: 0.1, "I-485": fig(c, true) });

const DOC: SampleMonthsDoc = {
  as_of: "2026-03-02",
  groups: [],
  by_month: {
    "2024-11": drawn({ approved: 90, waiting: 10 }),
    "2024-12": whole({ approved: 800, denied: 50, revoked: 10, withdrawn: 5, waiting: 100, rfe: 35 }),
    "2025-01": whole({ approved: 700, closed: 20, waiting: 280 }),
    "2025-02": drawn({ approved: 60, waiting: 40 }),
    "2025-03": whole({ approved: 500, denied: 10, waiting: 490 }),
    // Read in full with none of the form: a real none. April, May and July to November were never read: not counted.
    "2025-06": { _whole: 1, _walked_share: 1 },
    "2025-12": whole({ approved: 300, waiting: 700 }),
    "2026-01": whole({ approved: 100, waiting: 1100 }),
    "2026-02": whole({ approved: 5, waiting: 995 }),
    // The month the sample is dated in is still filling: never a bar or a row.
    "2026-03": whole({ waiting: 40 }),
  },
};

describe("packForm", () => {
  const v = formView(DOC, "I-485", "I-485, green card");

  it("keeps every month counted in full from the first, oldest first, and names the drawn ones after it", () => {
    const p = packForm(v, "/uscis-processing-times/i-485/{month}");
    expect(p.months.map(([m]) => m)).toEqual(["2024-12", "2025-01", "2025-03", "2025-06", "2025-12", "2026-01", "2026-02"]);
    // Denied, revoked and closed are one part; waiting and an evidence request the other.
    expect(p.months[0]).toEqual(["2024-12", 800, 60, 5, 135]);
    expect(p.months[3]).toEqual(["2025-06", 0, 0, 0, 0]);
    expect(p.sampled).toEqual(["2025-02", "2025-04", "2025-05", "2025-07", "2025-08", "2025-09", "2025-10", "2025-11"]);
    expect(p.front).toBe("2025-03");
  });

  it("packs nothing for a form the sample never counted in full", () => {
    const sampledOnly: SampleMonthsDoc = { ...DOC, by_month: { "2025-01": drawn({ approved: 3, waiting: 7 }) } };
    expect(packForm(formView(sampledOnly, "I-485", "x"), null).months).toEqual([]);
  });
});

describe("receiptMonthBars", () => {
  const p = packForm(formView(DOC, "I-485", "I-485, green card"), "/uscis-processing-times/i-485/{month}");

  it("draws a month counted in full by its parts, links it to its own page and marks the month USCIS has reached", () => {
    const bars = receiptMonthBars(p, "month", "2026-03-02");
    const mar = bars.find((b) => b.key === "2025-03-01")!;
    expect(mar).toMatchObject({ total: 1000, certified: 500, denied: 10, withdrawn: 0, waiting: 490, decided: 510, front: true });
    expect(mar.href).toBe("/uscis-processing-times/i-485/2025-03");
    expect(bars.filter((b) => b.front).map((b) => b.label)).toEqual(["Mar 2025"]);
  });

  it("draws a drawn month as a gap, set against nothing, and sets nothing against it", () => {
    const bars = receiptMonthBars(p, "month", "2026-03-02");
    const feb = bars.find((b) => b.key === "2025-02-01")!;
    expect(feb.gap).toBe(true);
    expect(feb.href).toBeNull();
    expect(bars.find((b) => b.key === "2025-03-01")!.previous).toBeNull();
    expect(bars.find((b) => b.key === "2025-01-01")!.previous).toEqual({ label: "Dec 2024", total: 1000 });
    // A month counted in full but with no filing of the form is a real zero, never a gap, and has no page to open.
    const jun = bars.find((b) => b.key === "2025-06-01")!;
    expect(jun.gap).toBeUndefined();
    expect(jun.total).toBe(0);
    expect(jun.href).toBeNull();
    expect(bars.find((b) => b.key === "2025-07-01")!.gap).toBe(true);
  });

  it("sets a month against the same month a year earlier when both were counted in full", () => {
    const jan = receiptMonthBars(p, "month", "2026-03-02").find((b) => b.key === "2026-01-01")!;
    expect(jan.lastYear).toEqual({ label: "Jan 2025", total: 1000 });
    expect(jan.previous).toEqual({ label: "Dec 2025", total: 1000 });
  });

  it("sums a quarter's months, names the drawn month inside it, and compares no quarter still taking filings", () => {
    const bars = receiptMonthBars(p, "quarter", "2026-03-02");
    const q1 = bars.find((b) => b.key === "2025-01-01")!;
    expect(q1.uncounted).toEqual(["Feb 2025"]);
    expect(q1.previous).toBeNull();
    expect(q1.href).toBeNull();
    const now = bars.at(-1)!;
    expect(now.key).toBe("2026-01-01");
    expect(now.current).toBe(true);
    expect(now).toMatchObject({ total: 2200, certified: 105, waiting: 2095 });
    expect(now.previous).toBeNull();
  });

  it("draws nothing for a form with no month counted in full", () => {
    const none: PackedForm = { ...p, months: [], sampled: [] };
    expect(receiptMonthBars(none, "month", "2026-03-02")).toEqual([]);
  });
});

describe("openedMonths", () => {
  it("offers the newest months with cases, and the month USCIS has reached when it's older", () => {
    const p = packForm(formView(DOC, "I-485", "x"), null);
    expect(openedMonths(p, 2)).toEqual(["2025-03", "2026-01", "2026-02"]);
    expect(openedMonths({ ...p, front: "2026-02" }, 2)).toEqual(["2026-01", "2026-02"]);
    // A month read in full with none of the form has nothing to open.
    expect(openedMonths(p, 5)).not.toContain("2025-06");
  });
});

describe("packBlocks and monthBlocks", () => {
  const byBlock = {
    IOE09293: { _walked_share: 1, _received_from: "2024-12-29", _received_to: "2025-01-04", "I-485": fig({ approved: 30, denied: 2, waiting: 8 }) },
    IOE09294: { _walked_share: 1, _received_from: "2025-01-05", _received_to: "2025-01-12", "I-130": fig({ approved: 9, waiting: 1 }) },
    IOE09295: { _walked_share: 0.2, _received_from: "2025-01-13", _received_to: "2025-01-20", "I-485": fig({ approved: 5, waiting: 5 }, true) },
    IOE09296: { _walked_share: 1, _received_from: "2025-02-01", _received_to: "2025-02-09", "I-485": fig({ approved: 1, rfe: 1, waiting: 8 }) },
  };

  it("lists each month's blocks once, with a form's cases by part, none where the block holds none, and no count for a drawn block", () => {
    const packed = packBlocks(byBlock, ["2025-01", "2024-12"], ["I-485", "I-130"]);
    expect(packed.blocks).toEqual(["IOE09293", "IOE09294", "IOE09295"]);
    expect(monthBlocks(packed, "I-485", "2025-01")).toEqual([
      { block: "IOE09293", parts: { approved: 30, closed: 2, withdrawn: 0, open: 8 }, total: 40 },
      { block: "IOE09294", parts: { approved: 0, closed: 0, withdrawn: 0, open: 0 }, total: 0 },
      { block: "IOE09295", parts: null, total: 0 },
    ]);
    expect(monthBlocks(packed, "I-485", "2024-12").map((b) => b.block)).toEqual(["IOE09293"]);
    expect(monthBlocks(packed, "I-130", "2025-01")[1]).toEqual({ block: "IOE09294", parts: { approved: 9, closed: 0, withdrawn: 0, open: 1 }, total: 10 });
    expect(monthBlocks(packed, "I-485", "2025-06")).toEqual([]);
  });
});

describe("monthLines", () => {
  const lines = () => monthLines(formView(DOC, "I-485", "x")).map(unpackLine);

  it("gives the newest months that have ended, newest first, with denied, closed or withdrawn together and a full count marked", () => {
    expect(monthLines(formView(DOC, "I-485", "x"), 3).map((l) => l[0])).toEqual(["2026-02", "2026-01", "2025-12"]);
    const dec24 = lines().find((l) => l.month === "2024-12")!;
    expect(dec24).toMatchObject({ counted: 1000, approved: 0.8, closed: 0.065, waiting: 0.135, low: 0.8, high: 0.8, full: true });
  });

  it("keeps the approved share's range for a month the sample drew from, and packs a full month without one", () => {
    const packed = monthLines(formView(DOC, "I-485", "x"));
    expect(packed.find((l) => l[0] === "2024-12")).toEqual(["2024-12", 1000, 0.8, 0.065, 0.135]);
    const feb = lines().find((l) => l.month === "2025-02")!;
    expect(feb).toMatchObject({ full: false, approved: 0.6, low: 0.55, high: 0.65 });
  });
});

describe("monthWait", () => {
  it("counts whole months from the month's last day and its first to the day of the figures", () => {
    expect(monthWait("2026-03", "2026-12-01")).toEqual({ from: 8, to: 9 });
    expect(monthWait("2026-02", "2026-12-31")).toEqual({ from: 10, to: 10 });
    expect(monthWaitText({ from: 8, to: 9 })).toBe("8 to 9 months");
    expect(monthWaitText({ from: 10, to: 10 })).toBe("10 months");
    expect(monthWaitText({ from: 0, to: 1 })).toBe("0 to 1 month");
  });
});

describe("monthsCsv", () => {
  const file = monthsCsv([formView(DOC, "I-485", "I-485, green card")]).split("\n");

  it("has the table's months and shares, with a range only for a month drawn from", () => {
    expect(file[0]).toBe("form,receipt_month,cases_counted,approved_share,denied_closed_withdrawn_share,waiting_share,approved_low,approved_high");
    expect(file).toContain("I-485,2024-12,1000,0.8,0.065,0.135,,");
    expect(file.find((l) => l.startsWith("I-485,2025-02"))).toBe("I-485,2025-02,100,0.6,0,0.4,0.55,0.65");
  });

  it("never holds the month still filling, or more than its cap", () => {
    expect(file.some((l) => l.startsWith("I-485,2026-03"))).toBe(false);
    expect(file.length - 1).toBeLessThanOrEqual(MONTHS_CSV_MAX);
  });
});
