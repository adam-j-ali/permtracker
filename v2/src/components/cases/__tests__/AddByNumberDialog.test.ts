import { describe, expect, it } from "vitest";

import { MAX_NUMBERS, numbersIn } from "../AddByNumberDialog";

// A paste of case numbers becomes each PERM and wage request number once, the first 50, and says what it left out:
// a number read twice would add the same case twice.
describe("numbersIn", () => {
  it("keeps each PERM and wage request number once, in any case, across lines, commas and spaces", () => {
    const r = numbersIn("g-100-25324-425560, P-100-26125-868956\nG-100-25324-425560  P-100-26125-868956;");
    expect(r.numbers).toEqual(["G-100-25324-425560", "P-100-26125-868956"]);
    expect([r.over, r.others]).toEqual([0, 0]);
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
