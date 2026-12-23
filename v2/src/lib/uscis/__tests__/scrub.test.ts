import { describe, expect, it } from "vitest";

import { SCRUB_MAX_BYTES, caseBody, keyPaths, onlyAllowed, scrubAccount } from "../scrub";

// Made-up account data: every person, number and place is invented; the receipt is the site's own example.
const ACCOUNT = {
  applicant: { firstName: "Jane", lastName: "Example", aNumber: "A123456789", dateOfBirth: "1990-01-01", email: "jane@example.com" },
  displayLabel: "Jane Example",
  oddLabel: "JANE",
  reference: "A123456789",
  phoneish: 7275551234,
  cases: [
    {
      receiptNumber: "IOE0000000000",
      formType: "I-485",
      status: "Case Was Received",
      updatedAt: "2026-12-08T15:12:00.000Z",
      updatedAtTimestamp: 1796742720000,
      submissionDate: "2026-03-01",
      events: [{ eventCode: "IAF", eventDateTime: "2026-03-04T15:00:00Z", eventDescription: "Case received" }],
      note: "Call jane@example.com or 727-555-1234",
    },
  ],
};

describe("what may leave the browser", () => {
  it("keeps receipts, forms, statuses, codes, dates and timestamps", () => {
    const body = caseBody(ACCOUNT) as { cases: Record<string, unknown>[] };
    expect(body.cases[0]).toEqual({
      receiptNumber: "IOE0000000000",
      formType: "I-485",
      status: "Case Was Received",
      updatedAt: "2026-12-08T15:12:00.000Z",
      updatedAtTimestamp: 1796742720000,
      submissionDate: "2026-03-01",
      events: [{ eventCode: "IAF", eventDateTime: "2026-03-04T15:00:00Z" }],
    });
  });

  it("drops a person's details whatever their label, by keeping only what can't be one", () => {
    const text = JSON.stringify(caseBody(ACCOUNT));
    expect(text).not.toMatch(/Jane|JANE|Example|A123456789|1990-01-01|jane@|727|5551234/);
    expect(scrubAccount({ nickname: "Jane Example", title: "Ms. Jane Example 12345", eventCode: "IAF" })).toEqual({ eventCode: "IAF" });
    expect(scrubAccount({ nickname: "Jane Example", oddLabel: "JANE" })).toBeUndefined();
  });

  it("hands on nothing without a receipt, and nothing past the size cap", () => {
    expect(caseBody({ settings: { theme: "dark", status: "Active" } })).toBeNull();
    const huge = { cases: Array.from({ length: 200 }, (_, i) => ({ receiptNumber: "IOE0000000000", status: "x".repeat(150) + String.fromCharCode(97 + (i % 26)), events: Array.from({ length: 200 }, () => ({ eventCode: "IAF", eventDateTime: "2026-03-04T15:00:00Z" })) })) };
    expect(JSON.stringify(scrubAccount(huge)).length).toBeGreaterThan(SCRUB_MAX_BYTES);
    expect(caseBody(huge)).toBeNull();
  });

  it("lists the labels, never a value", () => {
    const paths = keyPaths(caseBody(ACCOUNT));
    expect(paths).toContain("cases[].events[].eventCode");
    expect(paths).toContain("cases[].updatedAt");
    expect(JSON.stringify(paths)).not.toMatch(/IOE0000000000|2026|Case Was/);
  });
});

describe("USCIS's own layout, as people have published it (Dec 2026)", () => {
  // The field names of my.uscis.gov's case-service answers; every value is made up.
  const cases = {
    data: {
      receiptNumber: "IOE0000000000",
      formType: "I-765",
      formName: "Application for Employment Authorization",
      applicantName: "EXAMPLE, JANE",
      representativeName: "LAWYER, SAM",
      submissionDate: "2026-03-01",
      submissionTimestamp: "2026-03-01T14:05:33.120Z",
      updatedAt: "2026-12-08",
      updatedAtTimestamp: "2026-12-08T20:12:00.000Z",
      closed: false,
      actionRequired: false,
      isPremiumProcessed: false,
      elisBeneficiaryAddendum: { firstName: "Jane", dateOfBirth: "1990-01-01", aNumber: "A123456789" },
      notices: [{ receiptNumber: "IOE0000000000", letterId: "123456789", generationDate: "2026-04-02T10:00:00.000Z", appointmentDateTime: "2026-04-20T13:00:00.000Z", actionType: "Appointment Scheduled" }],
      events: [{ receiptNumber: "IOE0000000000", eventId: "3f2a6c1e-0000-4000-8000-000000000000", eventCode: "FTA0", createdAt: "2026-11-17", createdAtTimestamp: "2026-11-17T15:00:00.000Z", eventDateTime: "2026-04-16", eventTimestamp: "2026-04-16T12:00:00.000Z" }],
    },
  };
  const status = {
    data: {
      receiptNumber: "IOE0000000000",
      formType: "I-765",
      currentActionCode: "H008",
      currentActionCodeDate: "2026-12-08T00:00:00.000Z",
      statusTitle: "Case Was Approved",
      statusText: "On December 8, 2026, we approved your Form I-765 and mailed it to 123 Main St. Tracking number 9205590000000000000000.",
      jurisdiction: "NBC",
      jurisdictionDescription: "NATIONAL BENEFITS CENTER",
      historicalCaseStatuses: [{ date: "12-08-2026 15:12:00", actionCode: "H008", statusTitle: "Case Was Approved" }],
    },
  };
  const receiptInfo = { receipt_details: { receipt_number: "IOE0000000000", form: "I-765", location: "FOD", premproc: 0, receipt_date: "Fri, 15 Aug 2025 00:00:00 GMT" } };

  it("keeps the case's timestamps (a silent update moves updatedAt), its events, notices and flags", () => {
    const d = (caseBody(cases) as { data: Record<string, unknown> }).data;
    expect(d).toMatchObject({ updatedAt: "2026-12-08", updatedAtTimestamp: "2026-12-08T20:12:00.000Z", closed: false, actionRequired: false });
    expect(d.events).toEqual([{ receiptNumber: "IOE0000000000", eventCode: "FTA0", createdAt: "2026-11-17", createdAtTimestamp: "2026-11-17T15:00:00.000Z", eventDateTime: "2026-04-16", eventTimestamp: "2026-04-16T12:00:00.000Z" }]);
    expect(d.notices).toEqual([{ receiptNumber: "IOE0000000000", generationDate: "2026-04-02T10:00:00.000Z", appointmentDateTime: "2026-04-20T13:00:00.000Z", actionType: "Appointment Scheduled" }]);
  });

  it("keeps the status history's dates and the office, in USCIS's own formats", () => {
    const d = (caseBody(status) as { data: Record<string, unknown> }).data;
    expect(d).toMatchObject({ currentActionCode: "H008", statusTitle: "Case Was Approved", jurisdiction: "NBC", jurisdictionDescription: "NATIONAL BENEFITS CENTER" });
    expect(d.historicalCaseStatuses).toEqual([{ date: "12-08-2026 15:12:00", actionCode: "H008", statusTitle: "Case Was Approved" }]);
    expect((caseBody(receiptInfo) as { receipt_details: Record<string, unknown> }).receipt_details).toEqual({ receipt_number: "IOE0000000000", form: "I-765", location: "FOD", premproc: 0, receipt_date: "Fri, 15 Aug 2025 00:00:00 GMT" });
  });

  it("drops the names, the beneficiary's details, letter numbers and the status text's address and tracking number", () => {
    const text = JSON.stringify([caseBody(cases), caseBody(status)]);
    expect(text).not.toMatch(/JANE|Jane|EXAMPLE|LAWYER|1990-01-01|A123456789|123456789|Main St|9205590|3f2a6c1e/);
  });
});

describe("what the review asked for", () => {
  it("keeps free text only under USCIS's status and office labels, never a narrative field", () => {
    expect(scrubAccount({ receiptNumber: "IOE0000000000", message: "Dear Jane Example", reason: "Jane asked", title: "Jane Example", statusTitle: "Case Was Approved" })).toEqual({
      receiptNumber: "IOE0000000000",
      statusTitle: "Case Was Approved",
    });
    expect(scrubAccount({ status: "EXAMPLE, JANE" })).toBeUndefined();
  });

  it("keeps a status only in USCIS's own words, so a name inside a sentence never leaves the browser", () => {
    expect(
      scrubAccount({
        receiptNumber: "IOE0000000000",
        status: "Card Was Mailed To Jane Example",
        currentStatus: "Case Was Received For Jane Example",
        statusTitle: "Case Was Approved",
      }),
    ).toEqual({ receiptNumber: "IOE0000000000", statusTitle: "Case Was Approved" });
    expect(scrubAccount({ status: "CASE_RECEIVED" })).toEqual({ status: "CASE_RECEIVED" });
  });

  it("keeps an office's name only when it's a USCIS office, and no other prose: an event's description, a type outside a notice", () => {
    expect(
      scrubAccount({
        receiptNumber: "IOE0000000000",
        jurisdictionDescription: "JANE EXAMPLE",
        eventDescription: "Case received from Jane Example",
        actionType: "Appointment Scheduled For Jane Example",
      }),
    ).toEqual({ receiptNumber: "IOE0000000000" });
    expect(scrubAccount({ jurisdictionDescription: "NATIONAL BENEFITS CENTER", actionType: "FTA0" })).toEqual({ jurisdictionDescription: "NATIONAL BENEFITS CENTER", actionType: "FTA0" });
  });

  it("drops a label that's really a value, so the layout log can't print one", () => {
    const body = caseBody({ "Jane Example": { status: "Case Was Approved" }, IOE0000000000: { formType: "I-485" }, cases: [{ receiptNumber: "IOE0000000000" }] });
    expect(keyPaths(body)).toEqual(["cases", "cases[].receiptNumber"]);
  });
});

describe("the second review", () => {
  it("takes a timestamp's tail only as seconds, a fraction and a zone", () => {
    expect(scrubAccount({ t: "2026-12-08T20:12:00.000Z" })).toEqual({ t: "2026-12-08T20:12:00.000Z" });
    expect(scrubAccount({ t: "2026-12-08T20:12:00-05:00" })).toEqual({ t: "2026-12-08T20:12:00-05:00" });
    expect(scrubAccount({ t: "2026-12-08 20:12" })).toEqual({ t: "2026-12-08 20:12" });
    expect(scrubAccount({ t: "2026-12-08T20:125551234567" })).toBeUndefined();
    expect(scrubAccount({ t: "2026-12-08T20:12:00.0005551234Z" })).toBeUndefined();
  });

  it("keeps a code only under USCIS's own code labels, never an address's state or country", () => {
    expect(scrubAccount({ stateCode: "TX", countryCode: "US", zipCode: "ABCDE", eventCode: "FTA0", jurisdiction: "NBC" })).toEqual({ eventCode: "FTA0", jurisdiction: "NBC" });
  });
});

describe("a case's notices and documents (the documents answer, wrapped in its receipt)", () => {
  // The documents answer's field names as people have published them; every value is made up.
  const documents = {
    receiptNumber: "IOE0000000001",
    documents: {
      data: [
        { fileName: "Appointment Scheduled.pdf", contentId: "aB3dE5gH7jK9mN1pQ3sT5vX7zA9cE1gI3kM5oQ7sU9w", type: "Appointment Scheduled", createDate: "2026-06-04T02:09:53.542+0000", sourceType: "USCIS Generated" },
        { fileName: "IOE0000000001-0000000000002-part1.tif", contentId: "zY8xW6vU4tS2rQ0pO8nM6lK4jI2hG0fE8dC6bA4zY2x", type: "Other", createDate: "2026-06-05T10:00:00.000+0000", sourceType: "Applicant Provided" },
        { type: "Jane Example", ownerName: "Jane Example", createDate: "2026-06-06T10:00:00.000+0000", sourceType: "USCIS Generated" },
        { type: "Mailed to EXAMPLE, JANE", createDate: "2026-06-07T10:00:00.000+0000" },
        { type: "Notice 1234567890", createDate: "2026-06-08T10:00:00.000+0000" },
      ],
    },
  };

  it("keeps a notice's type, its source and its date, and never a file name or a content id", () => {
    const kept = caseBody(documents) as { receiptNumber: string; documents: { data: Record<string, unknown>[] } };
    expect(kept.receiptNumber).toBe("IOE0000000001");
    expect(kept.documents.data[0]).toEqual({ type: "Appointment Scheduled", createDate: "2026-06-04T02:09:53.542+0000", sourceType: "USCIS Generated" });
    // The person's own upload: its type ("Other") names no notice, so only its day and source go.
    expect(kept.documents.data[1]).toEqual({ createDate: "2026-06-05T10:00:00.000+0000", sourceType: "Applicant Provided" });
    expect(JSON.stringify(kept)).not.toMatch(/fileName|contentId|\.pdf|\.tif|aB3dE5|zY8xW6|0000000000002/);
  });

  it("drops a name under a notice's type, whatever its shape: a type must name a kind of notice", () => {
    const text = JSON.stringify(caseBody(documents));
    expect(text).not.toMatch(/Jane|JANE|EXAMPLE|ownerName|1234567890/);
    expect(scrubAccount({ documents: [{ type: "Jane Example", sourceType: "Jane Example" }] })).toBeUndefined();
    expect(scrubAccount({ documents: [{ type: "I-765 C09 Standalone Approval", sourceType: "USCIS Generated" }] })).toEqual({
      documents: [{ type: "I-765 C09 Standalone Approval", sourceType: "USCIS Generated" }],
    });
  });

  it("keeps a type's words only inside a notice list, never anywhere else", () => {
    expect(scrubAccount({ receiptNumber: "IOE0000000001", type: "Appointment Scheduled", sourceType: "USCIS Generated" })).toEqual({ receiptNumber: "IOE0000000001" });
    expect(scrubAccount({ receiptNumber: "IOE0000000001", cases: [{ type: "Jane Example" }] })).toEqual({ receiptNumber: "IOE0000000001" });
    expect(scrubAccount({ notices: [{ type: "Request for Evidence", generationDate: "2026-04-02T10:00:00.000Z" }] })).toEqual({
      notices: [{ type: "Request for Evidence", generationDate: "2026-04-02T10:00:00.000Z" }],
    });
  });

  it("keeps a receipt detail's office code and form, and never an office written out as words", () => {
    const info = { data: { receipt_details: { receipt_number: "IOE0000000001", form: "I-485", location: "NBC", subtype: "147-C3", receipt_date: "Wed, 15 Jan 2025 00:00:00 GMT" } } };
    expect(caseBody(info)).toEqual({ data: { receipt_details: { receipt_number: "IOE0000000001", form: "I-485", location: "NBC", receipt_date: "Wed, 15 Jan 2025 00:00:00 GMT" } } });
    expect(scrubAccount({ receipt_number: "IOE0000000001", location: "123 Main Street Springfield" })).toEqual({ receipt_number: "IOE0000000001" });
  });
});

describe("onlyAllowed", () => {
  it("passes everything the scrub hands on, whatever the browser read, and nothing it would drop", () => {
    const answers = [
      { data: [{ receiptNumber: "IOE0000000000", formType: "I-485", status: "Case Was Received", updatedAtTimestamp: "2026-12-08T20:12:00.000Z", applicantName: "EXAMPLE, JANE", closed: false, events: [] }] },
      { receiptNumber: "IOE0000000000", documents: { data: [{ type: " Appointment Scheduled ", fileName: "x.pdf", createDate: "2026-06-04T02:09:53.542+0000", sourceType: "USCIS Generated" }] } },
      { receiptNumber: "IOE0000000000", processingTimes: { overall_days_remaining: 90, milestone_days_remaining: -0.5, display_text: " Interview scheduled " } },
      { data: Array.from({ length: 250 }, () => ({ receiptNumber: "IOE0000000000", jurisdictionDescription: "NATIONAL BENEFITS CENTER" })) },
    ];
    for (const a of answers) {
      expect(onlyAllowed(a)).toBe(false);
      // As it travels: written and read back once.
      expect(onlyAllowed(JSON.parse(JSON.stringify(caseBody(a))))).toBe(true);
    }
  });
});
