import { describe, it, expect } from "vitest";
import { format, subDays } from "date-fns";
import { determineReopenStatus } from "../caseListHelpers";
import { calculateAutoStatus } from "../perm/statusCalculation";

/**
 * A reopened case takes the stage its dates give everywhere else (convex/lib/perm/statusCalculation.ts), so the case
 * and progress status are one thing throughout (perm_flow.md, Ideas: "overall the case and progress status needs to
 * be standardized throughout"). Reopening sets progressStatusOverride false, so the next edit recomputes the stage
 * with calculateAutoStatus; a reopen rule of its own made a reopened case change stage on an unrelated edit.
 */

const day = (daysAgo: number) => format(subDays(new Date(), daysAgo), "yyyy-MM-dd");

/** Every basic recruitment step done, the last one `endedDaysAgo` ago. */
function recruitmentDone(endedDaysAgo: number) {
  return {
    pwdFilingDate: day(300),
    pwdDeterminationDate: day(250),
    pwdExpirationDate: day(-200),
    jobOrderStartDate: day(endedDaysAgo + 40),
    jobOrderEndDate: day(endedDaysAgo + 5),
    sundayAdFirstDate: day(endedDaysAgo + 20),
    sundayAdSecondDate: day(endedDaysAgo + 13),
    noticeOfFilingStartDate: day(endedDaysAgo + 30),
    noticeOfFilingEndDate: day(endedDaysAgo),
  };
}

describe("reopening a PERM case", () => {
  it("reopens in the waiting period as the dates put it elsewhere: recruitment done, waiting", () => {
    const c = recruitmentDone(10);
    expect(calculateAutoStatus(c)).toEqual({ caseStatus: "recruitment", progressStatus: "waiting_period" });
    expect(determineReopenStatus(c)).toEqual({ caseStatus: "recruitment", progressStatus: "waiting_period" });
  });

  it("keeps a case whose recruitment isn't complete in recruitment, however long ago a step ended", () => {
    const { noticeOfFilingStartDate: _s, noticeOfFilingEndDate: _e, ...noNotice } = recruitmentDone(40);
    expect(determineReopenStatus(noNotice)).toEqual({ caseStatus: "recruitment", progressStatus: "working" });
  });

  it("opens the ETA 9089 once the 30 days after the last step have passed", () => {
    expect(determineReopenStatus(recruitmentDone(40))).toEqual({ caseStatus: "eta9089", progressStatus: "working" });
  });

  it("reopens a denied ETA 9089 on its denial path, a request still owed", () => {
    const c = { ...recruitmentDone(200), eta9089FilingDate: day(150), eta9089DenialDate: day(10) };
    expect(determineReopenStatus(c)).toEqual({ caseStatus: "eta9089", progressStatus: "working" });
  });

  it("reopens a case closed for a denied I-140 at the I-140 filed, the denial set aside", () => {
    const c = {
      ...recruitmentDone(300),
      eta9089FilingDate: day(250),
      eta9089CertificationDate: day(150),
      i140FilingDate: day(100),
      i140DenialDate: day(10),
    };
    expect(determineReopenStatus(c)).toEqual({ caseStatus: "i140", progressStatus: "filed" });
  });

  it("agrees with the central rule, denial aside, for every stage", () => {
    const cases = [
      {},
      { pwdFilingDate: day(30) },
      { pwdFilingDate: day(60), pwdDeterminationDate: day(10) },
      { pwdFilingDate: day(60), pwdDeterminationDate: day(40), jobOrderStartDate: day(20) },
      recruitmentDone(5),
      recruitmentDone(45),
      { ...recruitmentDone(100), eta9089FilingDate: day(50) },
      {
        ...recruitmentDone(100),
        eta9089FilingDate: day(50),
        rfiEntries: [{ receivedDate: day(5), responseDueDate: day(-25) }],
      },
      { ...recruitmentDone(200), eta9089FilingDate: day(150), eta9089CertificationDate: day(20) },
      { ...recruitmentDone(300), eta9089FilingDate: day(250), eta9089CertificationDate: day(150), i140FilingDate: day(100) },
      {
        ...recruitmentDone(300),
        eta9089FilingDate: day(250),
        eta9089CertificationDate: day(150),
        i140FilingDate: day(100),
        i140ApprovalDate: day(20),
      },
    ];
    for (const c of cases) {
      expect(determineReopenStatus(c), JSON.stringify(c)).toEqual(calculateAutoStatus(c));
    }
  });
});
