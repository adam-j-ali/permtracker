import { describe, expect, it } from "vitest";

import {
  blockOfReceipt,
  formName,
  receiptBlockView,
  receiptFigures,
  receiptReachedView,
  shownStatus,
  type ReceiptSources,
} from "@/lib/myReceipts";
import { formView } from "@/lib/uscisBoard";
import type { SampleMonthsDoc } from "@/lib/uscisSample";

describe("shownStatus", () => {
  // 2026-11-28 15:00 UTC is 10 AM Eastern on the 28th; 2026-11-29 03:00 UTC is still the 28th in Eastern time.
  const MS_28TH = Date.UTC(2026, 10, 28, 15);
  const LATE_28TH = Date.UTC(2026, 10, 29, 3);
  const seen = { form: "I-485", grp: "waiting", status: "Case Was Received", checked_on: "2026-11-27", since_on: "2026-11-02" };
  const watch = { status: "Case Was Approved", group: "approved", checkedAt: MS_28TH, changedAt: Date.UTC(2026, 10, 20, 15), notFound: false };

  it("shows the alert's newer reading, dated by Eastern days", () => {
    expect(shownStatus(watch, seen)).toEqual({
      status: "Case Was Approved",
      grp: "approved",
      checkedDay: "2026-11-28",
      sinceDay: "2026-11-20",
      from: "alert",
    });
  });

  it("dates an evening check by the Eastern day it fell on", () => {
    expect(shownStatus({ ...watch, checkedAt: LATE_28TH }, null)?.checkedDay).toBe("2026-11-28");
  });

  it("shows the sample's reading when it's newer or the alert has none", () => {
    expect(shownStatus({ ...watch, checkedAt: Date.UTC(2026, 10, 20, 15) }, seen)?.from).toBe("sample");
    expect(shownStatus(null, seen)).toEqual({
      status: "Case Was Received",
      grp: "waiting",
      checkedDay: "2026-11-27",
      sinceDay: "2026-11-02",
      from: "sample",
    });
    expect(shownStatus({ status: null, group: null, checkedAt: null, changedAt: null, notFound: false }, seen)?.from).toBe("sample");
  });

  it("prefers the alert on the same day: it checks every hour", () => {
    expect(shownStatus({ ...watch, checkedAt: Date.UTC(2026, 10, 27, 15) }, seen)?.from).toBe("alert");
  });

  it("files an alert status the checker gave no group under other", () => {
    expect(shownStatus({ ...watch, group: null }, null)?.grp).toBe("other");
  });

  it("leaves out a reading of no case under the number, and is null with nothing read", () => {
    expect(shownStatus({ ...watch, notFound: true }, seen)?.from).toBe("sample");
    expect(shownStatus(null, null)).toBeNull();
  });
});

const rows = (approved: number, waiting: number) => [
  { grp: "approved", status: "", n: approved },
  { grp: "waiting", status: "Case Was Received", n: waiting },
];

const MIXED = { "I-485": rows(100, 60), "I-765": rows(10, 5), "I-131": rows(30, 10) };

/** A form's figure in a month the sample read number by number, from counts by group. */
const counted = (approved: number, waiting: number) => {
  const n = approved + waiting;
  const g = (k: number) => ({ count: k, estimated: k, share: k / n, low: k / n, high: k / n });
  return {
    counted: n, walked_cases: n, drawn_cases: 0, rest_unknown: false, rest_share: null,
    groups: { approved: g(approved), denied: g(0), withdrawn: g(0), closed: g(0), revoked: g(0), rfe: g(0), waiting: g(waiting) },
  };
};

/** The sample's months record, the one the blocks page and each form's month pages read (Dec 2 2026). */
const MONTHS: SampleMonthsDoc = {
  as_of: "2026-11-29",
  groups: [],
  by_month: {
    "2026-03": { _whole: 1, _walked_share: 1, "I-485": counted(124, 76) },
    "2026-04": { _whole: 1, _walked_share: 1, "I-485": counted(74, 106) },
    // Too few cases to say a month is half decided.
    "2026-05": { _whole: 1, _walked_share: 1, "I-765": counted(9, 1) },
  },
} as unknown as SampleMonthsDoc;

const SPANS = {
  IOE09340: { _received_from: "2026-03-02", _received_to: "2026-03-09" },
  IOE09341: { _received_from: "2026-03-20", _received_to: "2026-04-02" },
  IOE09350: { _received_from: "2026-05-01", _received_to: "2026-05-08" },
};

describe("blockOfReceipt", () => {
  it("names an online receipt's block and none for a paper one", () => {
    expect(blockOfReceipt("IOE0000000001")).toBe("IOE00000");
    expect(blockOfReceipt("EAC3512345678")).toBeNull();
    expect(blockOfReceipt("IOE00000")).toBeNull();
  });
});

describe("formName", () => {
  it("says a form the way people do, and the bare number otherwise", () => {
    expect(formName("I-485")).toBe("I-485, green card");
    expect(formName("I-485J")).toBe("I-485J");
  });
});

describe("receiptBlockView", () => {
  // A block received in March 2026, with 160 I-485s, 40 I-131s and 15 I-765s.
  const MARCH = { _walked_share: 1, _received_from: "2026-03-02", _received_to: "2026-03-09" };

  it("shows the receipt's own form when the block holds enough of it", () => {
    const view = receiptBlockView("IOE00000", "I-485", "2026-11-29", MIXED, MARCH);
    expect(view).toMatchObject({ block: "IOE00000", form: "I-485", every: true, asOf: "2026-11-29" });
    expect(view!.mix.total).toBe(160);
    // Every number checked: the card names the block's cases of every form.
    expect(view!.blockCases).toBe(215);
    expect(view!.line).toContain("I-485 (green card) cases");
    expect(view!.line).toContain("permtracker.app/uscis-receipt-blocks/IOE00000#form=I-485");
  });

  it("says nothing with too few of the receipt's own form, never another form's share", () => {
    expect(receiptBlockView("IOE00000", "I-765", "2026-11-29", MIXED, MARCH)).toBeNull();
    expect(receiptBlockView("IOE00000", "I-131", "2026-11-29", MIXED, MARCH)).toBeNull();
    expect(receiptBlockView("IOE00000", "I-140", "2026-11-29", MIXED, MARCH)).toBeNull();
  });

  it("says nothing for a block received over three years ago, or on no day on record", () => {
    const at = (day: string) => receiptBlockView("IOE00000", "I-485", "2026-11-29", MIXED, { _walked_share: 1, _received_from: day, _received_to: day });
    expect(at("2023-11-30")).not.toBeNull();
    expect(at("2023-11-29")).toBeNull();
    expect(receiptBlockView("IOE00000", "I-485", "2026-11-29", MIXED, { _walked_share: 1 })).toBeNull();
  });

  it("carries the days the block's cases were received", () => {
    const view = receiptBlockView("IOE00000", "I-485", "2026-11-29", MIXED, {
      _walked_share: 1,
      _received_from: "2026-03-02",
      _received_to: "2026-03-09",
    });
    expect(view!.received).toEqual({ from: "2026-03-02", to: "2026-03-09" });
  });

  it("is nothing before the first load, or for a block with no case", () => {
    expect(receiptBlockView("IOE00000", "I-485", null, MIXED, undefined)).toBeNull();
    expect(receiptBlockView("IOE00000", "I-485", "2026-11-29", undefined, undefined)).toBeNull();
    expect(receiptBlockView("IOE00000", "I-485", "2026-11-29", {}, undefined)).toBeNull();
  });
});

describe("receiptReachedView", () => {
  it("names the month USCIS has reached for the form, the month after, and its blocks", () => {
    const view = receiptReachedView("I-485", MONTHS, SPANS);
    expect(view).toMatchObject({ form: "I-485", name: "I-485, green card", asOf: "2026-11-29", blocks: ["IOE09340", "IOE09341"] });
    expect(view!.reached.month).toBe("2026-03");
    expect(view!.next?.month).toBe("2026-04");
  });

  it("is nothing when no month is half decided over enough cases", () => {
    expect(receiptReachedView("I-765", MONTHS, SPANS)).toBeNull();
    expect(receiptReachedView("I-131", MONTHS, SPANS)).toBeNull();
    expect(receiptReachedView("I-485", null, SPANS)).toBeNull();
  });

  it("still names the month when the blocks couldn't be read", () => {
    expect(receiptReachedView("I-485", MONTHS, null)!.blocks).toBeNull();
  });

  it("names the month the blocks page names, from the same record (Dec 2 2026: the app said January for the I-131, the page December)", () => {
    expect(receiptReachedView("I-485", MONTHS, SPANS)!.reached.month).toBe(formView(MONTHS, "I-485", "I-485").reached!.reached.month);
  });
});

describe("receiptFigures", () => {
  const src: ReceiptSources = {
    seen: {
      IOE0000000001: { form: "I-485", grp: "waiting", status: "Case Was Received", checked_on: "2026-11-28", since_on: "2026-11-02" },
    },
    mixAsOf: "2026-11-29",
    mixes: { IOE00000: MIXED },
    blockFigures: { IOE00000: { _walked_share: 1, _received_from: "2026-06-29", _received_to: "2026-07-06" } },
    reached: MONTHS,
    spans: SPANS,
  };

  it("puts the sample's status, the block card and the receipt month together", () => {
    const got = receiptFigures("IOE0000000001", "I-485", src);
    expect(got.seen?.status).toBe("Case Was Received");
    expect(got.block?.form).toBe("I-485");
    expect(got.reached?.reached.month).toBe("2026-03");
  });

  it("trusts the sample's form over the case field's", () => {
    const got = receiptFigures("IOE0000000001", "I-765", src);
    expect(got.form).toBe("I-485");
    expect(got.block?.form).toBe("I-485");
  });

  it("places the receipt among the cases filed the same month: the share of that month USCIS has decided (Dec 8 2026)", () => {
    // Arrange: the receipt's block was received in April 2026, when 74 of 180 online I-485s are decided.
    const april = { ...src, blockFigures: { IOE00000: { _walked_share: 1, _received_from: "2026-04-02", _received_to: "2026-04-09" } } };
    // Act
    const got = receiptFigures("IOE0000000001", "I-485", april);
    // Assert
    expect(got.cohort).toEqual({ month: "2026-04", decided: 74 / 180, counted: 180, full: true });
  });

  it("gives no cohort when the block's days run across two months, or its month isn't in the record", () => {
    const across = { ...src, blockFigures: { IOE00000: { _walked_share: 1, _received_from: "2026-03-30", _received_to: "2026-04-02" } } };
    expect(receiptFigures("IOE0000000001", "I-485", across).cohort).toBeNull();
    const unknown = { ...src, blockFigures: { IOE00000: { _walked_share: 1, _received_from: "2025-01-02", _received_to: "2025-01-09" } } };
    expect(receiptFigures("IOE0000000001", "I-485", unknown).cohort).toBeNull();
  });

  it("gives a paper receipt its month and no block, and an unread number no status", () => {
    const got = receiptFigures("EAC3512345678", "I-485", src);
    expect(got).toMatchObject({ receipt: "EAC3512345678", form: "I-485", seen: null, block: null });
    expect(got.reached?.form).toBe("I-485");
  });
});
