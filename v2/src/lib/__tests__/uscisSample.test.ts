/**
 * The USCIS sample's block figures, read for the receipt-block pages (Batch 3): which block a typed receipt or block
 * name means, each block's forms and approval share with its margin, the series a chart draws, and where approvals stop.
 */
import { describe, expect, it } from "vitest";
import {
  approvalsStopAfter,
  dayMoves,
  blockForms,
  blockFromInput,
  countedExactly,
  blockSeries,
  blocksInMonth,
  blocksOfMonth,
  decidedThrough,
  longWaits,
  neighbours,
  neighboursIn,
  numberOrderNote,
  numbersFollowDates,
  paperBlockWords,
  progressParts,
  type SampleBlocksDoc,
} from "../uscisSample";

const g = (count: number, share: number, low: number, high: number) => ({ count, estimated: count, share, low, high });
const form = (counted: number, approved: number) => ({
  counted, walked_cases: 0, drawn_cases: counted, rest_unknown: false, rest_share: 1,
  groups: {
    approved: g(approved, approved / counted, Math.max(0, approved / counted - 0.2), Math.min(1, approved / counted + 0.2)),
    denied: g(0, 0, 0, 0.1), withdrawn: g(0, 0, 0, 0.1), closed: g(0, 0, 0, 0.1), revoked: g(0, 0, 0, 0.1),
    rfe: g(0, 0, 0, 0.1), waiting: g(counted - approved, 1 - approved / counted, 0, 1),
  },
});
const DOC: SampleBlocksDoc = {
  as_of: "2026-11-25",
  groups: ["approved", "denied", "withdrawn", "closed", "revoked", "rfe", "waiting"],
  by_block: {
    IOE09364: { _skipped: 0, _walked_share: 0, _draws: 50, "I-485": form(10, 5), "I-765": form(20, 18) },
    IOE09365: { _skipped: 0, _walked_share: 0, _draws: 50, "I-485": form(8, 1) },
    IOE09366: { _skipped: 0, _walked_share: 0, _draws: 50, "I-485": form(14, 0), "I-130": form(3, 0) },
    IOE09367: { _skipped: 0, _walked_share: 0, _draws: 40 },
    IOE90184: {},
  },
};

describe("blockFromInput", () => {
  it("reads a block name, a whole receipt and the ways people type them", () => {
    expect(blockFromInput("IOE09366")).toBe("IOE09366");
    expect(blockFromInput(" ioe 09366 ")).toBe("IOE09366");
    expect(blockFromInput("IOE0000000000")).toBe("IOE00000");
    expect(blockFromInput("ioe-0000-000000")).toBe("IOE00000");
  });
  it("reads a paper receipt's block too (Nov 29 2026), and a typed paper block name", () => {
    expect(blockFromInput("EAC3590212345")).toBe("EAC359021");
    expect(blockFromInput("Receipt number: EAC-35-902-12345")).toBe("EAC359021");
    expect(blockFromInput("eac 359021")).toBe("EAC359021");
    expect(blockFromInput("SRC3530450001")).toBe("SRC35304");
  });
  it("gives no block for a number in no series, a masked number, or anything else", () => {
    expect(blockFromInput("EAC3500012345")).toBeNull();
    expect(blockFromInput("EAC*359021234")).toBeNull();
    expect(blockFromInput("IOE093")).toBeNull();
    expect(blockFromInput("hello")).toBeNull();
  });
});

describe("paperBlockWords", () => {
  it("says whose receipts a paper block holds, and labels how its digits are read", () => {
    const lockbox = paperBlockWords("EAC359021");
    expect(lockbox?.where).toBe("Vermont Service Center receipts from fiscal year 2035");
    expect(lockbox?.reading).toContain("USCIS doesn't say what the digits in a service center number mean");
    expect(lockbox?.reading).toContain("a block of 10,000 numbers");
    const day = paperBlockWords("SRC35304");
    expect(day?.where).toBe("Texas Service Center receipts from fiscal year 2035");
    expect(day?.reading).toContain("the receipts of day 304. USCIS doesn't say so itself.");
  });
  it("is nothing for an online block", () => {
    expect(paperBlockWords("IOE09366")).toBeNull();
    expect(paperBlockWords("EAC35902")).toBeNull();
  });
});

describe("numberOrderNote", () => {
  it("says a number names no date for the IOE8 and IOE9 numbers alone, as a block or a slice", () => {
    for (const name of ["IOE90003", "IOE8511"]) {
      expect(numbersFollowDates(name)).toBe(false);
      expect(numberOrderNote(name)).toContain("aren't given out in date order");
    }
    for (const name of ["IOE09366", "IOE0000000001", "EAC359021", "LIN3590210001"]) expect(numberOrderNote(name)).toBeNull();
  });
});

describe("neighboursIn", () => {
  it("keeps a paper block's neighbours in its own center and year", () => {
    const keys = ["EAC359019", "EAC359023", "EAC369022", "LIN359022", "IOE09366", "EAC35304"];
    expect(neighboursIn(keys, "EAC359021")).toEqual({ before: "EAC359019", after: "EAC359023" });
    expect(neighboursIn(keys, "EAC359030")).toEqual({ before: "EAC359023", after: null });
  });
});

describe("blockForms", () => {
  it("lists a block's forms, most counted first, with the approved share and its margin", () => {
    const forms = blockForms(DOC.by_block.IOE09364!);
    expect(forms.map((f) => f.form)).toEqual(["I-765", "I-485"]);
    expect(forms[1]).toMatchObject({ form: "I-485", counted: 10, approved: { count: 5, share: 0.5 } });
  });
  it("is empty for a block with no cases", () => {
    expect(blockForms(DOC.by_block.IOE09367!)).toEqual([]);
  });
});

describe("blockSeries and approvalsStopAfter", () => {
  it("draws one point per block holding the form, in block order", () => {
    expect(blockSeries(DOC, "I-485").map((p) => p.block)).toEqual(["IOE09364", "IOE09365", "IOE09366"]);
  });
  it("marks the last block with an approval in the sample", () => {
    expect(approvalsStopAfter(blockSeries(DOC, "I-485"))).toBe("IOE09365");
    expect(approvalsStopAfter(blockSeries(DOC, "I-130"))).toBeNull();
  });
});

describe("neighbours", () => {
  it("names the blocks either side that hold cases, skipping empty ones", () => {
    expect(neighbours(DOC, "IOE09365")).toEqual({ before: "IOE09364", after: "IOE09366" });
    expect(neighbours(DOC, "IOE09366")).toEqual({ before: "IOE09365", after: null });
  });
});

describe("topForms and chartSeries", () => {
  it("ranks forms by sampled cases and leads the chart with the I-485", async () => {
    const { chartSeries, topForms } = await import("../uscisSample");
    expect(topForms(DOC, 2)).toEqual(["I-485", "I-765"]);
    const series = chartSeries(DOC, ["I-765", "I-485"]);
    expect(series.map((s) => s.form)).toEqual(["I-485", "I-765"]);
    expect(series[0]).toMatchObject({ stopAfter: "IOE09365" });
    expect(series[0]!.runs[0]).toEqual(["IOE09364", "IOE09364", 10, 5]);
  });

  it("pools neighbouring blocks into no more than ten columns, their counts added up", async () => {
    const { chartSeries } = await import("../uscisSample");
    const by_block = Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`IOE09${100 + i}`, { "I-485": form(3, 2) }]));
    const [s] = chartSeries({ ...DOC, by_block } as typeof DOC, ["I-485"]);
    expect(s!.perColumn).toBe(3);
    expect(s!.runs).toHaveLength(8);
    expect(s!.runs[0]).toEqual(["IOE09100", "IOE09102", 9, 6]);
  });
});

describe("monthRows", () => {
  it("lists the months holding a form, newest first, with the walked flag", async () => {
    const { monthRows } = await import("../uscisSample");
    const doc = {
      as_of: "2026-11-25",
      groups: [],
      by_month: {
        "2026-09": { _skipped: 0, _walked_share: 0, _draws: 10, "I-485": form(10, 4) },
        "2026-10": { _skipped: 0, _walked_share: 0.05, _draws: 10, "I-485": form(20, 2), "I-765": form(5, 5) },
        "2026-11": { _skipped: 0, _walked_share: 0, _draws: 10, "I-765": form(3, 0) },
      },
    };
    const rows = monthRows(doc, "I-485");
    expect(rows.map((r) => r.month)).toEqual(["2026-10", "2026-09"]);
    expect(rows[0]).toMatchObject({ counted: 20, walked: true, approved: { count: 2 } });
    expect(rows[1]!.walked).toBe(false);
  });
});

describe("pendingEstimate (Batch 3: pending by month, Nov 25 2026)", () => {
  const g = (estimated: number, share: number, low: number, high: number) => ({ count: 0, estimated, share, low, high });
  const figure = {
    counted: 400, walked_cases: 0, drawn_cases: 400, rest_unknown: false, rest_share: null,
    groups: {
      approved: g(6000, 0.6, 0.55, 0.65), denied: g(200, 0.02, 0.01, 0.03), withdrawn: g(0, 0, 0, 0.01),
      closed: g(0, 0, 0, 0.01), revoked: g(0, 0, 0, 0.01), rfe: g(800, 0.08, 0.06, 0.1), waiting: g(3000, 0.3, 0.26, 0.34),
    },
  };
  it("is the waiting group's estimated count, its range the margin applied to all the month's cases", async () => {
    const { pendingEstimate } = await import("../uscisSample");
    expect(pendingEstimate(figure as never)).toEqual({ estimated: 3000, low: 2600, high: 3400 });
  });
  it("says nothing for a month with no estimated cases", async () => {
    const { pendingEstimate } = await import("../uscisSample");
    const empty = { ...figure, groups: Object.fromEntries(Object.keys(figure.groups).map((k) => [k, g(0, 0, 0, 0)])) };
    expect(pendingEstimate(empty as never)).toBeNull();
  });
});

describe("which receipt month USCIS has reached", () => {
  const m = (month: string, counted: number, decided: number) => ({ month, counted, decided, low: decided - 0.02, high: decided + 0.02 });
  const doc = {
    as_of: "2026-11-26",
    forms: { "I-485": [m("2026-02", 400, 0.8), m("2026-03", 13371, 0.51), m("2026-04", 9000, 0.34), m("2026-05", 20, 0.9)] },
  };

  it("is the newest month at least half decided, with enough cases, and the month after it", () => {
    const r = decidedThrough(doc, "I-485");
    expect(r?.reached.month).toBe("2026-03");
    expect(r?.reached.decided).toBeCloseTo(0.51);
    expect(r?.next?.month).toBe("2026-04");
  });

  it("has no answer for a form the sample hasn't seen half decided", () => {
    expect(decidedThrough(doc, "I-130")).toBeNull();
  });

  it("finds the blocks whose cases were received in a month", () => {
    const blocks = {
      by_block: {
        IOE09358: { _received_from: "2026-02-27", _received_to: "2026-03-05" },
        IOE09360: { _received_from: "2026-03-13", _received_to: "2026-03-20" },
        IOE09364: { _received_from: "2026-04-02", _received_to: "2026-04-09" },
        // Its numbers aren't given out in date order, so it's no end of a month's run.
        IOE97312: { _received_from: "2024-01-05", _received_to: "2026-11-20" },
      },
    } as never;
    expect(blocksInMonth(blocks, "2026-03")).toEqual(["IOE09358", "IOE09360"]);
    expect(blocksInMonth(blocks, "2026-08")).toBeNull();
  });

  it("lists every block a month's cases fell in, in block order, by the same received dates", () => {
    const blocks = {
      by_block: {
        IOE09362: { _received_from: "2026-03-28", _received_to: "2026-04-02" },
        IOE09358: { _received_from: "2026-02-27", _received_to: "2026-03-05" },
        IOE09360: { _received_from: "2026-03-13", _received_to: "2026-03-20" },
        IOE09364: { _received_from: "2026-04-02", _received_to: "2026-04-09" },
        IOE09359: { _walked_share: 1 },
      },
    } as never;
    expect(blocksOfMonth(blocks, "2026-03")).toEqual(["IOE09358", "IOE09360", "IOE09362"]);
    expect(blocksOfMonth(blocks, "2026-08")).toEqual([]);
  });
});

describe("progressParts", () => {
  it("folds the seven groups into approved, denied or closed, withdrawn and still open, by share or by count", () => {
    const f = {
      counted: 100, walked_cases: 100, drawn_cases: 0, rest_unknown: false, rest_share: null,
      groups: {
        approved: g(40, 0.4, 0.4, 0.4), denied: g(5, 0.05, 0, 0), withdrawn: g(3, 0.03, 0, 0), closed: g(2, 0.02, 0, 0),
        revoked: g(1, 0.01, 0, 0), rfe: g(9, 0.09, 0, 0), waiting: g(40, 0.4, 0, 0),
      },
    };
    expect(progressParts(f as never, "count")).toEqual({ approved: 40, closed: 8, withdrawn: 3, open: 49 });
    const s = progressParts(f as never, "share");
    expect(s.closed).toBeCloseTo(0.08, 9);
    expect(s.open).toBeCloseTo(0.49, 9);
  });
});


describe("countedExactly", () => {
  const g = (low: number, high: number) => ({ count: 0, estimated: 0, share: 0, low, high });
  it("a block with every number checked is counted exactly, whatever the range says", () => {
    // Nov 27 2026: IOE09391 read every number checked yet "0 of 15,441 sampled, likely between 0% and 7%".
    expect(countedExactly(g(0, 0.0699), true)).toBe(true);
  });
  it("a share with no range is counted exactly", () => {
    expect(countedExactly(g(0.12, 0.12), false)).toBe(true);
  });
  it("a share estimated from draws keeps its range", () => {
    expect(countedExactly(g(0.04, 0.09), false)).toBe(false);
  });
});

describe("monthProgress and monthReached", () => {
  // A month's form figure from counts by group; drawn: false is a month the walk checked number by number (an exact
  // count, so its range is the share itself).
  const fig = (c: Partial<Record<string, number>>, drawn = true) => {
    const counted = Object.values(c).reduce((a, b) => a + (b ?? 0), 0);
    const gr = (k: number) => ({ count: k, estimated: k, share: k / counted, low: drawn ? Math.max(0, k / counted - 0.1) : k / counted,
                                 high: drawn ? Math.min(1, k / counted + 0.1) : k / counted });
    return {
      counted, walked_cases: drawn ? 0 : counted, drawn_cases: drawn ? counted : 0, rest_unknown: false, rest_share: drawn ? 1 : null,
      groups: { approved: gr(c.approved ?? 0), denied: gr(c.denied ?? 0), withdrawn: gr(c.withdrawn ?? 0), closed: gr(c.closed ?? 0),
                revoked: gr(c.revoked ?? 0), rfe: gr(c.rfe ?? 0), waiting: gr(c.waiting ?? 0) },
    };
  };
  const doc = {
    as_of: "2026-11-30",
    groups: [],
    by_month: {
      "2026-06": { "I-140": fig({ approved: 52, denied: 6, withdrawn: 2, waiting: 40 }) },
      "2026-07": { "I-140": fig({ approved: 51, denied: 4, rfe: 1, waiting: 44 }) },
      "2026-08": { "I-140": fig({ approved: 45, denied: 3, rfe: 4, waiting: 48 }) },
      "2026-09": { "I-140": fig({ approved: 40, denied: 1, rfe: 6, waiting: 53 }) },
      "2026-10": { _walked_share: 1, "I-140": fig({ approved: 8111, denied: 30, withdrawn: 4, rfe: 1001, waiting: 16884 }, false) },
      "2026-11": { "I-140": fig({ approved: 2363, waiting: 15657 }) },
    },
  };

  it("gives each month that has ended, newest first, with approved, denied or closed, withdrawn and still open shares", async () => {
    const { monthProgress } = await import("../uscisSample");
    const rows = monthProgress(doc, "I-140");
    expect(rows.map((r) => r.month)).toEqual(["2026-10", "2026-09", "2026-08", "2026-07", "2026-06"]);
    const oct = rows[0]!;
    expect(oct.counted).toBe(26030);
    expect(oct.approved).toBeCloseTo(8111 / 26030, 9);
    expect(oct.closed).toBeCloseTo(30 / 26030, 9);
    expect(oct.withdrawn).toBeCloseTo(4 / 26030, 9);
    expect(oct.open).toBeCloseTo((1001 + 16884) / 26030, 9);
    for (const r of rows) expect(r.approved + r.closed + r.withdrawn + r.open).toBeCloseTo(1, 9);
    expect(monthProgress(doc, "I-140", 2).map((r) => r.month)).toEqual(["2026-10", "2026-09"]);
    expect(monthProgress(doc, "I-129F")).toEqual([]);
  });

  it("marks a month checked number by number as a full count, and keeps a sampled month's margin", async () => {
    const { monthProgress } = await import("../uscisSample");
    const [oct, sep] = monthProgress(doc, "I-140");
    expect(oct!.full).toBe(true);
    expect(sep!.full).toBe(false);
    expect(sep!.approvedLow).toBeLessThan(sep!.approved);
    expect(sep!.approvedHigh).toBeGreaterThan(sep!.approved);
    // The kit's own mark wins: a month it says isn't whole (the walk covered part of it) is never a full count.
    const partial = { ...doc, by_month: { ...doc.by_month, "2026-10": { ...doc.by_month["2026-10"], _whole: 0 } } };
    expect(monthProgress(partial, "I-140")[0]!.full).toBe(false);
    const marked = { ...doc, by_month: { ...doc.by_month, "2026-10": { ...doc.by_month["2026-10"], _walked_share: 0.5, _whole: 1 } } };
    expect(monthProgress(marked, "I-140")[0]!.full).toBe(true);
    // No draws but no mark that every number was walked either: never called a full count.
    const unmarked = { ...doc, by_month: { "2026-10": { "I-140": doc.by_month["2026-10"]["I-140"] } } };
    expect(monthProgress(unmarked, "I-140")[0]!.full).toBe(false);
  });

  it("names the newest month at least half decided, by the one reached rule, with the month after it", async () => {
    const { monthProgress, monthReached } = await import("../uscisSample");
    const got = monthReached(monthProgress(doc, "I-140"));
    expect(got?.reached.month).toBe("2026-07");
    expect(got?.next?.month).toBe("2026-08");
    expect(got?.reached.decided).toBeCloseTo(0.55, 9);
    expect(got?.reached.full).toBe(false);
    expect(monthReached([])).toBeNull();
  });

  it("says when the month it names was counted in full, so its share is printed with no range", async () => {
    const { monthProgress, monthReached } = await import("../uscisSample");
    const whole = {
      ...doc,
      by_month: { "2026-10": { _whole: 1, "I-140": fig({ approved: 600, denied: 20, waiting: 380 }, false) } },
    };
    const got = monthReached(monthProgress(whole, "I-140"));
    expect(got?.reached).toMatchObject({ month: "2026-10", full: true });
    expect(got?.reached.decided).toBeCloseTo(0.62, 9);
    expect(got?.reached.low).toBe(got?.reached.decided);
    expect(got?.reached.high).toBe(got?.reached.decided);
  });
});

describe("dayMoves", () => {
  it("gives every move as one mix and each block its own, leading with the group most moved to", () => {
    const { mix, rows } = dayMoves([
      ["IOE09366", "3", [["approved", "Case Was Approved", "2"], ["rfe", "Request for Evidence Was Sent", 1]]],
      ["EAC359021", 3, [["denied", "Case Was Denied", 3]]],
      ["IOE09367", 1, [["approved", "Case Was Approved", 1]]],
    ]);
    expect(mix.total).toBe(7);
    expect(mix.groups.map((g) => [g.key, g.n])).toEqual([["approved", 3], ["denied", 3], ["rfe", 1]]);
    expect(rows.map((r) => [r.block, r.moves, r.lead])).toEqual([
      ["IOE09366", 3, "2 approved"],
      ["EAC359021", 3, "3 denied"],
      ["IOE09367", 1, "1 approved"],
    ]);
  });

  it("names a move between waiting steps as one", () => {
    const { rows } = dayMoves([["IOE09391", 5, [["waiting", "Case Is Being Actively Reviewed By USCIS", 4], ["approved", "Case Was Approved", 1]]]]);
    expect(rows[0]!.lead).toBe("4 to a waiting step");
  });

  it("an empty day is an empty mix", () => {
    expect(dayMoves([])).toEqual({ mix: { total: 0, groups: [], waiting: [] }, rows: [] });
  });
});

describe("longWaits", () => {
  const month = (waiting: number, rfe = 0, approved = 0) => {
    const g = (n: number) => ({ count: n, estimated: n, share: 0, low: 0, high: 0 });
    return { counted: waiting + rfe + approved, groups: { approved: g(approved), waiting: g(waiting), rfe: g(rfe) } };
  };
  const doc = (form: string, as_of = "2026-12-22") =>
    ({ as_of, groups: [], by_month: { "2025-10": { [form]: month(20, 5, 75) }, "2025-11": { [form]: month(10) }, "2025-12": { [form]: month(30) }, "2026-12": { [form]: month(35) } } }) as never;

  it("counts the open cases filed in months that ended a full year before the sample's day", () => {
    // Dec 2025 isn't over a year old on Dec 22, 2026 for everyone in it, so it's left out: 25 + 10 of 100.
    expect(longWaits(doc("I-485"), "I-485")).toEqual({ open: 100, overYear: 35, share: 0.35, through: "2025-11" });
    expect(longWaits(doc("I-485", "2027-01-02"), "I-485")).toMatchObject({ overYear: 65, through: "2025-12" });
  });
  it("says nothing for a form whose old open cases aren't all still waiting, or with none a year old", () => {
    expect(longWaits(doc("I-765"), "I-765")).toBeNull();
    expect(longWaits(doc("I-485", "2026-06-01"), "I-485")).toBeNull();
  });
});
