import { describe, expect, it } from "vitest";

import { SCRUB_MAX_BYTES, caseBody, keyPaths, scrubAccount } from "../scrub";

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
      events: [{ eventCode: "IAF", eventDateTime: "2026-03-04T15:00:00Z", eventDescription: "Case received" }],
    });
  });

  it("drops a person's details whatever their label, by keeping only what can't be one", () => {
    const text = JSON.stringify(caseBody(ACCOUNT));
    expect(text).not.toMatch(/Jane|JANE|Example|A123456789|1990-01-01|jane@|727|5551234/);
    expect(scrubAccount({ nickname: "Jane Example", title: "Ms. Jane Example 12345", code: "JANE" })).toEqual({ code: "JANE" });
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
