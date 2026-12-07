import { describe, expect, it } from "vitest";

import { blockPush, receiptPush } from "./uscisPushWords";

const R = "EAC3512345678";

describe("a receipt's browser notification", () => {
  it("names the receipt, the move and where to look", () => {
    expect(receiptPush(R, "Case Was Received", "Case Was Approved")).toEqual({
      title: `USCIS updated ${R}`,
      body: "USCIS changed the status from Case Was Received to Case Was Approved. Tap to open the receipt.",
      tag: `receipt-${R}`,
      url: `https://permtracker.app/uscis-case-status?receipt=${R}`,
    });
  });

  it("never repeats the title's receipt number in its body: a lock screen shows about three lines", () => {
    expect(receiptPush(R, "Case Was Received", "Case Was Approved").body).not.toContain(R);
  });

  it("keeps a long status inside what a notification shows", () => {
    const long = "Case Was Updated To Show Fingerprints Were Taken And More Words ".repeat(5).trim();
    expect(receiptPush(R, long, long).body.length).toBeLessThanOrEqual(240);
  });
});

describe("a block's browser notification", () => {
  const counts = { total: 400, approved: 210, denied: 10, rfe: 20, waiting: 160 };
  const snap = { byForm: { "I-765": counts } };

  it("says the news the email would lead with, and opens the block on the form followed", () => {
    const push = blockPush("IOE09366", "I-765", ["m50:I-765"], snap);
    expect(push.title).toBe("IOE09366 passed 50% approved");
    expect(push.body).toBe("53% of the block's I-765 cases are approved now (210 of 400), past 50%.");
    expect(push.url).toBe("https://permtracker.app/uscis-receipt-blocks/IOE09366#form=I-765");
    expect(push.tag).toBe("block-IOE09366-I-765");
  });

  it("follows every form when none is chosen", () => {
    const push = blockPush("IOE09366", undefined, ["every"], snap);
    expect(push.title).toBe("IOE09366: every number checked");
    expect(push.url).toBe("https://permtracker.app/uscis-receipt-blocks/IOE09366");
    expect(push.tag).toBe("block-IOE09366");
  });

  it("never sends an empty body", () => {
    expect(blockPush("IOE09366", "I-765", ["week:2026-11-30"], snap).body.length).toBeGreaterThan(0);
  });
});
