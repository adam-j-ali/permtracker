import { describe, expect, it } from "vitest";

import { asylumInterviewReminderDue } from "../asylumInterview";

describe("asylumInterviewReminderDue", () => {
  const c = { caseBasis: "asylum", asylumInterviewDate: "2026-12-16" };
  it("reminds on each reminder day before the interview and on its day", () => {
    expect(asylumInterviewReminderDue(c, "2026-12-09", [7, 1])).toBe(7);
    expect(asylumInterviewReminderDue(c, "2026-12-15", [7, 1])).toBe(1);
    expect(asylumInterviewReminderDue(c, "2026-12-16", [7, 1])).toBe(0);
    expect(asylumInterviewReminderDue(c, "2026-12-10", [7, 1])).toBeNull();
  });
  it("never after the interview, once decided, or for a case that isn't asylum", () => {
    expect(asylumInterviewReminderDue(c, "2026-12-17", [7, 1])).toBeNull();
    expect(asylumInterviewReminderDue({ ...c, asylumDecisionDate: "2026-12-01" }, "2026-12-09", [7])).toBeNull();
    expect(asylumInterviewReminderDue({ ...c, caseBasis: "employment" }, "2026-12-09", [7])).toBeNull();
  });
});
