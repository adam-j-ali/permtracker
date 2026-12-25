import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { format } from "date-fns";
import { caseToCalendarEvents, calculateUrgency, splitEventTitle } from "./event-mapper";
import type { CalendarCaseData } from "./types";

describe("the green card appointments on the calendar", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T12:00:00"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const gc = (extra: Partial<CalendarCaseData>): CalendarCaseData => ({
    _id: "gc-case" as CalendarCaseData["_id"],
    employerName: "Acme Corp",
    caseStatus: "i485",
    progressStatus: "filed",
    ...extra,
  });

  it("puts the I-485 biometrics and interview on the calendar, counting down while ahead", () => {
    const events = caseToCalendarEvents(gc({ greenCardPath: "adjustment", i485BiometricsDate: "2026-12-03", i485InterviewDate: "2027-02-10" }));
    const bio = events.find((e) => e.deadlineType === "i485Biometrics");
    const interview = events.find((e) => e.deadlineType === "i485Interview");
    expect(bio).toMatchObject({ title: "Biometrics: Acme Corp", stage: "i485", urgency: "urgent" });
    expect(interview).toMatchObject({ title: "I-485 interview: Acme Corp", stage: "i485", urgency: "normal" });
  });

  it("marks a past appointment done, never overdue", () => {
    const events = caseToCalendarEvents(gc({ greenCardPath: "adjustment", i485BiometricsDate: "2026-10-01" }));
    expect(events.find((e) => e.deadlineType === "i485Biometrics")?.urgency).toBe("done");
  });

  it("puts a family case's I-130 interview on the calendar", () => {
    const events = caseToCalendarEvents(gc({ caseBasis: "family", caseStatus: "i130", i130InterviewDate: "2027-02-10" }));
    expect(events.find((e) => e.deadlineType === "i130Interview")).toMatchObject({ title: "I-130 interview: Acme Corp", stage: "i130", urgency: "normal" });
  });

  it("puts the consular interview on the calendar too", () => {
    const events = caseToCalendarEvents(gc({ greenCardPath: "consular", consularInterviewDate: "2027-01-15" }));
    expect(events.find((e) => e.deadlineType === "consularInterview")).toMatchObject({
      title: "Consular interview: Acme Corp",
      stage: "consular",
    });
  });
});

// ============================================================================
// Test Helpers
// ============================================================================

/**
 * Create a minimal case for testing.
 */
function createTestCase(
  overrides: Partial<CalendarCaseData> = {}
): CalendarCaseData {
  return {
    _id: "test-case-id" as CalendarCaseData["_id"],
    employerName: "Acme Corp",
    beneficiaryIdentifier: "Smith, John",
    caseStatus: "pwd",
    progressStatus: "working",
    ...overrides,
  };
}

// ============================================================================
// Urgency Calculation Tests
// ============================================================================

describe("a case with no employer", () => {
  const filed = (over: Partial<CalendarCaseData>) =>
    caseToCalendarEvents(createTestCase({ employerName: "", caseBasis: "family", caseStatus: "i140", i130FilingDate: "2026-06-01", ...over } as Partial<CalendarCaseData>))[0]!;

  it("ends its titles with the person, kept apart for the privacy mask", () => {
    const event = filed({});
    expect(event.title).toMatch(/: Smith, John$/);
    expect(splitEventTitle(event).employer).toBe("Smith, John");
  });

  it("keeps the owner's own name for the case first, and never prints the import's placeholder", () => {
    expect(filed({ roadName: "Mom's green card" }).title).toMatch(/: Mom's green card$/);
    expect(filed({ roadName: "Mom's green card" }).beneficiaryIdentifier).toBeUndefined();
    expect(filed({ beneficiaryIdentifier: "[NEEDS ENTRY]" }).title).not.toMatch(/NEEDS|:/);
  });

  it("leaves an employer's case as it was", () => {
    const event = caseToCalendarEvents(createTestCase({ pwdFilingDate: "2026-06-01" }))[0]!;
    expect(event.title).toMatch(/: Acme Corp$/);
    expect(event.beneficiaryIdentifier).toBeUndefined();
  });
});

describe("calculateUrgency", () => {
  it("returns 'overdue' for negative days", () => {
    expect(calculateUrgency(-1)).toBe("overdue");
    expect(calculateUrgency(-30)).toBe("overdue");
  });

  it("returns 'urgent' for 0 days (today)", () => {
    expect(calculateUrgency(0)).toBe("urgent");
  });

  it("returns 'urgent' for 1-7 days", () => {
    expect(calculateUrgency(1)).toBe("urgent");
    expect(calculateUrgency(7)).toBe("urgent");
  });

  it("returns 'soon' for 8-30 days", () => {
    expect(calculateUrgency(8)).toBe("soon");
    expect(calculateUrgency(15)).toBe("soon");
    expect(calculateUrgency(30)).toBe("soon");
  });

  it("returns 'normal' for 31+ days", () => {
    expect(calculateUrgency(31)).toBe("normal");
    expect(calculateUrgency(100)).toBe("normal");
    expect(calculateUrgency(365)).toBe("normal");
  });
});

// ============================================================================
// Case to Calendar Events Tests
// ============================================================================

describe("caseToCalendarEvents", () => {
  beforeEach(() => {
    // Mock the current date for consistent testing
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2024-06-15"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("basic event creation", () => {
    it("returns empty array for case with no dates", () => {
      const caseData = createTestCase({});
      const events = caseToCalendarEvents(caseData);
      expect(events).toEqual([]);
    });

    it("creates event for PWD expiration date", () => {
      const caseData = createTestCase({
        pwdExpirationDate: "2024-07-15",
      });

      const events = caseToCalendarEvents(caseData);
      const pwd = events.find((e) => e.deadlineType === "pwdExpires")!;

      expect(pwd.title).toBe("PWD expires: Acme Corp");
      expect(pwd.start.toISOString().split("T")[0]).toBe("2024-07-15");
      expect(pwd.end.toISOString().split("T")[0]).toBe("2024-07-15");
      expect(pwd.allDay).toBe(true);
      expect(pwd.caseId).toBe("test-case-id");
      expect(pwd.stage).toBe("pwd");
      // Before recruitment begins the PWD expiry is the one date that matters:
      // recruitment has to begin by it (20 CFR 656.40(c)), and the step
      // deadlines come from the first step once there is one, as on the dashboard.
      expect(events.map((e) => e.deadlineType)).not.toEqual(
        expect.arrayContaining(["jobOrderStartDeadline"]),
      );
    });

    it("creates event for PWD filing date", () => {
      const caseData = createTestCase({
        pwdFilingDate: "2024-06-01",
      });

      const events = caseToCalendarEvents(caseData);

      expect(events).toHaveLength(1);
      expect(events[0].title).toBe("PWD filed: Acme Corp");
      expect(events[0].start.toISOString().split("T")[0]).toBe("2024-06-01");
      expect(events[0].end.toISOString().split("T")[0]).toBe("2024-06-01");
      expect(events[0].allDay).toBe(true);
      expect(events[0].deadlineType).toBe("pwdFiled");
      expect(events[0].stage).toBe("pwd");
    });
  });

  describe("all deadline types", () => {
    it("creates events for all standard milestones", () => {
      const caseData = createTestCase({
        pwdFilingDate: "2024-01-15",
        pwdDeterminationDate: "2024-02-15",
        pwdExpirationDate: "2024-08-15",
        sundayAdFirstDate: "2024-03-03",
        sundayAdSecondDate: "2024-03-10",
        jobOrderStartDate: "2024-03-15",
        jobOrderEndDate: "2024-04-14",
        eta9089FilingDate: "2024-05-15",
        eta9089CertificationDate: "2024-06-15",
        eta9089ExpirationDate: "2024-12-15",
        i140FilingDate: "2024-07-15",
        i140ApprovalDate: "2024-09-15",
      });

      const events = caseToCalendarEvents(caseData);

      // Ten dates that happened. The PWD expiration (the ETA 9089 is filed) and
      // the I-140 deadline (the I-140 is filed) no longer apply, so they are not
      // on the calendar: they used to sit there turning red as "overdue".
      expect(events.length).toBe(10);

      const types = events.map((e) => e.deadlineType);
      expect(types).not.toContain("pwdExpires");
      expect(types).not.toContain("eta9089Expires");
      expect(types).toContain("pwdFiled");
      expect(types).toContain("pwdDetermined");
      expect(types).toContain("sundayAdFirst");
      expect(types).toContain("sundayAdSecond");
      expect(types).toContain("jobOrderStart");
      expect(types).toContain("jobOrderEnd");
      expect(types).toContain("eta9089Filed");
      expect(types).toContain("eta9089Certified");
      expect(types).toContain("i140Filed");
      expect(types).toContain("i140Approved");
    });
  });

  describe("missing dates handling", () => {
    it("skips events for undefined dates", () => {
      const caseData = createTestCase({
        pwdFilingDate: "2024-06-01",
        pwdExpirationDate: undefined, // Explicitly undefined
        eta9089FilingDate: "2024-06-15",
      });

      const events = caseToCalendarEvents(caseData);

      // Should only have 2 events (PWD filed and ETA filed)
      expect(events.length).toBe(2);
      const types = events.map((e) => e.deadlineType);
      expect(types).not.toContain("pwdExpires");
    });

    it("skips events for null dates", () => {
      const caseData = createTestCase({
        pwdFilingDate: "2024-06-01",
        pwdExpirationDate: null, // Explicitly null
      });

      const events = caseToCalendarEvents(caseData);

      expect(events.length).toBe(1);
      expect(events[0].deadlineType).toBe("pwdFiled");
    });

    it("skips events for empty string dates", () => {
      const caseData = createTestCase({
        pwdFilingDate: "2024-06-01",
        pwdExpirationDate: "", // Empty string
      });

      const events = caseToCalendarEvents(caseData);

      expect(events.length).toBe(1);
    });
  });

  describe("urgency calculation", () => {
    it("marks events as 'overdue' for past dates", () => {
      const caseData = createTestCase({
        pwdExpirationDate: "2024-06-01", // Past (today is 2024-06-15)
      });

      const events = caseToCalendarEvents(caseData);

      expect(events.find((e) => e.deadlineType === "pwdExpires")?.urgency).toBe("overdue");
    });

    it("marks events as 'urgent' for dates within 7 days", () => {
      const caseData = createTestCase({
        pwdExpirationDate: "2024-06-20", // 5 days from now
      });

      const events = caseToCalendarEvents(caseData);

      expect(events.find((e) => e.deadlineType === "pwdExpires")?.urgency).toBe("urgent");
    });

    it("marks events as 'soon' for dates 8-30 days away", () => {
      const caseData = createTestCase({
        pwdExpirationDate: "2024-07-01", // 16 days from now
      });

      const events = caseToCalendarEvents(caseData);

      expect(events.find((e) => e.deadlineType === "pwdExpires")?.urgency).toBe("soon");
    });

    it("marks events as 'normal' for dates 31+ days away", () => {
      const caseData = createTestCase({
        pwdExpirationDate: "2024-08-01", // 47 days from now
      });

      const events = caseToCalendarEvents(caseData);

      expect(events.find((e) => e.deadlineType === "pwdExpires")?.urgency).toBe("normal");
    });

    it("marks a recorded date that has passed as 'done', never 'overdue'", () => {
      // A Sunday ad that ran two weeks ago is a fact, not a missed deadline.
      const caseData = createTestCase({ sundayAdFirstDate: "2024-06-02" });

      const ad = caseToCalendarEvents(caseData).find((e) => e.deadlineType === "sundayAdFirst");

      expect(ad?.urgency).toBe("done");
    });

    it("still marks a missed expiration 'overdue' next to a done record", () => {
      const caseData = createTestCase({ sundayAdFirstDate: "2024-06-02", pwdExpirationDate: "2024-06-01" });

      const events = caseToCalendarEvents(caseData);

      expect(events.find((e) => e.deadlineType === "pwdExpires")?.urgency).toBe("overdue");
      expect(events.find((e) => e.deadlineType === "sundayAdFirst")?.urgency).toBe("done");
    });
  });

  describe("filing window events", () => {
    it("creates separate open and close events for filing window", () => {
      // Case with recruitment complete but ETA not yet filed
      // Ready to File = 30 days after recruitment ends
      // Filing Deadline = 180 days after first recruitment step
      const caseData = createTestCase({
        caseStatus: "eta9089",
        sundayAdFirstDate: "2024-05-05",
        sundayAdSecondDate: "2024-05-12",
        jobOrderStartDate: "2024-05-01",
        jobOrderEndDate: "2024-06-10",
        noticeOfFilingStartDate: "2024-05-01",
        noticeOfFilingEndDate: "2024-05-15",
        // No eta9089FilingDate - so filing window should be calculated
      });

      const events = caseToCalendarEvents(caseData);

      // Should have events for the filing window
      const windowEvents = events.filter((e) => e.isFilingWindow);
      expect(windowEvents.length).toBe(2);

      const openEvent = windowEvents.find(
        (e) => e.deadlineType === "filingWindowOpens"
      );
      const closeEvent = windowEvents.find(
        (e) => e.deadlineType === "filingWindowCloses"
      );

      expect(openEvent).toBeDefined();
      expect(closeEvent).toBeDefined();

      // Ready to file = jobOrderEnd (2024-06-10) + 30 days = 2024-07-10
      expect(openEvent!.start.toISOString().split("T")[0]).toBe("2024-07-10");
      expect(openEvent!.title).toContain("Ready to file");

      // Filing deadline = first recruitment (2024-05-01) + 180 days = 2024-10-28
      expect(closeEvent!.start.toISOString().split("T")[0]).toBe("2024-10-28");
      expect(closeEvent!.title).toContain("ETA window closes");
    });

    it("drops the opening once the window has opened: it is open, not overdue", () => {
      // perm_flow.md: "ready to file ... only goes away when filed or passes".
      // Opened 2024-05-09; today is 2024-06-15.
      const caseData = createTestCase({
        caseStatus: "eta9089",
        sundayAdFirstDate: "2024-03-03",
        sundayAdSecondDate: "2024-03-10",
        jobOrderStartDate: "2024-03-01",
        jobOrderEndDate: "2024-04-09",
        noticeOfFilingStartDate: "2024-03-01",
        noticeOfFilingEndDate: "2024-03-15",
      });

      const windowEvents = caseToCalendarEvents(caseData).filter((e) => e.isFilingWindow);

      expect(windowEvents.map((e) => e.deadlineType)).toEqual(["filingWindowCloses"]);
      expect(windowEvents[0].urgency).not.toBe("overdue");
    });

    it("does not create filing window events when ETA already filed", () => {
      const caseData = createTestCase({
        caseStatus: "eta9089",
        sundayAdFirstDate: "2024-03-03",
        sundayAdSecondDate: "2024-03-10",
        jobOrderEndDate: "2024-04-09",
        eta9089FilingDate: "2024-05-15", // Already filed
      });

      const events = caseToCalendarEvents(caseData);

      const windowEvents = events.filter((e) => e.isFilingWindow);
      expect(windowEvents.length).toBe(0);
    });

    it("does not create filing window events when no recruitment dates", () => {
      const caseData = createTestCase({
        caseStatus: "pwd",
        pwdFilingDate: "2024-06-01",
        // No recruitment dates
      });

      const events = caseToCalendarEvents(caseData);

      const windowEvents = events.filter((e) => e.isFilingWindow);
      expect(windowEvents.length).toBe(0);
    });
  });

  describe("title formatting", () => {
    it("formats title with employer name", () => {
      const caseData = createTestCase({
        employerName: "Acme Corp",
        pwdFilingDate: "2024-06-01",
      });

      const events = caseToCalendarEvents(caseData);

      expect(events[0].title).toBe("PWD filed: Acme Corp");
    });

    it("trims whitespace from employer name", () => {
      const caseData = createTestCase({
        employerName: "  Acme Corp  ",
        pwdFilingDate: "2024-06-01",
      });

      const events = caseToCalendarEvents(caseData);

      expect(events[0].title).toBe("PWD filed: Acme Corp");
    });

    it("names the person when the employer is empty", () => {
      const caseData = createTestCase({
        employerName: "",
        pwdFilingDate: "2024-06-01",
      });

      const events = caseToCalendarEvents(caseData);

      expect(events[0].title).toBe("PWD filed: Smith, John");
    });

    it("names the person when there is no employer", () => {
      const caseData = createTestCase({
        employerName: undefined,
        pwdFilingDate: "2024-06-01",
      });

      const events = caseToCalendarEvents(caseData);

      expect(events[0].title).toBe("PWD filed: Smith, John");
    });
  });

  describe("RFI/RFE events", () => {
    it("creates events for active RFI deadlines", () => {
      const caseData = createTestCase({
        caseStatus: "eta9089",
        progressStatus: "rfi_rfe",
        rfiEntries: [
          {
            id: "rfi-1",
            title: "Missing Documents",
            receivedDate: "2024-06-01",
            responseDueDate: "2024-07-01",
            createdAt: Date.now(),
          },
        ],
      });

      const events = caseToCalendarEvents(caseData);

      const rfiEvents = events.filter((e) => e.deadlineType === "rfiDue");
      expect(rfiEvents.length).toBe(1);
      // Title uses the RFI title field + beneficiary name
      expect(rfiEvents[0].title).toContain("Missing Documents");
      expect(rfiEvents[0].stage).toBe("rfi");
    });

    it("excludes resolved RFI entries", () => {
      const caseData = createTestCase({
        rfiEntries: [
          {
            id: "rfi-1",
            receivedDate: "2024-06-01",
            responseDueDate: "2024-07-01",
            responseSubmittedDate: "2024-06-15", // Resolved
            createdAt: Date.now(),
          },
        ],
      });

      const events = caseToCalendarEvents(caseData);

      const rfiEvents = events.filter((e) => e.deadlineType === "rfiDue");
      expect(rfiEvents.length).toBe(0);
    });

    it("creates events for active RFE deadlines", () => {
      const caseData = createTestCase({
        caseStatus: "i140",
        progressStatus: "rfi_rfe",
        rfeEntries: [
          {
            id: "rfe-1",
            title: "Additional Evidence",
            receivedDate: "2024-06-01",
            responseDueDate: "2024-08-01",
            createdAt: Date.now(),
          },
        ],
      });

      const events = caseToCalendarEvents(caseData);

      const rfeEvents = events.filter((e) => e.deadlineType === "rfeDue");
      expect(rfeEvents.length).toBe(1);
      // Title uses the RFE title field + beneficiary name
      expect(rfeEvents[0].title).toContain("Additional Evidence");
      expect(rfeEvents[0].stage).toBe("rfe");
    });
  });

  describe("event IDs", () => {
    it("generates unique IDs for each event", () => {
      const caseData = createTestCase({
        pwdFilingDate: "2024-06-01",
        pwdExpirationDate: "2024-08-01",
      });

      const events = caseToCalendarEvents(caseData);

      expect(events[0].id).not.toBe(events[1].id);
    });

    it("includes case ID in event ID", () => {
      const caseData = createTestCase({
        _id: "case-123" as CalendarCaseData["_id"],
        pwdFilingDate: "2024-06-01",
      });

      const events = caseToCalendarEvents(caseData);

      expect(events[0].id).toContain("case-123");
    });
  });

  // ============================================================================
  // Tooltip Data Tests (4.4)
  // ============================================================================

  describe("tooltip data", () => {
    it("passes employerName to calendar events", () => {
      const caseData = createTestCase({
        employerName: "Acme Corporation",
        pwdFilingDate: "2024-06-01",
      });

      const events = caseToCalendarEvents(caseData);

      expect(events).toHaveLength(1);
      expect(events[0].employerName).toBe("Acme Corporation");
    });

    it("passes positionTitle to calendar events", () => {
      const caseData = createTestCase({
        positionTitle: "Senior Software Engineer",
        pwdFilingDate: "2024-06-01",
      });

      const events = caseToCalendarEvents(caseData);

      expect(events).toHaveLength(1);
      expect(events[0].positionTitle).toBe("Senior Software Engineer");
    });

    it("passes caseStatus to calendar events", () => {
      const caseData = createTestCase({
        caseStatus: "recruitment",
        pwdFilingDate: "2024-06-01",
      });

      const events = caseToCalendarEvents(caseData);

      expect(events).toHaveLength(1);
      expect(events[0].caseStatus).toBe("recruitment");
    });

    it("passes all tooltip fields to all events from the same case", () => {
      const caseData = createTestCase({
        employerName: "Big Tech Corp",
        positionTitle: "Data Scientist",
        caseStatus: "eta9089",
        pwdFilingDate: "2024-01-15",
        eta9089FilingDate: "2024-06-01",
        i140FilingDate: "2024-08-01",
      });

      const events = caseToCalendarEvents(caseData);

      // Should have 3 events (PWD filed, ETA filed, I-140 filed)
      expect(events).toHaveLength(3);

      // All events should have the same tooltip data
      events.forEach((event) => {
        expect(event.employerName).toBe("Big Tech Corp");
        expect(event.positionTitle).toBe("Data Scientist");
        expect(event.caseStatus).toBe("eta9089");
      });
    });

    it("handles undefined positionTitle gracefully", () => {
      const caseData = createTestCase({
        employerName: "Test Corp",
        positionTitle: undefined,
        pwdFilingDate: "2024-06-01",
      });

      const events = caseToCalendarEvents(caseData);

      expect(events).toHaveLength(1);
      expect(events[0].positionTitle).toBeUndefined();
      expect(events[0].employerName).toBe("Test Corp"); // Other fields still work
    });

    it("passes tooltip data for RFI/RFE events", () => {
      const caseData = createTestCase({
        employerName: "Healthcare Inc",
        positionTitle: "Nurse Practitioner",
        caseStatus: "eta9089",
        progressStatus: "rfi_rfe",
        rfiEntries: [
          {
            id: "rfi-1",
            title: "Missing Documents",
            receivedDate: "2024-06-01",
            responseDueDate: "2024-07-01",
            createdAt: Date.now(),
          },
        ],
      });

      const events = caseToCalendarEvents(caseData);

      const rfiEvent = events.find((e) => e.deadlineType === "rfiDue");
      expect(rfiEvent).toBeDefined();
      expect(rfiEvent!.employerName).toBe("Healthcare Inc");
      expect(rfiEvent!.positionTitle).toBe("Nurse Practitioner");
      expect(rfiEvent!.caseStatus).toBe("eta9089");
    });

    it("passes tooltip data for filing window events", () => {
      const caseData = createTestCase({
        employerName: "Tech Startup LLC",
        positionTitle: "Backend Engineer",
        caseStatus: "eta9089",
        sundayAdFirstDate: "2024-05-05",
        sundayAdSecondDate: "2024-05-12",
        jobOrderStartDate: "2024-05-01",
        jobOrderEndDate: "2024-06-10",
        noticeOfFilingStartDate: "2024-05-01",
        noticeOfFilingEndDate: "2024-05-15",
        // No eta9089FilingDate - triggers filing window calculation
      });

      const events = caseToCalendarEvents(caseData);

      const filingWindowEvents = events.filter((e) => e.isFilingWindow);
      expect(filingWindowEvents.length).toBe(2);

      filingWindowEvents.forEach((event) => {
        expect(event.employerName).toBe("Tech Startup LLC");
        expect(event.positionTitle).toBe("Backend Engineer");
        expect(event.caseStatus).toBe("eta9089");
      });
    });
  });

  describe("stage colors", () => {
    it("assigns correct stage for PWD milestones", () => {
      const caseData = createTestCase({
        pwdFilingDate: "2024-06-01",
        pwdExpirationDate: "2024-08-01",
      });

      const events = caseToCalendarEvents(caseData);
      const pwdEvents = events.filter((e) => e.deadlineType === "pwdFiled" || e.deadlineType === "pwdExpires");

      expect(pwdEvents).toHaveLength(2);
      pwdEvents.forEach((e) => {
        expect(e.stage).toBe("pwd");
      });
    });

    it("assigns correct stage for recruitment milestones", () => {
      const caseData = createTestCase({
        sundayAdFirstDate: "2024-03-03",
        jobOrderEndDate: "2024-04-09",
        eta9089FilingDate: "2024-05-15", // Filed ETA prevents calculated milestones
      });

      const events = caseToCalendarEvents(caseData);

      // Filter to only recruitment milestones (exclude calculated ones which have eta9089 stage)
      const recruitmentEvents = events.filter(
        (e) =>
          e.deadlineType === "sundayAdFirst" ||
          e.deadlineType === "sundayAdSecond" ||
          e.deadlineType === "jobOrderStart" ||
          e.deadlineType === "jobOrderEnd"
      );
      recruitmentEvents.forEach((e) => {
        expect(e.stage).toBe("recruitment");
      });
    });

    it("assigns correct stage for ETA 9089 milestones", () => {
      const caseData = createTestCase({
        eta9089FilingDate: "2024-05-15",
        eta9089CertificationDate: "2024-06-15",
      });

      const events = caseToCalendarEvents(caseData);

      events.forEach((e) => {
        expect(e.stage).toBe("eta9089");
      });
    });

    it("assigns correct stage for I-140 milestones", () => {
      const caseData = createTestCase({
        i140FilingDate: "2024-07-15",
        i140ApprovalDate: "2024-09-15",
      });

      const events = caseToCalendarEvents(caseData);

      events.forEach((e) => {
        expect(e.stage).toBe("i140");
      });
    });
  });
});

describe("a case off the PERM and family roads", () => {
  it("shows its saved filings and appointments once each, beside the days worked out for it", () => {
    const events = caseToCalendarEvents({
      _id: "c1" as never,
      employerName: "",
      roadName: "My citizenship",
      positionTitle: "",
      caseStatus: "i485",
      progressStatus: "working",
      caseBasis: "n400",
      eadBiometricsDate: "2031-02-03",
      ownDates: [
        { field: "n400FilingDate", label: "N-400 filed", date: "2026-03-02" },
        { field: "n400InterviewDate", label: "Interview", date: "2031-02-03" },
        // The calendar draws this field itself, and a day with no field is worked out elsewhere.
        { field: "eadBiometricsDate", label: "Work permit biometrics", date: "2031-02-03" },
        { label: "You can file", date: "2026-01-01" },
      ],
    } as never);
    const own = events.filter((e) => e.deadlineType === "ownDate");
    expect(own.map((e) => [e.title, e.stage, e.urgency])).toEqual([
      ["N-400 filed: My citizenship", "i485", "done"],
      ["Interview: My citizenship", "i485", "normal"],
    ]);
    expect(events.filter((e) => e.deadlineType === "eadBiometrics")).toHaveLength(1);
    expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
  });

  it("names a client's O-1 and I-751 days by the client when the case has no employer", () => {
    const client = (c: object) => caseToCalendarEvents({ _id: "c3" as never, employerName: "", beneficiaryIdentifier: "Client A", positionTitle: "", caseStatus: "i485", progressStatus: "working", ...c } as never).map((e) => `${format(e.start, "yyyy-MM-dd")} ${e.title}`);
    expect(client({ caseBasis: "o1", ownDates: [{ field: "o1ValidUntilDate", label: "Valid until", date: "2031-04-30" }] })).toEqual(["2031-04-30 Valid until: Client A"]);
    // Python: date(2031, 2, 20) - timedelta(90) == date(2030, 11, 22).
    const i751 = client({ caseBasis: "i751", conditionalCardEndDate: "2031-02-20" });
    expect(i751).toContain("2030-11-22 I-751 filing window opens: Client A");
    expect(i751.some((t) => t.startsWith("2031-02-20 ") && t.endsWith(": Client A"))).toBe(true);
  });

  it("leaves a saved day to the deadline already on it", () => {
    const events = caseToCalendarEvents({
      _id: "c2" as never, employerName: "", positionTitle: "", caseStatus: "i485", progressStatus: "working", caseBasis: "daca",
      roadDays: [{ type: "daca_ends", date: "2031-02-03" }],
      ownDates: [{ field: "dacaRenewalFilingDate", label: "Renewal filed", date: "2031-02-03" }],
    } as never);
    expect(events.map((e) => e.deadlineType)).toEqual(["dacaEnds"]);
  });
});
