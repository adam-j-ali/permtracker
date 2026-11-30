import { describe, expect, it } from "vitest";

import { routeQuery } from "../src/route";

// What was typed decides the lookup, by the site's own rules (the case page's, the receipt lookup's, the block
// pages'). A receipt-shaped typo is told what's wrong, never sent to the employer search as a company name.

describe("routeQuery", () => {
  it.each([
    ["G-100-26045-123456", "perm"],
    ["  g-100-26045-123456 ", "perm"],
    ["A-23043-00641", "perm"],
    ["P-100-26045-123456", "pwd"],
    ["I-200-26055-173457", "lca"],
    ["H-400-26045-123456", "seasonal"],
  ])("sends the DOL number %s to the case lookup as %s", (typed, program) => {
    expect(routeQuery(typed)).toMatchObject({ kind: "case", program });
  });

  it("reads a USCIS receipt, tidied, with its block when it's an online one", () => {
    const r = routeQuery("ioe 091-234-5678");
    expect(r).toMatchObject({ kind: "receipt", receipt: "IOE0912345678", block: "IOE09123" });
    expect(routeQuery("EAC2190012345")).toMatchObject({ kind: "receipt", receipt: "EAC2190012345", block: null });
  });

  it("reads a block typed on its own", () => {
    expect(routeQuery("IOE09366")).toEqual({ kind: "block", block: "IOE09366" });
    expect(routeQuery("ioe-09366")).toEqual({ kind: "block", block: "IOE09366" });
  });

  it("tells an A-number and a short receipt what they are, in the receipt lookup's own words", () => {
    expect(routeQuery("A123456789")).toMatchObject({ kind: "invalid", message: expect.stringContaining("A-number") });
    expect(routeQuery("IOE091234567")).toMatchObject({ kind: "invalid" });
  });

  it("sends anything else to the employer lookup, and refuses the empty and the endless", () => {
    expect(routeQuery("Google LLC")).toEqual({ kind: "employer", name: "Google LLC" });
    expect(routeQuery("   ")).toEqual({ kind: "empty" });
    expect(routeQuery("x").kind).toBe("invalid");
    expect(routeQuery("y".repeat(121)).kind).toBe("invalid");
    expect(routeQuery("G-100-2604").kind).toBe("invalid");
  });
});
