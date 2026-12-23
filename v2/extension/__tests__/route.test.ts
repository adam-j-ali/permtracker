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

  it("reads a USCIS receipt, tidied, with its block, online or paper", () => {
    const r = routeQuery("ioe 000-000-0012");
    expect(r).toMatchObject({ kind: "receipt", receipt: "IOE0000000012", block: "IOE00000" });
    expect(routeQuery("EAC3590012345")).toMatchObject({ kind: "receipt", receipt: "EAC3590012345", block: "EAC359001" });
  });

  it("reads a block typed on its own", () => {
    expect(routeQuery("IOE09366")).toEqual({ kind: "block", block: "IOE09366" });
    expect(routeQuery("ioe-09366")).toEqual({ kind: "block", block: "IOE09366" });
  });

  it("tells an A-number and a short receipt what they are, in the receipt lookup's own words", () => {
    expect(routeQuery("A123456789")).toMatchObject({ kind: "invalid", message: expect.stringContaining("A-number") });
    expect(routeQuery("IOE091234567")).toMatchObject({ kind: "invalid" });
  });

  it("sends words with immigration court in them to the court lookup, the place alone", () => {
    expect(routeQuery("Miami immigration court")).toEqual({ kind: "court", name: "Miami" });
    expect(routeQuery("the Immigration Court in San Francisco")).toEqual({ kind: "court", name: "San Francisco" });
    expect(routeQuery("immigration court")).toMatchObject({ kind: "invalid", message: expect.stringContaining("city") });
    // A company with the word court alone is still a company.
    expect(routeQuery("Food Court Holdings")).toEqual({ kind: "employer", name: "Food Court Holdings" });
  });

  it("sends anything else to the employer lookup, and refuses the empty and the endless", () => {
    expect(routeQuery("Google LLC")).toEqual({ kind: "employer", name: "Google LLC" });
    expect(routeQuery("   ")).toEqual({ kind: "empty" });
    expect(routeQuery("x").kind).toBe("invalid");
    expect(routeQuery("y".repeat(121)).kind).toBe("invalid");
    expect(routeQuery("G-100-2604").kind).toBe("invalid");
  });
});

describe("figures by name", () => {
  it("reads each kind by its own word, and leaves an employer's name to the employer search", () => {
    const asked = (t: string) => {
      const r = routeQuery(t);
      return r.kind === "figures" ? [r.about, r.words] : r.kind;
    };
    expect(asked("I-130")).toEqual(["office", "I-130"]);
    expect(asked("n-400 processing time")).toEqual(["office", "N-400"]);
    expect(asked("Hartford field office")).toEqual(["office", "Hartford"]);
    expect(asked("Nebraska Service Center")).toEqual(["office", "Nebraska Service Center"]);
    expect(asked("Mumbai consulate")).toEqual(["consulate", "Mumbai"]);
    expect(asked("US embassy in Manila")).toEqual(["consulate", "Manila"]);
    expect(asked("premium I-140")).toEqual(["premium", "I-140"]);
    expect(asked("H-1B premium processing")).toEqual(["premium", "H-1B"]);
    expect(asked("premium i-140 2026-12-01")).toEqual(["premium", "i-140 2026-12-01"]);
    expect(asked("software developer wage in Austin")).toEqual(["wages", "software developer in Austin"]);
    expect(asked("wages for an accountant in New York")).toEqual(["wages", "accountant in New York"]);
    for (const name of ["Premium Health Inc", "Embassy Suites", "Customer Service Center LLC", "Wage Works Inc", "Office Depot"]) expect(asked(name)).toBe("employer");
    expect(asked("I-200-26045-123456")).toBe("case");
  });
});
