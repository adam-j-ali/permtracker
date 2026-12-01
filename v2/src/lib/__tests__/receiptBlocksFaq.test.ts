/**
 * The receipt blocks page answers, in words, the question people ask an AI ("Which receipt numbers is USCIS processing
 * now for I-485 cases?"), from the same figures its cards show (Dec 1 2026: a grounded Gemini answer cited a third
 * party's tracker and not this page). The FAQ is shown on the page and given as FAQPage data, so the two never differ.
 */
import { describe, expect, it } from "vitest";

import { receiptBlocksFaq } from "../uscisSample";

const reached = {
  reached: { month: "2026-03", counted: 51880, decided: 0.512, low: 0.507, high: 0.516 },
  blocks: ["IOE09358", "IOE09362"] as [string, string],
};

describe("receiptBlocksFaq", () => {
  it("answers which receipts USCIS is on for I-485s from the reached month, its share, its blocks and the day", () => {
    const [first] = receiptBlocksFaq(reached, "2026-11-30");
    expect(first!.q).toBe("Which receipt numbers is USCIS processing now for I-485 cases?");
    expect(first!.a).toContain("March 2026");
    expect(first!.a).toContain("51% of the 51,880 cases we checked");
    expect(first!.a).toContain("receipt blocks IOE09358 to IOE09362");
    expect(first!.a).toContain("as of November 30, 2026");
    expect(first!.a).toMatch(/isn't a place in a line/);
  });

  it("leaves the blocks out when the month's blocks aren't known, and the question out with no reached month", () => {
    const [first] = receiptBlocksFaq({ ...reached, blocks: null }, "2026-11-30");
    expect(first!.a).not.toContain("receipt blocks");
    const none = receiptBlocksFaq(null, "2026-11-30");
    expect(none.map((f) => f.q)).not.toContain("Which receipt numbers is USCIS processing now for I-485 cases?");
    expect(none.length).toBeGreaterThan(0);
  });

  it("explains the block and the update in plain text, with no receipt number of anyone's", () => {
    const all = receiptBlocksFaq(reached, "2026-11-30");
    expect(all.map((f) => f.q)).toEqual([
      "Which receipt numbers is USCIS processing now for I-485 cases?",
      "How do I find the receipt block my case is in?",
      "How often do these figures change?",
    ]);
    for (const f of all) {
      expect(f.a).not.toMatch(/[A-Z]{3}\d{10}/);
      expect(f.a).not.toMatch(/<|>/);
    }
  });
});
