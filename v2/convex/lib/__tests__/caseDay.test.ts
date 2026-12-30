import { describe, expect, it } from "vitest";

import { answerLine, byDecisionThenNewest, type DayChange, lastMoves } from "../caseDay";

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
    ["RFI ISSUED", {}, "DOL’s letter gives the day to answer by, usually 30 days out."],
    ["RFI ISSUED", { rfiEntries: [{ receivedDate: "2026-06-01", responseDueDate: "2026-07-01" }] }, "DOL’s letter gives the day to answer by, usually 30 days out."],
    ["RFI ISSUED", { rfiEntries: [{ receivedDate: "2026-12-01", responseDueDate: "2026-12-31" }] }, "Answer DOL’s request by December 31, 2026."],
    ["PENDING AUDIT RESPONSE", { eta9089AuditDate: "2026-12-01" }, "The audit answer is due December 31, 2026."],
    ["CERTIFIED", {}, null],
  ])("%s", (status, held, line) => {
    expect(answerLine(held, change(status), "2026-12-10")).toBe(line);
  });

  it("never lends a wage request's RFI the application's 30 days", () => {
    const pwd = change("RFI ISSUED", { caseNumber: "P-100-26100-111111" });
    const held = { rfiEntries: [{ receivedDate: "2026-12-01", responseDueDate: "2026-12-31" }] };
    expect(answerLine(held, pwd, "2026-12-10")).toBe("DOL’s notice gives the day to answer by.");
    expect(answerLine({ pwdRfiDueDate: "2026-12-18" }, pwd, "2026-12-10")).toBe("Answer DOL’s request by December 18, 2026.");
  });

  it("tells a case that moved twice once, by where it ended", () => {
    const move = (moved: string, at: number, previousStatus: string, newStatus: string) => ({ moved, at, change: change(newStatus, { previousStatus }) });
    const told = lastMoves([
      move("a", 2, "RFI ISSUED", "CERTIFIED"),
      move("a", 1, "ANALYST REVIEW", "RFI ISSUED"),
      move("b", 1, "ANALYST REVIEW", "RFI ISSUED"),
      move("b", 2, "RFI ISSUED", "ANALYST REVIEW"),
    ]);
    expect(told.map((m) => [m.moved, m.change.previousStatus, m.change.newStatus])).toEqual([
      ["a", "ANALYST REVIEW", "CERTIFIED"],
      ["b", "RFI ISSUED", "ANALYST REVIEW"],
    ]);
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
