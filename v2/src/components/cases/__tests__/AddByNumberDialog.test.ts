import { describe, expect, it, vi } from "vitest";

import { MAX_NUMBERS, numbersIn } from "@/lib/cases/caseNumbersIn";
import { createPaced } from "../AddByNumberDialog";

// A paste of case numbers becomes each PERM and wage request number once, the first 50, and says what it left out:
// a number read twice would add the same case twice.
describe("numbersIn", () => {
  it("keeps each PERM and wage request number once, in any case, across lines, commas and spaces", () => {
    const r = numbersIn("g-100-25324-425560, P-100-26125-868956\nG-100-25324-425560  P-100-26125-868956;");
    expect(r.numbers).toEqual(["G-100-25324-425560", "P-100-26125-868956"]);
    expect([r.over, r.others]).toEqual([0, 0]);
  });

  it("takes an H-1B's LCA and an H-2 application, a CW-1 only once it's open, and never an E-3's LCA or a job order", () => {
    const paste = "I-200-26001-123456 H-300-26001-123456 H-400-26001-123456 C-500-26001-123456 I-203-26001-123456 JO-A-300-26001-123456";
    expect(numbersIn(paste).numbers).toEqual(["I-200-26001-123456", "H-300-26001-123456", "H-400-26001-123456"]);
    expect(numbersIn(paste).others).toBe(3);
    expect(numbersIn(paste, true).numbers).toContain("C-500-26001-123456");
  });

  it("counts the numbers that aren't PERM or wage request numbers, and ignores plain words", () => {
    const r = numbersIn("Case numbers: G-100-25324-425560 IOE0000000001 12345");
    expect(r.numbers).toEqual(["G-100-25324-425560"]);
    expect(r.others).toBe(2);
  });

  it("takes the first 50 and says how many wait", () => {
    const many = Array.from({ length: MAX_NUMBERS + 3 }, (_, i) => `G-100-25324-${String(100000 + i)}`).join("\n");
    const r = numbersIn(many);
    expect(r.numbers).toHaveLength(MAX_NUMBERS);
    expect(r.over).toBe(3);
  });
});

// The account's case limit answers past 30 at once: each case waits its turn instead of being refused.
describe("createPaced", () => {
  it("waits the time the limit names, then adds the case", async () => {
    const limited = Object.assign(new Error("limited"), { data: { kind: "RateLimited", retryAfter: 900 } });
    const make = vi.fn().mockRejectedValueOnce(limited).mockResolvedValueOnce("case-id");
    const wait = vi.fn(async () => {});
    await expect(createPaced(make, wait)).resolves.toBe("case-id");
    expect(wait).toHaveBeenCalledWith(1000);
  });

  it("passes any other refusal straight back", async () => {
    const refused = Object.assign(new Error("dates"), { data: { kind: "Invalid" } });
    const wait = vi.fn(async () => {});
    await expect(createPaced(vi.fn().mockRejectedValue(refused), wait)).rejects.toBe(refused);
    expect(wait).not.toHaveBeenCalled();
  });
});
