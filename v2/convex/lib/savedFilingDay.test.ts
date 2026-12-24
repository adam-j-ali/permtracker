import { describe, expect, it } from "vitest";

import { i140FilingDayLine } from "./savedFilingDay";

// 180 days counting October 1, 2026 as the first: 31 in October, 30, 31, 31 and 28 make 151 by the end of February, so
// the 180th is March 29, 2027.
const CERTIFIED = { eta9089CertificationDate: "2026-10-01" };
const line = (c: object, today = "2026-12-24") => i140FilingDayLine({ ...CERTIFIED, ...c }, today, true);

describe("the last day to file the I-140 on a saved case", () => {
  it("is the 180th day counting the certification's, or the day DOL printed", () => {
    expect(line({})).toBe("Last day to file the I-140: March 29, 2027");
    expect(line({ eta9089ExpirationDate: "2027-03-28" })).toBe("Last day to file the I-140: March 28, 2027");
    expect(line({ eta9089ExpirationDate: "not a day" })).toBe("Last day to file the I-140: March 29, 2027");
  });

  it("stays open on the day itself and has passed the day after", () => {
    expect(line({}, "2027-03-29")).toBe("Today, March 29, 2027, is the last day to file the I-140");
    expect(line({}, "2027-03-30")).toBe("The last day to file the I-140 was March 29, 2027, and it has passed. If the I-140 was filed, add the day on your case page.");
  });

  it("says the I-140 is filed, by its day or its receipt, never by a day still planned", () => {
    expect(line({ i140FilingDate: "2026-11-02" }, "2027-06-01")).toBe("I-140 filed November 2, 2026");
    expect(line({ i140ReceiptNumber: "IOE0000000012" })).toBe("I-140 filed");
    expect(line({ i140FilingDate: "2027-02-01" })).toBe("Last day to file the I-140: March 29, 2027");
  });

  it("says nothing once USCIS decided, without a certification, on a kind with no PERM, or while it isn't allowed", () => {
    expect(line({ i140FilingDate: "2026-11-02", i140ApprovalDate: "2026-12-01" })).toBeNull();
    expect(line({ eta9089CertificationDate: undefined })).toBeNull();
    expect(line({ eta9089CertificationDate: "2027-01-02" })).toBeNull();
    expect(line({ caseBasis: "family" })).toBeNull();
    expect(line({ ebCategory: "EB-1A" })).toBeNull();
    expect(i140FilingDayLine(CERTIFIED, "2026-12-24", false)).toBeNull();
  });
});
