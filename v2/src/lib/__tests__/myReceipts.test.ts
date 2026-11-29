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
import type { SampleReachedDoc } from "@/lib/uscisSample";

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

  it("prefers the alert on the same day: it checks every 4 hours", () => {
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

const BY_FORM = { "I-485": rows(40, 20), "I-765": rows(10, 5), "I-131": rows(30, 10) };

const REACHED: SampleReachedDoc = {
  as_of: "2026-11-29",
  forms: {
    "I-485": [
      { month: "2026-03", counted: 200, decided: 0.62, low: 0.55, high: 0.68 },
      { month: "2026-04", counted: 180, decided: 0.41, low: 0.34, high: 0.48 },
    ],
    "I-765": [{ month: "2026-05", counted: 10, decided: 0.9, low: 0.6, high: 0.98 }],
  },
};

const SPANS = {
  IOE09340: { _received_from: "2026-03-02", _received_to: "2026-03-09" },
  IOE09341: { _received_from: "2026-03-20", _received_to: "2026-04-02" },
  IOE09350: { _received_from: "2026-05-01", _received_to: "2026-05-08" },
};

describe("blockOfReceipt", () => {
  it("names an online receipt's block and none for a paper one", () => {
    expect(blockOfReceipt("IOE0935123456")).toBe("IOE09351");
    expect(blockOfReceipt("EAC3512345678")).toBeNull();
    expect(blockOfReceipt("IOE09351")).toBeNull();
  });
});

describe("formName", () => {
  it("says a form the way people do, and the bare number otherwise", () => {
    expect(formName("I-485")).toBe("I-485, green card");
    expect(formName("I-485J")).toBe("I-485J");
  });
});

describe("receiptBlockView", () => {
  it("shows the receipt's own form when the block holds enough of it", () => {
    const view = receiptBlockView("IOE09351", "I-485", "2026-11-29", BY_FORM, { _walked_share: 1 });
    expect(view).toMatchObject({ block: "IOE09351", form: "I-485", every: true, asOf: "2026-11-29" });
    expect(view!.mix.total).toBe(60);
    // Every number checked: the card names the block's cases of every form.
    expect(view!.blockCases).toBe(115);
    expect(view!.line).toContain("I-485 (green card) cases");
    expect(view!.line).toContain("permtracker.app/uscis-receipt-blocks/IOE09351#form=I-485");
  });

  it("falls back to every form when the block holds too few of the receipt's form", () => {
    const view = receiptBlockView("IOE09351", "I-765", "2026-11-29", BY_FORM, { _walked_share: 0.2 });
    expect(view!.form).toBeUndefined();
    expect(view!.mix.total).toBe(115);
    expect(view!.every).toBe(false);
    expect(view!.blockCases).toBeUndefined();
  });

  it("carries the days the block's cases were received", () => {
    const view = receiptBlockView("IOE09351", "I-485", "2026-11-29", BY_FORM, {
      _walked_share: 1,
      _received_from: "2026-03-02",
      _received_to: "2026-03-09",
    });
    expect(view!.received).toEqual({ from: "2026-03-02", to: "2026-03-09" });
  });

  it("is nothing before the first load, or for a block with no case", () => {
    expect(receiptBlockView("IOE09351", "I-485", null, BY_FORM, undefined)).toBeNull();
    expect(receiptBlockView("IOE09351", "I-485", "2026-11-29", undefined, undefined)).toBeNull();
    expect(receiptBlockView("IOE09351", "I-485", "2026-11-29", {}, undefined)).toBeNull();
  });
});

describe("receiptReachedView", () => {
  it("names the month USCIS has reached for the form, the month after, and its blocks", () => {
    const view = receiptReachedView("I-485", REACHED, SPANS);
    expect(view).toMatchObject({ form: "I-485", name: "I-485, green card", asOf: "2026-11-29", blocks: ["IOE09340", "IOE09341"] });
    expect(view!.reached.month).toBe("2026-03");
    expect(view!.next?.month).toBe("2026-04");
  });

  it("is nothing when no month is half decided over enough cases", () => {
    expect(receiptReachedView("I-765", REACHED, SPANS)).toBeNull();
    expect(receiptReachedView("I-131", REACHED, SPANS)).toBeNull();
    expect(receiptReachedView("I-485", null, SPANS)).toBeNull();
  });

  it("still names the month when the blocks couldn't be read", () => {
    expect(receiptReachedView("I-485", REACHED, null)!.blocks).toBeNull();
  });
});

describe("receiptFigures", () => {
  const src: ReceiptSources = {
    seen: {
      IOE0935123456: { form: "I-485", grp: "waiting", status: "Case Was Received", checked_on: "2026-11-28", since_on: "2026-11-02" },
    },
    mixAsOf: "2026-11-29",
    mixes: { IOE09351: BY_FORM },
    blockFigures: { IOE09351: { _walked_share: 1 } },
    reached: REACHED,
    spans: SPANS,
  };

  it("puts the sample's status, the block card and the receipt month together", () => {
    const got = receiptFigures("IOE0935123456", "I-485", src);
    expect(got.seen?.status).toBe("Case Was Received");
    expect(got.block?.form).toBe("I-485");
    expect(got.reached?.reached.month).toBe("2026-03");
  });

  it("trusts the sample's form over the case field's", () => {
    const got = receiptFigures("IOE0935123456", "I-765", src);
    expect(got.form).toBe("I-485");
    expect(got.block?.form).toBe("I-485");
  });

  it("gives a paper receipt its month and no block, and an unread number no status", () => {
    const got = receiptFigures("EAC3512345678", "I-485", src);
    expect(got).toMatchObject({ receipt: "EAC3512345678", form: "I-485", seen: null, block: null });
    expect(got.reached?.form).toBe("I-485");
  });
});
