/**
 * The stage of a case whose category needs no labor certification (EB-1, EB-2 with a national interest waiver, EB-4,
 * EB-5): its road starts at the I-140, and no PERM date it may still hold moves it.
 */
import { describe, expect, it } from "vitest";

import { calculateAutoStatus } from "./statusCalculation";

describe("calculateAutoStatus for a case with no PERM", () => {
  it("starts at the I-140, never the PWD", () => {
    expect(calculateAutoStatus({ ebCategory: "EB-2-NIW" })).toEqual({ caseStatus: "i140", progressStatus: "working" });
    expect(calculateAutoStatus({ ebCategory: "EB-1A" })).toEqual({ caseStatus: "i140", progressStatus: "working" });
  });

  it("moves with the I-140: filed, then approved", () => {
    expect(calculateAutoStatus({ ebCategory: "EB-2-NIW", i140FilingDate: "2026-03-02" })).toEqual({ caseStatus: "i140", progressStatus: "filed" });
    expect(calculateAutoStatus({ ebCategory: "EB-1A", i140FilingDate: "2026-03-02", i140ApprovalDate: "2026-06-01" })).toEqual({
      caseStatus: "i140",
      progressStatus: "approved",
    });
  });

  it("reads none of the PERM dates a case kept when its category changed", () => {
    const held = {
      pwdFilingDate: "2025-01-06",
      pwdDeterminationDate: "2025-03-03",
      eta9089FilingDate: "2025-09-02",
      rfiEntries: [{ receivedDate: "2025-10-01" }],
    };
    expect(calculateAutoStatus({ ebCategory: "EB-2-NIW", ...held })).toEqual({ caseStatus: "i140", progressStatus: "working" });
    // The same dates on a case that needs a labor certification still move it, as before.
    expect(calculateAutoStatus({ ebCategory: "EB-2", ...held }).caseStatus).toBe("eta9089");
  });

  it("takes an open evidence request on the I-140 and a denial the way an employment case does", () => {
    expect(calculateAutoStatus({ ebCategory: "EB-2-NIW", i140FilingDate: "2026-03-02", rfeEntries: [{ receivedDate: "2026-04-01" }] })).toEqual({
      caseStatus: "i140",
      progressStatus: "rfi_rfe",
    });
    expect(calculateAutoStatus({ ebCategory: "EB-1A", i140FilingDate: "2026-03-02", i140DenialDate: "2026-05-01" })).toEqual({
      caseStatus: "closed",
      progressStatus: "filed",
    });
  });

  it("goes on to the I-485 or the consulate, and the card, as any case does", () => {
    expect(calculateAutoStatus({ ebCategory: "EB-2-NIW", i140ApprovalDate: "2026-06-01", i485FilingDate: "2026-07-01" })).toEqual({
      caseStatus: "i485",
      progressStatus: "filed",
    });
    expect(calculateAutoStatus({ ebCategory: "EB-5", cardReceivedDate: "2027-01-04" })).toEqual({ caseStatus: "complete", progressStatus: "approved" });
  });
});

describe("firstStageOf", () => {
  it("is where a new case starts by its road: the PWD, the I-140 or the I-130", async () => {
    const { firstStageOf } = await import("./statusCalculation");
    expect(firstStageOf({})).toBe("pwd");
    expect(firstStageOf({ ebCategory: "EB-3-skilled" })).toBe("pwd");
    expect(firstStageOf({ ebCategory: "EB-2-NIW" })).toBe("i140");
    expect(firstStageOf({ ebCategory: "EB-5" })).toBe("i140");
    expect(firstStageOf({ caseBasis: "family" })).toBe("i130");
  });
});
