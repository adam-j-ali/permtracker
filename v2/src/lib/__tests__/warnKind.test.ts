import { describe, expect, it } from "vitest";

import { warnKind } from "@/lib/warnStates";

describe("a WARN notice's kind in plain words", () => {
  it("reads each state's wording as one of five kinds", () => {
    expect(warnKind("Mass Layoff - No Recall Note: Performing work at SBYA facility")).toBe("Layoff");
    expect(warnKind("L/O")).toBe("Layoff");
    expect(warnKind("Closure, Permanent")).toBe("Closure");
    expect(warnKind("Facility closure")).toBe("Closure");
    expect(warnKind("Layoff Temporary")).toBe("Temporary layoff or closure");
    expect(warnKind("Amendment - Change in date")).toBe("Change to an earlier notice");
    expect(warnKind("Loss of Contract")).toBe("Layoff");
    expect(warnKind("Other")).toBe("Other");
    expect(warnKind("")).toBeNull();
  });
});
