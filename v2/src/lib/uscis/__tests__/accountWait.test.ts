import { describe, expect, it } from "vitest";

import { caseWait, waitVerdict, type GroupFigures } from "@/lib/uscis/accountWait";

const GROUP: GroupFigures = {
  filedWithYou: { asOf: "2026-12-29", forms: { "I-765": { shares: { "2026-08": "38%", "2026-01": "97%" }, monthHref: "/uscis-processing-times/i-765/{month}" } } },
  outlooks: {},
};
const TODAY = "2026-12-30";

describe("whether a wait is normal", () => {
  it("is measured by how many filed the same month are decided, and says so", () => {
    expect(caseWait("I-765", "2026-08-10", TODAY, GROUP)).toMatchObject({ headline: "Yes, so far", href: "/uscis-processing-times/i-765/2026-08", ahead: null });
    expect(caseWait("I-765", "2026-08-10", TODAY, GROUP)!.line).toBe("142 days in. 38% of the I-765s filed in August 2026 are decided on the receipts we check as of December 29, 2026.");
    expect(caseWait("I-765", "2026-01-05", TODAY, GROUP)!.headline).toBe("Longer than nearly everyone filed with you");
  });

  it("never calls a wait normal once most filed with it are decided", () => {
    expect([10, 44, 50, 56, 89, 90].map((n) => waitVerdict(n).startsWith("Yes"))).toEqual([true, true, true, false, false, false]);
  });

  it("says nothing with no figure for the form or the month, or a day still ahead", () => {
    expect(caseWait("I-140", "2026-08-10", TODAY, GROUP)).toBeNull();
    expect(caseWait("I-765", "2026-07-10", TODAY, GROUP)).toBeNull();
    expect(caseWait("I-765", "2027-01-10", TODAY, GROUP)).toBeNull();
    expect(caseWait("I-765", null, TODAY, GROUP)).toBeNull();
  });
});
