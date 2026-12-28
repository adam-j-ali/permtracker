import { describe, it, expect } from "vitest";
import { format, addDays, parseISO } from "date-fns";
import {
  extractMilestones,
  extractRangeBars,
  extractStepSpans,
  calculateReadyToFileDate,
  extractRfiDeadlines,
  extractRfeDeadlines,
} from "../milestones";
import type { CaseWithDates, RfiEntry, RfeEntry } from "../types";

// Helper to format dates consistently - use parseISO to match implementation behavior
const formatDate = (date: Date) => format(date, "yyyy-MM-dd");

// Helper to parse ISO date strings consistently with the implementation
const toDate = (isoString: string) => parseISO(isoString);

describe("extractMilestones", () => {
  describe("static milestones", () => {
    it("should return static milestones from case data", () => {
      const caseData: CaseWithDates = {
        pwdFilingDate: "2024-01-15",
        pwdDeterminationDate: "2024-02-15",
        pwdExpirationDate: "2025-06-30",
        sundayAdFirstDate: "2024-03-03",
        sundayAdSecondDate: "2024-03-10",
      };

      const milestones = extractMilestones(caseData);

      // Check that static milestones are present
      expect(milestones.some((m) => m.field === "pwdFilingDate")).toBe(true);
      expect(milestones.some((m) => m.field === "pwdDeterminationDate")).toBe(true);
      expect(milestones.some((m) => m.field === "pwdExpirationDate")).toBe(true);
      expect(milestones.some((m) => m.field === "sundayAdFirstDate")).toBe(true);
      expect(milestones.some((m) => m.field === "sundayAdSecondDate")).toBe(true);

      // Verify milestone structure
      const pwdFiled = milestones.find((m) => m.field === "pwdFilingDate");
      expect(pwdFiled).toMatchObject({
        field: "pwdFilingDate",
        label: "PWD filed",
        date: "2024-01-15",
        stage: "pwd",
        isCalculated: false,
      });
    });

    it("marks the steps past the I-140 in their own stage colours, the card last", () => {
      const caseData: CaseWithDates = {
        i140ApprovalDate: "2024-09-01",
        i485FilingDate: "2025-01-02",
        i485BiometricsDate: "2025-02-01",
        eadApprovalDate: "2025-05-01",
        ds260SubmittedDate: undefined,
        consularInterviewDate: "2025-06-01",
        cardReceivedDate: "2025-08-01",
      };
      const byField = new Map(extractMilestones(caseData).map((m) => [m.field, m]));
      expect(byField.get("i485FilingDate")).toMatchObject({ label: "I-485 filed", stage: "i485" });
      expect(byField.get("i485BiometricsDate")).toMatchObject({ stage: "i485" });
      expect(byField.get("eadApprovalDate")).toMatchObject({ label: "Work permit approved", stage: "i485" });
      expect(byField.get("consularInterviewDate")).toMatchObject({ label: "Consular interview", stage: "consular" });
      expect(byField.get("cardReceivedDate")).toMatchObject({ label: "Card received", stage: "complete" });
      expect(byField.has("ds260SubmittedDate")).toBe(false);
    });

    it("marks a denied I-485 on the timeline", () => {
      const byField = new Map(
        extractMilestones({ i485FilingDate: "2025-01-02", i485DenialDate: "2025-09-01" }).map((m) => [m.field, m]),
      );
      expect(byField.get("i485DenialDate")).toMatchObject({ label: "I-485 denied", stage: "i485" });
    });

    it("should exclude milestones with no date", () => {
      const caseData: CaseWithDates = {
        pwdFilingDate: "2024-01-15",
        // pwdDeterminationDate is undefined
        pwdExpirationDate: undefined,
      };

      const milestones = extractMilestones(caseData);

      expect(milestones.some((m) => m.field === "pwdFilingDate")).toBe(true);
      expect(milestones.some((m) => m.field === "pwdDeterminationDate")).toBe(false);
      expect(milestones.some((m) => m.field === "pwdExpirationDate")).toBe(false);
    });

    it("should sort milestones by date ascending", () => {
      const caseData: CaseWithDates = {
        pwdFilingDate: "2024-03-01",
        pwdDeterminationDate: "2024-01-01",
        pwdExpirationDate: "2024-02-01",
      };

      const milestones = extractMilestones(caseData);

      // Should be sorted by date
      expect(milestones[0].date).toBe("2024-01-01");
      expect(milestones[1].date).toBe("2024-02-01");
      expect(milestones[2].date).toBe("2024-03-01");
    });
  });

  describe("calculated milestones", () => {
    it("should calculate Ready to File date correctly", () => {
      const caseData: CaseWithDates = {
        sundayAdFirstDate: "2024-03-03",
        sundayAdSecondDate: "2024-03-10",
        jobOrderStartDate: "2024-03-01",
        jobOrderEndDate: "2024-03-31", // Latest
        noticeOfFilingStartDate: "2024-03-01",
        noticeOfFilingEndDate: "2024-03-15",
      };

      const milestones = extractMilestones(caseData);

      const readyToFile = milestones.find((m) => m.field === "readyToFile");
      expect(readyToFile).toBeDefined();
      expect(readyToFile?.isCalculated).toBe(true);
      expect(readyToFile?.label).toBe("Ready to file");

      // 30 days after job order end (2024-03-31)
      const expectedDate = formatDate(addDays(toDate("2024-03-31"), 30));
      expect(readyToFile?.date).toBe(expectedDate);
    });

    it("should calculate Filing Deadline (recruitment expires) date correctly", () => {
      const caseData: CaseWithDates = {
        sundayAdFirstDate: "2024-03-03", // Earliest
        sundayAdSecondDate: "2024-03-10",
        jobOrderStartDate: "2024-03-15",
        jobOrderEndDate: "2024-04-15",
        noticeOfFilingStartDate: "2024-03-05",
        noticeOfFilingEndDate: "2024-03-19",
      };

      const milestones = extractMilestones(caseData);

      const recruitmentExpires = milestones.find((m) => m.field === "recruitmentExpires");
      expect(recruitmentExpires).toBeDefined();
      expect(recruitmentExpires?.isCalculated).toBe(true);
      expect(recruitmentExpires?.label).toBe("Filing deadline"); // Renamed from "Recruitment Expires"

      // 180 days from first sunday ad (2024-03-03)
      const expectedDate = formatDate(addDays(toDate("2024-03-03"), 180));
      expect(recruitmentExpires?.date).toBe(expectedDate);
    });

    // Recruitment from Mar 1 to 31, 2024: the window opens Apr 30, and its own last day is Aug 28.
    it("ends the filing window on the wage determination's expiry while that limits the case, and draws none when it never opens", () => {
      const steps: CaseWithDates = {
        jobOrderStartDate: "2024-03-01",
        jobOrderEndDate: "2024-03-31",
        sundayAdFirstDate: "2024-03-10",
        sundayAdSecondDate: "2024-03-17",
        noticeOfFilingStartDate: "2024-03-01",
        noticeOfFilingEndDate: "2024-03-15",
      };
      const drawn = (c: CaseWithDates) => [
        extractRangeBars(c).filter((b) => b.field === "filingWindow").map((b) => [b.startDate, b.endDate]),
        extractMilestones(c).filter((m) => m.isCalculated).map((m) => [m.label, m.date]),
      ];
      const beganBefore = { ...steps, pwdDeterminationDate: "2024-04-02", pwdExpirationDate: "2024-07-01" };
      expect(drawn(beganBefore)).toEqual([[["2024-04-30", "2024-07-01"]], [["Ready to file", "2024-04-30"], ["Filing deadline", "2024-07-01"]]]);
      const beganAfter = { ...steps, pwdDeterminationDate: "2023-08-01", pwdExpirationDate: "2024-01-31" };
      expect(drawn(beganAfter)).toEqual([[], [["Filing deadline", "2024-01-31"]]]);
    });

    it("should skip calculated milestones when ETA 9089 filed", () => {
      const caseData: CaseWithDates = {
        sundayAdFirstDate: "2024-03-03",
        sundayAdSecondDate: "2024-03-10",
        jobOrderStartDate: "2024-03-01",
        jobOrderEndDate: "2024-03-31",
        eta9089FilingDate: "2024-05-01", // ETA filed!
      };

      const milestones = extractMilestones(caseData);

      // Should NOT have calculated milestones
      expect(milestones.some((m) => m.field === "readyToFile")).toBe(false);
      expect(milestones.some((m) => m.field === "recruitmentExpires")).toBe(false);

      // Should have the static ETA filing milestone
      expect(milestones.some((m) => m.field === "eta9089FilingDate")).toBe(true);
    });
  });

  describe("RFI/RFE deadlines", () => {
    it("should extract active RFI deadlines", () => {
      const caseData: CaseWithDates = {
        rfiEntries: [
          {
            id: "rfi-1",
            receivedDate: "2024-03-01",
            responseDueDate: "2024-03-31",
            createdAt: Date.now(),
          },
        ],
      };

      const milestones = extractMilestones(caseData);

      const rfiDeadline = milestones.find((m) => m.field === "rfiDeadline_rfi-1");
      expect(rfiDeadline).toBeDefined();
      expect(rfiDeadline?.date).toBe("2024-03-31");
      expect(rfiDeadline?.stage).toBe("rfi");
    });

    it("should extract active RFE deadlines", () => {
      const caseData: CaseWithDates = {
        rfeEntries: [
          {
            id: "rfe-1",
            receivedDate: "2024-04-01",
            responseDueDate: "2024-05-15",
            createdAt: Date.now(),
          },
        ],
      };

      const milestones = extractMilestones(caseData);

      const rfeDeadline = milestones.find((m) => m.field === "rfeDeadline_rfe-1");
      expect(rfeDeadline).toBeDefined();
      expect(rfeDeadline?.date).toBe("2024-05-15");
      expect(rfeDeadline?.stage).toBe("rfe");
    });

    it("should not include resolved RFI entries (has responseSubmittedDate)", () => {
      const caseData: CaseWithDates = {
        rfiEntries: [
          {
            id: "rfi-1",
            receivedDate: "2024-03-01",
            responseDueDate: "2024-03-31",
            responseSubmittedDate: "2024-03-15", // Resolved!
            createdAt: Date.now(),
          },
        ],
      };

      const milestones = extractMilestones(caseData);

      expect(milestones.some((m) => m.field === "rfiDeadline_rfi-1")).toBe(false);
    });

    it("should number multiple RFIs/RFEs", () => {
      const caseData: CaseWithDates = {
        rfiEntries: [
          {
            id: "rfi-1",
            receivedDate: "2024-03-01",
            responseDueDate: "2024-03-31",
            createdAt: Date.now(),
          },
          {
            id: "rfi-2",
            receivedDate: "2024-04-01",
            responseDueDate: "2024-05-01",
            createdAt: Date.now(),
          },
        ],
      };

      const milestones = extractMilestones(caseData);

      const rfi1 = milestones.find((m) => m.field === "rfiDeadline_rfi-1");
      const rfi2 = milestones.find((m) => m.field === "rfiDeadline_rfi-2");

      expect(rfi1?.label).toContain("#1");
      expect(rfi2?.label).toContain("#2");
      expect(rfi1?.order).toBe(1);
      expect(rfi2?.order).toBe(2);
    });
  });
});

describe("extractRangeBars", () => {
  it("should return job order period", () => {
    const caseData: CaseWithDates = {
      jobOrderStartDate: "2024-03-01",
      jobOrderEndDate: "2024-03-31",
    };

    const rangeBars = extractRangeBars(caseData);

    expect(rangeBars).toHaveLength(1);
    expect(rangeBars[0]).toMatchObject({
      field: "jobOrder",
      label: "Job order",
      startDate: "2024-03-01",
      endDate: "2024-03-31",
      stage: "recruitment",
    });
  });

  it("should return empty array when no job order dates", () => {
    const caseData: CaseWithDates = {
      pwdFilingDate: "2024-01-15",
    };

    const rangeBars = extractRangeBars(caseData);

    expect(rangeBars).toHaveLength(0);
  });

  it("should return empty array when only start date present", () => {
    const caseData: CaseWithDates = {
      jobOrderStartDate: "2024-03-01",
      // Missing jobOrderEndDate
    };

    const rangeBars = extractRangeBars(caseData);

    expect(rangeBars).toHaveLength(0);
  });

  it("should return empty array when only end date present", () => {
    const caseData: CaseWithDates = {
      // Missing jobOrderStartDate
      jobOrderEndDate: "2024-03-31",
    };

    const rangeBars = extractRangeBars(caseData);

    expect(rangeBars).toHaveLength(0);
  });
});

describe("calculateReadyToFileDate", () => {
  it("should return null with no recruitment data", () => {
    const caseData: CaseWithDates = {};

    const result = calculateReadyToFileDate(caseData);

    expect(result).toBeNull();
  });

  it("should return null when only sundayAdFirstDate present", () => {
    const caseData: CaseWithDates = {
      sundayAdFirstDate: "2024-03-03",
    };

    const result = calculateReadyToFileDate(caseData);

    expect(result).toBeNull();
  });

  it("should calculate from sundayAdSecondDate when latest", () => {
    const caseData: CaseWithDates = {
      sundayAdSecondDate: "2024-04-07",
      jobOrderEndDate: "2024-03-31",
    };

    const result = calculateReadyToFileDate(caseData);

    // 30 days after 2024-04-07
    const expected = formatDate(addDays(toDate("2024-04-07"), 30));
    expect(result).toBe(expected);
  });

  it("should calculate from jobOrderEndDate when latest", () => {
    const caseData: CaseWithDates = {
      sundayAdSecondDate: "2024-03-10",
      jobOrderEndDate: "2024-03-31",
    };

    const result = calculateReadyToFileDate(caseData);

    // 30 days after 2024-03-31
    const expected = formatDate(addDays(toDate("2024-03-31"), 30));
    expect(result).toBe(expected);
  });

  it("should handle only sundayAdSecondDate present", () => {
    const caseData: CaseWithDates = {
      sundayAdSecondDate: "2024-03-10",
    };

    const result = calculateReadyToFileDate(caseData);

    const expected = formatDate(addDays(toDate("2024-03-10"), 30));
    expect(result).toBe(expected);
  });

  it("should handle only jobOrderEndDate present", () => {
    const caseData: CaseWithDates = {
      jobOrderEndDate: "2024-03-31",
    };

    const result = calculateReadyToFileDate(caseData);

    const expected = formatDate(addDays(toDate("2024-03-31"), 30));
    expect(result).toBe(expected);
  });
});

describe("extractRfiDeadlines", () => {
  it("should extract active RFI with due date", () => {
    const entries: RfiEntry[] = [
      {
        id: "rfi-1",
        receivedDate: "2024-03-01",
        responseDueDate: "2024-03-31",
        createdAt: Date.now(),
      },
    ];

    const milestones = extractRfiDeadlines(entries);

    expect(milestones).toHaveLength(1);
    expect(milestones[0].field).toBe("rfiDeadline_rfi-1");
    expect(milestones[0].date).toBe("2024-03-31");
  });

  it("should filter out resolved RFIs", () => {
    const entries: RfiEntry[] = [
      {
        id: "rfi-1",
        receivedDate: "2024-03-01",
        responseDueDate: "2024-03-31",
        responseSubmittedDate: "2024-03-15",
        createdAt: Date.now(),
      },
    ];

    const milestones = extractRfiDeadlines(entries);

    expect(milestones).toHaveLength(0);
  });

  it("should use title as label when provided", () => {
    const entries: RfiEntry[] = [
      {
        id: "rfi-1",
        title: "Employment Verification",
        receivedDate: "2024-03-01",
        responseDueDate: "2024-03-31",
        createdAt: Date.now(),
      },
    ];

    const milestones = extractRfiDeadlines(entries);

    expect(milestones[0].label).toBe("Employment Verification");
  });

  it("should sort by received date and number multiple entries", () => {
    const entries: RfiEntry[] = [
      {
        id: "rfi-2",
        receivedDate: "2024-04-01",
        responseDueDate: "2024-05-01",
        createdAt: Date.now(),
      },
      {
        id: "rfi-1",
        receivedDate: "2024-03-01",
        responseDueDate: "2024-03-31",
        createdAt: Date.now(),
      },
    ];

    const milestones = extractRfiDeadlines(entries);

    expect(milestones).toHaveLength(2);
    // First by received date should be #1
    expect(milestones[0].order).toBe(1);
    expect(milestones[0].label).toContain("#1");
    expect(milestones[1].order).toBe(2);
    expect(milestones[1].label).toContain("#2");
  });
});

describe("extractRfeDeadlines", () => {
  it("should extract active RFE with due date", () => {
    const entries: RfeEntry[] = [
      {
        id: "rfe-1",
        receivedDate: "2024-04-01",
        responseDueDate: "2024-05-15",
        createdAt: Date.now(),
      },
    ];

    const milestones = extractRfeDeadlines(entries);

    expect(milestones).toHaveLength(1);
    expect(milestones[0].field).toBe("rfeDeadline_rfe-1");
    expect(milestones[0].date).toBe("2024-05-15");
    expect(milestones[0].stage).toBe("rfe");
  });

  it("should filter out resolved RFEs", () => {
    const entries: RfeEntry[] = [
      {
        id: "rfe-1",
        receivedDate: "2024-04-01",
        responseDueDate: "2024-05-15",
        responseSubmittedDate: "2024-05-01",
        createdAt: Date.now(),
      },
    ];

    const milestones = extractRfeDeadlines(entries);

    expect(milestones).toHaveLength(0);
  });

  it("should use title as label when provided", () => {
    const entries: RfeEntry[] = [
      {
        id: "rfe-1",
        title: "Wage Level Evidence",
        receivedDate: "2024-04-01",
        responseDueDate: "2024-05-15",
        createdAt: Date.now(),
      },
    ];

    const milestones = extractRfeDeadlines(entries);

    expect(milestones[0].label).toBe("Wage Level Evidence");
  });

  it("should handle multiple RFEs with numbering", () => {
    const entries: RfeEntry[] = [
      {
        id: "rfe-1",
        receivedDate: "2024-04-01",
        responseDueDate: "2024-05-15",
        createdAt: Date.now(),
      },
      {
        id: "rfe-2",
        receivedDate: "2024-06-01",
        responseDueDate: "2024-07-15",
        createdAt: Date.now(),
      },
    ];

    const milestones = extractRfeDeadlines(entries);

    expect(milestones).toHaveLength(2);
    expect(milestones[0].order).toBe(1);
    expect(milestones[1].order).toBe(2);
  });
});

describe("extractStepSpans", () => {
  const span = (c: Parameters<typeof extractStepSpans>[0], today = "2026-12-22") => extractStepSpans(c, today).map((s) => [s.stage, s.startDate, s.endDate, s.days]);

  it("runs a decided step from filing to decision and a pending one to today", () => {
    expect(span({ pwdFilingDate: "2025-01-10", pwdDeterminationDate: "2025-07-09", eta9089FilingDate: "2026-12-01" })).toEqual([
      ["pwd", "2025-01-10", "2025-07-09", "180 days"],
      ["eta9089", "2026-12-01", "2026-12-22", "Day 21"],
    ]);
  });

  it("runs a form on a road of its own, or a work visa's, from its filing to its decision or to today, and none under way once closed", () => {
    const own = (field: string, date: string) => ({ field, label: field, date });
    const o1 = { caseBasis: "o1" as const, ownDates: [own("o1FilingDate", "2026-10-05"), own("o1RfeIssuedDate", "2026-12-01")] };
    expect(span(o1)).toEqual([["other", "2026-10-05", "2026-12-22", "Day 78"]]);
    expect(span({ ...o1, caseStatus: "closed" })).toEqual([]);
    expect(extractStepSpans({ ...o1, ownDates: [...o1.ownDates, own("o1DenialDate", "2026-12-10")] }, "2026-12-22")).toMatchObject([{ endDate: "2026-12-10", outcome: "denied" }]);
    expect(span({ caseType: "h1b", ownDates: [own("lcaFilingDate", "2026-03-02"), own("lcaCertificationDate", "2026-03-09"), own("h1bFilingDate", "2026-04-01")] })).toEqual([
      ["workVisa", "2026-03-02", "2026-03-09", "7 days"],
      ["workVisa", "2026-04-01", "2026-12-22", "Day 265"],
    ]);
  });

  it("ends at a denial too, and counts a receipt day when no filing day was entered", () => {
    expect(span({ i140ReceiptDate: "2026-03-01", i140DenialDate: "2026-03-02" })).toEqual([["i140", "2026-03-01", "2026-03-02", "1 day"]]);
  });

  it("runs recruitment from its first step to the day the last one ends, and to today while one is still up or missing", () => {
    const days = { pwdDeterminationDate: "2026-07-14", sundayAdFirstDate: "2026-08-30", sundayAdSecondDate: "2026-09-13", noticeOfFilingStartDate: "2026-09-01", noticeOfFilingEndDate: "2026-09-15" };
    const jobOrder = { jobOrderStartDate: "2026-08-31", jobOrderEndDate: "2026-09-30" };
    expect(span(days)).toEqual([["recruitment", "2026-08-30", "2026-12-22", "Day 114"]]);
    expect(span({ ...days, ...jobOrder })).toEqual([["recruitment", "2026-08-30", "2026-09-30", "31 days"]]);
    expect(span({ ...days, ...jobOrder }, "2026-09-20")).toEqual([["recruitment", "2026-08-30", "2026-09-20", "Day 21"]]);
    expect(span({ ...days, eta9089FilingDate: "2026-12-01" }).map((s) => s[0])).toEqual(["eta9089"]);
  });

  it("never runs a step to today on a closed case, or once a later step shows it ended", () => {
    expect(span({ eta9089FilingDate: "2025-01-10", caseStatus: "closed" })).toEqual([]);
    expect(span({ eta9089FilingDate: "2025-01-10", i140FilingDate: "2026-06-01", i140ApprovalDate: "2026-07-01" })).toEqual([
      ["i140", "2026-06-01", "2026-07-01", "30 days"],
    ]);
  });
});

describe("a case off the PERM and family roads", () => {
  it("draws its own dates and the day an open request is due, never the PERM days it may still hold, an H-1B's in the work visa colour", () => {
    const marks = extractMilestones({
      eta9089FilingDate: "2024-05-04",
      ownDates: [{ label: "I-589 filed", date: "2026-03-04" }],
      rfeEntries: [{ id: "a", receivedDate: "2026-05-01", responseDueDate: "2026-07-24", createdAt: 0 }],
    });
    expect(marks.map((m) => [m.label, m.date, m.stage])).toEqual([
      ["I-589 filed", "2026-03-04", "other"],
      ["RFE due", "2026-07-24", "rfe"],
    ]);
    const h1b = extractMilestones({ caseType: "h1b", ownDates: [{ label: "LCA filed", date: "2026-03-04" }] });
    expect(h1b.map((m) => [m.stage, m.color])).toEqual([["workVisa", "var(--stage-work-visa)"]]);
  });
});
