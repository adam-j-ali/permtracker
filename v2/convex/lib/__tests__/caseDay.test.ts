import { describe, expect, it } from "vitest";

import { answerLine, byDecisionThenNewest, type DayChange } from "../caseDay";

/** A wrong deadline in an email would hurt someone, so each line is the case's own day or a rule, never a guess. */
const change = (newStatus: string, over: Partial<DayChange> = {}): DayChange => ({
  previousStatus: "ANALYST REVIEW",
  newStatus,
  changeType: "stage",
  final: true,
  caseNumber: "G-100-26100-111111",
  ...over,
});

describe("what a change asks to have answered", () => {
  it.each([
    ["DENIED", {}, "Ask DOL to reconsider or appeal within 30 days of the date on the denial letter."],
    ["DENIED", { eta9089DenialDate: "2026-12-01" }, "The last day to ask DOL to reconsider or appeal is December 31, 2026."],
    ["RFI ISSUED", {}, "Answer within 30 days of the date on DOL’s letter."],
    ["RFI ISSUED", { rfiEntries: [{ receivedDate: "2026-12-01", responseDueDate: "2026-12-31" }] }, "Answer DOL’s request by December 31, 2026."],
    ["PENDING AUDIT RESPONSE", { eta9089AuditDate: "2026-12-01" }, "The audit answer is due December 31, 2026."],
    ["CERTIFIED", {}, null],
  ])("%s", (status, held, line) => {
    expect(answerLine(held, change(status), "2026-12-10")).toBe(line);
  });

  it("names the day USCIS's notice gives, else says where to find it", () => {
    const rfe = change("Request for Additional Evidence Was Sent", { changeType: "progress", caseNumber: undefined });
    expect(answerLine({}, { ...rfe, answerBy: "2027-01-05" }, "2026-12-10")).toBe("USCIS must receive your answer by January 5, 2027.");
    expect(answerLine({}, rfe, "2026-12-10")).toBe("USCIS’s notice gives the day it must receive your answer.");
  });

  it("puts decisions first, then the newest", () => {
    const at = (final: boolean, t: number) => ({ final, at: t });
    expect(byDecisionThenNewest([at(false, 3), at(true, 1), at(true, 2)])).toEqual([at(true, 2), at(true, 1), at(false, 3)]);
  });
});
