import { describe, expect, it } from "vitest";

import table from "../../../../scripts/data/account_next_codes.json";
import { nextCode } from "../nextCodes";

/** What came next after a code: only a count the data holds, said for the form it was counted on. */
describe("what came next after a code", () => {
  it("names the usual one only when more than half the people saw it", () => {
    const iaf = nextCode("I-485", "IAF")!;
    expect(iaf.lead).toMatch(/^Usually FTA0, typically \d+ days later$/);
    expect(nextCode("I-485", "FTA0")!.lead).toBe("It varies");
    expect(nextCode("I-485", "FTA0")!.rows.map((r) => r.label)).toContain("Another FTA0");
  });

  it("says so when it was the newest code for most, and flags the approval code as shared too often", () => {
    expect(nextCode("I-485", "H008")!.lead).toBe("Often nothing yet");
    expect(nextCode("I-485", "H008")!.rows[0]).toEqual({ label: "Nothing newer yet", people: table.forms["I-485"].codes.H008.newest });
    expect(nextCode("I-485", "FTA0")!.overcounted).toBe(true);
    expect(nextCode("I-485", "IAF")!.overcounted).toBe(iafNamesApproval());
  });

  it("says nothing for another form, an unknown code, or one too few people shared", () => {
    expect(nextCode("I-130", "FTA0")).toBeNull();
    expect(nextCode(null, "FTA0")).toBeNull();
    expect(nextCode("I-485", "QZ9")).toBeNull();
    for (const f of Object.values(table.forms)) {
      for (const c of Object.values(f.codes)) {
        expect(c.people).toBeGreaterThanOrEqual(table.floor);
        for (const n of c.next) expect(n.people).toBeGreaterThanOrEqual(table.floor);
      }
    }
  });
});

const iafNamesApproval = () => table.forms["I-485"].codes.IAF.next.some((n) => n.code === "H008");
