import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  getUrgencyLevel,
  calculateNextAction,
  calculateNextDeadline,
  type NextUpCaseData,
} from "../next-up-section.utils";

// getUrgencyLevel

describe("getUrgencyLevel", () => {
  it.each([
    [-5, "overdue"],
    [0, "urgent"],
    [7, "urgent"],
    [15, "soon"],
    [30, "soon"],
    [31, "normal"],
    [100, "normal"],
  ] as const)("returns %s for %i days", (days, expected) => {
    expect(getUrgencyLevel(days)).toBe(expected);
  });
});

// calculateNextAction

const baseCaseData: NextUpCaseData = {
  caseStatus: "pwd",
  progressStatus: "on_track",
};

// Prerequisite dates for reaching specific stages in date-driven logic
const pwdDone = {
  pwdFilingDate: "2025-01-01",
  pwdDeterminationDate: "2025-02-01",
};

const recruitmentDone = {
  ...pwdDone,
  jobOrderStartDate: "2025-02-15",
  jobOrderEndDate: "2025-03-17",
  noticeOfFilingStartDate: "2025-02-20",
  noticeOfFilingEndDate: "2025-03-06",
  sundayAdFirstDate: "2025-02-23",
  sundayAdSecondDate: "2025-03-02",
};

describe("calculateNextAction", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-06-01T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns null for closed cases", () => {
    expect(
      calculateNextAction({ ...baseCaseData, caseStatus: "closed" })
    ).toBeNull();
  });

  it("returns 'File PWD' when no PWD filing date", () => {
    const result = calculateNextAction({ ...baseCaseData, caseStatus: "pwd" });
    expect(result).not.toBeNull();
    expect(result!.action).toBe("File PWD");
  });

  it("returns 'Wait for PWD' when filed but not determined", () => {
    const result = calculateNextAction({
      ...baseCaseData,
      caseStatus: "pwd",
      pwdFilingDate: "2025-01-01",
    });
    expect(result!.action).toBe("Wait for PWD");
  });

  it("returns 'Start recruitment' when PWD determined", () => {
    const result = calculateNextAction({
      ...baseCaseData,
      caseStatus: "pwd",
      pwdFilingDate: "2025-01-01",
      pwdDeterminationDate: "2025-05-01",
    });
    expect(result!.action).toBe("Start recruitment");
  });

  it("prioritizes active RFI over stage actions", () => {
    const result = calculateNextAction({
      ...baseCaseData,
      ...recruitmentDone,
      caseStatus: "eta9089",
      eta9089FilingDate: "2025-04-01",
      rfiEntries: [
        {
          receivedDate: "2025-05-01",
          responseDueDate: "2025-07-01",
        },
      ],
    });
    expect(result!.action).toBe("Respond to RFI");
  });

  it("asks for the audit's answer once when the letter is also logged as an RFI", () => {
    const audited = {
      ...baseCaseData,
      ...recruitmentDone,
      caseStatus: "eta9089" as const,
      eta9089FilingDate: "2025-04-01",
      eta9089AuditDate: "2025-06-01",
      eta9089AuditDueDate: "2099-07-01",
      rfiEntries: [{ receivedDate: "2025-06-01", responseDueDate: "2099-07-01" }],
    };
    expect(calculateNextAction(audited)!.action).toBe("Answer the audit");
    // Another request open beside it: the sooner of the two is next.
    const beside = (responseDueDate: string) => calculateNextAction({ ...audited, rfiEntries: [{ receivedDate: "2025-06-04", responseDueDate }] })!.action;
    expect(beside("2099-06-20")).toBe("Respond to RFI");
    expect(beside("2099-07-15")).toBe("Answer the audit");
    expect(calculateNextAction({ ...audited, eta9089AuditResponseDate: "2025-06-20" })!.action).toBe("Wait for certification");
  });

  it("prioritizes active RFE over stage actions", () => {
    const result = calculateNextAction({
      ...baseCaseData,
      ...recruitmentDone,
      caseStatus: "i140",
      eta9089FilingDate: "2025-04-01",
      eta9089CertificationDate: "2025-05-01",
      i140FilingDate: "2025-05-15",
      rfeEntries: [
        {
          receivedDate: "2025-05-20",
          responseDueDate: "2025-07-01",
        },
      ],
    });
    expect(result!.action).toBe("Respond to RFE");
  });

  it("skips answered RFI entries", () => {
    const result = calculateNextAction({
      ...baseCaseData,
      ...recruitmentDone,
      caseStatus: "eta9089",
      eta9089FilingDate: "2025-04-01",
      rfiEntries: [
        {
          receivedDate: "2025-05-01",
          responseDueDate: "2025-07-01",
          responseSubmittedDate: "2025-05-15",
        },
      ],
    });
    expect(result!.action).toBe("Wait for certification");
  });

  // Recruitment stage
  it("returns 'Start recruitment' when PWD done but no recruitment dates", () => {
    const result = calculateNextAction({
      ...baseCaseData,
      ...pwdDone,
      caseStatus: "recruitment",
    });
    expect(result!.action).toBe("Start recruitment");
  });

  it("returns 'Post job order' when other recruitment exists but no job order", () => {
    const result = calculateNextAction({
      ...baseCaseData,
      ...pwdDone,
      caseStatus: "recruitment",
      noticeOfFilingStartDate: "2025-02-20",
      noticeOfFilingEndDate: "2025-03-06",
    });
    expect(result!.action).toBe("Post job order");
  });

  it("returns 'Post notice of filing' after job order", () => {
    const result = calculateNextAction({
      ...baseCaseData,
      ...pwdDone,
      caseStatus: "recruitment",
      jobOrderStartDate: "2025-02-15",
      jobOrderEndDate: "2025-03-17",
    });
    expect(result!.action).toBe("Post notice of filing");
  });

  // ETA 9089 stage
  it("returns 'File ETA 9089' when in eta9089 stage", () => {
    const result = calculateNextAction({
      ...baseCaseData,
      ...recruitmentDone,
      caseStatus: "eta9089",
    });
    expect(result!.action).toBe("File ETA 9089");
  });

  // Python: date(2025, 2, 15) + timedelta(180) == date(2025, 8, 14), the last day a filing on this recruitment is taken.
  it("still says to file on the window's last day, and says what it takes once the window has closed", () => {
    const ready = { ...baseCaseData, ...recruitmentDone, caseStatus: "eta9089" as const };
    vi.setSystemTime(new Date("2025-08-14T16:00:00Z"));
    expect(calculateNextAction(ready)!.action).toBe("File ETA 9089");
    vi.setSystemTime(new Date("2025-08-15T16:00:00Z"));
    expect(calculateNextAction(ready)).toMatchObject({
      action: "Plan the next step",
      description: "The filing window closed Aug 14, 2025, 180 days after the first recruitment step. If the ETA 9089 was filed by then, add the filing day. If not, the case needs new recruitment.",
      urgency: "overdue",
    });
  });

  it("asks for a new wage determination, and never the next recruitment step, when recruitment began after the old one expired", () => {
    const outside = { ...baseCaseData, ...recruitmentDone, caseStatus: "eta9089" as const, pwdDeterminationDate: "2024-08-01", pwdExpirationDate: "2025-01-31" };
    const next = {
      action: "Plan the next step",
      description:
        "The wage determination expired Jan 31, 2025, before recruitment began on Feb 15, 2025, so the ETA 9089 can't be filed on that determination. The case needs a new wage determination, and new recruitment unless the ETA 9089 is filed by Aug 14, 2025.",
    };
    expect(calculateNextAction(outside)).toMatchObject(next);
    expect(calculateNextAction({ ...outside, caseStatus: "recruitment", sundayAdSecondDate: undefined })).toMatchObject(next);
  });

  it("never sends a case to file whose quiet period outlasts its window", () => {
    // The last ad ran 156 days after the first step: 30 more is past the 180th day.
    const late = { ...baseCaseData, ...recruitmentDone, caseStatus: "eta9089" as const, sundayAdSecondDate: "2025-07-20", sundayAdFirstDate: "2025-07-13" };
    vi.setSystemTime(new Date("2025-08-01T16:00:00Z"));
    expect(calculateNextAction(late)).toMatchObject({ action: "Plan the next step", description: "These dates leave no day to file the ETA 9089. The first would be Aug 19, 2025, and the last is Aug 14, 2025. The case needs new recruitment." });
  });

  // I-140 stage
  it("returns 'File I-140' when in i140 stage", () => {
    const result = calculateNextAction({
      ...baseCaseData,
      ...recruitmentDone,
      caseStatus: "i140",
      eta9089FilingDate: "2025-04-01",
      eta9089CertificationDate: "2025-05-01",
    });
    expect(result!.action).toBe("File I-140");
  });

  describe("past the I-140", () => {
    const approved = {
      ...baseCaseData,
      ...recruitmentDone,
      caseStatus: "i140" as const,
      eta9089FilingDate: "2025-04-01",
      eta9089CertificationDate: "2025-05-01",
      i140FilingDate: "2025-05-15",
      i140ApprovalDate: "2025-05-30",
    };

    it("asks for the path once the I-140 is approved: it isn't the end any more", () => {
      expect(calculateNextAction(approved)!.action).toBe("Choose the green card path");
    });

    it("walks the I-485: file it, wait for its decision, wait for the card", () => {
      expect(calculateNextAction({ ...approved, greenCardPath: "adjustment" })!.action).toBe("File I-485");
      expect(calculateNextAction({ ...approved, i485FilingDate: "2025-07-01" })!.action).toBe("Wait for I-485 decision");
      expect(
        calculateNextAction({ ...approved, i485FilingDate: "2025-07-01", i485ApprovalDate: "2026-01-02" })!.action,
      ).toBe("Wait for the card");
    });

    it("after a denied I-485, asks for the next step instead of waiting on a decision already made", () => {
      const denied = calculateNextAction({ ...approved, i485FilingDate: "2025-07-01", i485DenialDate: "2026-01-02" })!;
      expect(denied.action).toBe("Plan the next step");
      expect(denied.description).toMatch(/I-485 was denied/);
      // An approval recorded later wins, as it does on the stage.
      expect(
        calculateNextAction({ ...approved, i485FilingDate: "2025-07-01", i485DenialDate: "2026-01-02", i485ApprovalDate: "2026-03-01" })!
          .action,
      ).toBe("Wait for the card");
    });

    it("walks the consulate: the DS-260, documentarily complete, the interview, the card", () => {
      expect(calculateNextAction({ ...approved, greenCardPath: "consular" })!.action).toBe("Submit DS-260");
      expect(calculateNextAction({ ...approved, ds260SubmittedDate: "2025-07-01" })!.action).toBe("Wait for documentarily complete");
      expect(
        calculateNextAction({ ...approved, ds260SubmittedDate: "2025-07-01", nvcDocumentarilyCompleteDate: "2025-08-15" })!.action,
      ).toBe("Wait for the interview");
      // The interview letter comes only once NVC has found the case complete, so a skipped day doesn't hold the step back.
      expect(
        calculateNextAction({ ...approved, ds260SubmittedDate: "2025-07-01", consularInterviewLetterDate: "2025-09-01" })!.action,
      ).toBe("Wait for the interview");
      expect(
        calculateNextAction({ ...approved, ds260SubmittedDate: "2025-07-01", consularInterviewDate: "2025-10-01" })!.action,
      ).toBe("Wait for the card");
    });

    it("after an issued visa: the immigrant fee and the entry by the visa's own date, then the card", () => {
      const abroad = { ...approved, greenCardPath: "consular" as const, ds260SubmittedDate: "2025-07-01" };
      const issued = calculateNextAction({ ...abroad, consularInterviewDate: "2025-10-01", visaIssuedDate: "2025-10-06" })!;
      expect(issued.action).toBe("Pay the immigrant fee and enter the US");
      expect(issued.description).toMatch(/expiration date printed on the visa/);
      // The visa proves the interview was held, so a skipped interview day doesn't hold the step back.
      expect(calculateNextAction({ ...abroad, visaIssuedDate: "2025-10-06" })!.action).toBe("Pay the immigrant fee and enter the US");
      const entered = calculateNextAction({ ...abroad, visaIssuedDate: "2025-10-06", usEntryDate: "2025-11-02" })!;
      expect(entered.action).toBe("Wait for the card");
      expect(entered.description).toMatch(/90 days/);
    });

    it("asks for the NVC fees after the welcome letter, in State's order, before the DS-260", () => {
      const consular = { ...approved, greenCardPath: "consular" as const };
      expect(calculateNextAction({ ...consular, nvcWelcomeLetterDate: "2025-06-01" })!.action).toBe("Pay the NVC fees");
      expect(calculateNextAction({ ...consular, nvcWelcomeLetterDate: "2025-06-01", nvcFeesPaidDate: "2025-06-10" })!.action).toBe(
        "Submit DS-260",
      );
      // Without a welcome letter entered, the DS-260 comes first, as before.
      expect(calculateNextAction(consular)!.action).toBe("Submit DS-260");
    });

    it("is complete only when the card arrived", () => {
      expect(calculateNextAction({ ...approved, cardReceivedDate: "2026-02-01", caseStatus: "complete" })!.action).toBe(
        "Case complete",
      );
    });
  });

  it("returns 'Wait for I-140 decision' when filed but no decision", () => {
    const result = calculateNextAction({
      ...baseCaseData,
      ...recruitmentDone,
      caseStatus: "i140",
      eta9089FilingDate: "2025-04-01",
      eta9089CertificationDate: "2025-05-01",
      i140FilingDate: "2025-05-15",
    });
    expect(result!.action).toBe("Wait for I-140 decision");
  });

  it("follows DOL's own record past a denial", () => {
    const next = (liveStatus: string, more = {}) =>
      calculateNextAction({ ...baseCaseData, ...recruitmentDone, caseStatus: "eta9089", caseNumber: "G-100-25300-123456", eta9089FilingDate: "2025-04-01", eta9089DenialDate: "2025-05-01", liveStatus, ...more })?.action;
    expect(next("RECONSIDERATION APPEALS")).toBe("Wait for reconsideration");
    expect(next("NORD ISSUED")).toBe("Add the date on DOL's notice");
    expect(next("NORD ISSUED", { eta9089DenialDate: null })).toBe("Add the date on DOL's notice");
    expect(next("BALCA APPEALS", { eta9089DenialDate: null })).toBe("Wait for BALCA decision");
    expect(next("DENIED - BALCA DISMISSED")).toBe("Plan the next step");
    expect(next("CERTIFIED")).toBe("Add the certification date");
  });

  it("plans the next step for a denied I-140 whose time to appeal has passed", () => {
    const result = calculateNextAction({
      ...baseCaseData,
      ...recruitmentDone,
      caseStatus: "i140",
      eta9089FilingDate: "2025-04-01",
      eta9089CertificationDate: "2025-05-01",
      i140FilingDate: "2025-05-15",
      i140DenialDate: "2025-05-30",
    });
    expect(result?.action).toBe("Plan the next step");
    expect(result?.description).toMatch(/I-140 was denied/);
  });

  // Recruitment sub-stages
  it("returns 'Place Sunday ads' after notice of filing", () => {
    const result = calculateNextAction({
      ...baseCaseData,
      ...pwdDone,
      caseStatus: "recruitment",
      jobOrderStartDate: "2025-02-15",
      jobOrderEndDate: "2025-03-17",
      noticeOfFilingStartDate: "2025-02-20",
      noticeOfFilingEndDate: "2025-03-06",
    });
    expect(result!.action).toBe("Place Sunday ads");
  });

  it("returns 'Complete additional recruitment' for professional occupations", () => {
    const result = calculateNextAction({
      ...baseCaseData,
      ...recruitmentDone,
      caseStatus: "recruitment",
      isProfessionalOccupation: true,
      additionalRecruitmentMethods: [],
    });
    expect(result!.action).toBe("Complete additional recruitment");
  });
});

// calculateNextDeadline

describe("the Next up sentence's day count", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // 9 PM in New York is already the next day in UTC: the count follows the reader's own date.
  it("counts from the reader's date in the evening", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 9, 21, 0));
    const result = calculateNextAction({
      ...baseCaseData,
      ...recruitmentDone,
      caseStatus: "eta9089",
      eta9089FilingDate: "2026-10-01",
      rfiEntries: [{ receivedDate: "2026-10-15", responseDueDate: "2026-11-10" }],
    });
    expect(result!.description).toBe("RFI response due in 1 day");
  });
});

describe("calculateNextDeadline", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-06-01T00:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns null for closed cases", () => {
    expect(
      calculateNextDeadline({ ...baseCaseData, caseStatus: "closed" })
    ).toBeNull();
  });

  it("returns PWD expiration deadline before recruitment begins", () => {
    // No recruitment yet: the PWD expiry is the day it has to begin by
    const result = calculateNextDeadline({
      ...baseCaseData,
      ...pwdDone,
      caseStatus: "recruitment",
      pwdExpirationDate: "2025-08-01",
    });
    expect(result).not.toBeNull();
    expect(result!.label).toContain("PWD");
  });

  it("drops the PWD expiration once recruitment began inside its validity (20 CFR 656.40(c))", () => {
    // Job order Feb 15, inside a determination of Feb 1: the filing window
    // (Feb 15 + 180 = Aug 14) governs, though the PWD expires Aug 1.
    const result = calculateNextDeadline({
      ...baseCaseData,
      ...recruitmentDone,
      caseStatus: "recruitment",
      pwdExpirationDate: "2025-08-01",
    });
    expect(result).not.toBeNull();
    expect(result!.label).not.toContain("PWD");
    expect(result!.label).toMatch(/filing window closes/i);
  });

  it("says which day opened the window a filing deadline ends, and nothing for any other deadline", () => {
    const certified = { ...baseCaseData, caseStatus: "i140" as const, eta9089FilingDate: "2024-03-01", eta9089CertificationDate: "2025-05-20", eta9089ExpirationDate: "2025-11-15" };
    expect(calculateNextDeadline(certified)).toMatchObject({ date: "2025-11-15", window: { opens: "2025-05-20", to: "to file the I-140" } });
    const ready = calculateNextDeadline({ ...baseCaseData, ...recruitmentDone, caseStatus: "recruitment", pwdExpirationDate: "2025-08-01" });
    expect(ready!.window).toMatchObject({ to: "to file the ETA 9089" });
    expect(ready!.window!.opens! < ready!.date).toBe(true);
    expect(calculateNextDeadline({ ...baseCaseData, ...pwdDone, caseStatus: "recruitment", pwdExpirationDate: "2025-08-01" })!.window).toBeUndefined();
  });

  it("returns RFI response deadline when active", () => {
    const result = calculateNextDeadline({
      ...baseCaseData,
      caseStatus: "eta9089",
      eta9089FilingDate: "2025-01-01",
      rfiEntries: [
        {
          receivedDate: "2025-05-01",
          responseDueDate: "2025-07-01",
        },
      ],
    });
    expect(result).not.toBeNull();
    expect(result!.label).toContain("RFI");
  });

  it("shows a missed deadline as late instead of hiding it", () => {
    // The PWD expired with the ETA 9089 never filed: a real miss. The box used
    // to drop every past date, which hid exactly this.
    vi.setSystemTime(new Date("2026-06-01T00:00:00Z"));
    const result = calculateNextDeadline({
      ...baseCaseData,
      caseStatus: "recruitment",
      pwdExpirationDate: "2025-01-01",
    });
    expect(result).not.toBeNull();
    expect(result!.daysUntil).toBeLessThan(0);
  });

  it("does not report a filing window that has already opened", () => {
    // Recruitment done in March 2024, window opened May 9; today is June 15.
    vi.setSystemTime(new Date("2024-06-15T12:00:00Z"));
    const result = calculateNextDeadline({
      ...baseCaseData,
      caseStatus: "eta9089",
      sundayAdFirstDate: "2024-03-03",
      sundayAdSecondDate: "2024-03-10",
      jobOrderStartDate: "2024-03-01",
      jobOrderEndDate: "2024-04-09",
      noticeOfFilingStartDate: "2024-03-01",
      noticeOfFilingEndDate: "2024-03-15",
    });
    // The next deadline is the window CLOSING, never "window opens: 37 days late".
    expect(result).not.toBeNull();
    expect(result!.daysUntil).toBeGreaterThanOrEqual(0);
    expect(result!.label.toLowerCase()).toContain("closes");
  });
});
