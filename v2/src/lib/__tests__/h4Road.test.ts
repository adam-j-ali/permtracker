/**
 * An H-4 spouse's work permit road: its steps from its own facts, the renewal's days, what each day lets the person do,
 * and the switch that keeps it closed. Expected days worked out with Python's datetime.
 */
import { describe, expect, it } from "vitest";

import { h4RenewalEvents, h4RenewalFiled, h4RenewalLines, h4RenewalOf, h4WeekLines } from "@convex/lib/h4Road";
import { PERSONAL_ONLY_BASES, PERSONAL_ONLY_FIELDS, withoutPersonalOnlyDetails } from "@convex/lib/perm/greenCard";
import { caseRoadView, nowStepLabel, restingLabel } from "@convex/lib/road/caseRoadView";
import { classifyRoadNumber } from "@convex/lib/roadNumbers";
import { ALL_CLOSED, switchedDetailsRefused } from "@convex/lib/roadSwitches";
import { validateCase } from "@/lib/perm";
import { stepRfeFiledOn, stepRfePending } from "@/lib/myCase/stepRfe";

const day = (d: string) => d;
const h4 = (f: Record<string, unknown> = {}) => ({ caseBasis: "h4" as const, caseStatus: "i485", ...f });
const states = (f: Record<string, unknown>) => caseRoadView(h4(f) as never).map((s) => s.state);
// Python: date(2027, 9, 30) - timedelta(180) == 2027-04-03; - timedelta(90) == 2027-07-02.
const card = { h4CardEndDate: "2027-09-30" };

describe("the H-4 road's steps", () => {
  it("moves by its own facts, and a denial that stands stops it", () => {
    expect(states({})).toEqual(["now", "ahead", "ahead", "ahead"]);
    expect(states({ h4ReceiptNumber: "IOE0000000003" })).toEqual(["done", "now", "ahead", "ahead"]);
    expect(states({ h4FilingDate: "2026-03-01", h4ApprovalDate: "2026-08-01" })).toEqual(["done", "done", "now", "ahead"]);
    expect(states(card)).toEqual(["done", "done", "done", "now"]);
    const denied = { h4FilingDate: "2026-03-01", h4DenialDate: "2026-08-01" };
    expect(states(denied)[1]).toBe("stopped");
    expect(restingLabel(h4(denied) as never)).toBe("H-4 work permit denied");
    expect(nowStepLabel(h4({ h4FilingDate: "2026-03-01" }) as never)).toBe("Now: I-765 decision");
  });

  it("closes the renewal once it's filed, and opens it again for the next card", () => {
    expect(states({ ...card, h4RenewalFilingDate: "2027-04-03" })[3]).toBe("done");
    expect(states({ ...card, h4RenewalFilingDate: "2027-04-02" })[3]).toBe("now");
  });
});

describe("the renewal's days", () => {
  it("opens 180 days before the card ends, with USCIS's 90 days inside it", () => {
    expect(h4RenewalOf(card)).toEqual({ opens: "2027-04-03", advised: "2027-07-02", ends: "2027-09-30" });
    expect(h4RenewalOf({})).toBeNull();
    expect(h4RenewalFiled({ ...card, h4RenewalFilingDate: "2027-04-02" })).toBeNull();
    expect(h4RenewalEvents(card).map((e) => e.date)).toEqual(["2027-04-03", "2027-09-30"]);
    expect(h4RenewalEvents({ ...card, h4RenewalFilingDate: "2027-05-01" }).map((e) => e.date)).toEqual(["2027-09-30"]);
  });

  it("never says a renewal filed since October 30, 2025 extends the card", () => {
    const filed = { ...card, h4RenewalFilingDate: "2027-05-01" };
    expect(h4RenewalLines(filed, "2027-09-30", day)).toEqual(["Your renewal is filed. You can work through 2027-09-30, and after that only once USCIS approves it."]);
    expect(h4RenewalLines(filed, "2027-10-01", day)).toEqual(["Your card ended 2027-09-30. You can work again once USCIS approves your renewal."]);
  });

  it("carries one filed before that day 540 days, or to the I-94 if that's sooner", () => {
    // Python: date(2025, 12, 31) + timedelta(540) == 2027-06-24.
    const old = { h4CardEndDate: "2025-12-31", h4RenewalFilingDate: "2025-10-29" };
    expect(h4RenewalLines(old, "2026-12-22", day)[0]).toContain("extended to 2027-06-24");
    expect(h4RenewalLines({ ...old, i94ExpirationDate: "2027-01-15" }, "2026-12-22", day)[0]).toContain("extended to 2027-01-15");
    expect(h4RenewalLines({ ...old, i94ExpirationDate: "2025-12-31" }, "2026-12-22", day)).toEqual(["Your card ended 2025-12-31. You can work again once USCIS approves your renewal."]);
    expect(h4RenewalLines({ ...old, h4RenewalFilingDate: "2025-10-30" }, "2026-12-22", day)[0]).toContain("Your card ended");
  });

  it("says when to file, then that the card ended, and names an I-94 that ends first", () => {
    expect(h4RenewalLines(card, "2027-04-02", day)[0]).toBe("You can file your renewal from 2027-04-03, 180 days before your card ends on 2027-09-30.");
    expect(h4RenewalLines(card, "2027-07-02", day)[1]).toBe("USCIS says to file at least 90 days before that, by 2027-07-02.");
    expect(h4RenewalLines(card, "2027-07-03", day).join(" ")).not.toContain("90 days");
    expect(h4RenewalLines(card, "2027-10-01", day)).toEqual(["Your card ended 2027-09-30. You can't work until USCIS approves a new one."]);
    expect(h4RenewalLines({ ...card, i94ExpirationDate: "2027-08-01" }, "2027-05-01", day).at(-1)).toContain("Your I-94 ends 2027-08-01, before your card does.");
    expect(h4RenewalLines({}, "2027-05-01", day)).toEqual([]);
  });

  it("goes in the Monday email from four weeks before it opens until it's filed or the card ends", () => {
    expect(h4WeekLines(card, "2027-03-06", day)).toEqual(["You can file to renew your H-4 work permit from 2027-04-03."]);
    expect(h4WeekLines(card, "2027-03-05", day)).toEqual([]);
    expect(h4WeekLines(card, "2027-09-30", day)[0]).toContain("card ends 2027-09-30");
    expect(h4WeekLines(card, "2027-10-01", day)).toEqual([]);
    expect(h4WeekLines({ ...card, h4RenewalFilingDate: "2027-05-01" }, "2027-06-01", day)).toEqual([]);
  });
});

describe("what an H-4 case keeps", () => {
  const held = { h4ReceiptNumber: "IOE0000000003", h4Basis: "i140", h4FilingDate: "2026-03-01", h4CardEndDate: "2027-09-30" };

  it("is refused while the switch is off, and stays out of the assistant and the public figures", () => {
    expect(switchedDetailsRefused({ caseBasis: "h4" }, ALL_CLOSED)).toHaveLength(1);
    for (const [field, value] of Object.entries(held)) expect(switchedDetailsRefused({ [field]: value }, ALL_CLOSED)).toHaveLength(1);
    expect(switchedDetailsRefused(held, { ...ALL_CLOSED, h4: true })).toEqual([]);
    expect(PERSONAL_ONLY_BASES.has("h4")).toBe(true);
    for (const field of Object.keys(held)) expect(PERSONAL_ONLY_FIELDS as readonly string[]).toContain(field);
    expect(JSON.stringify(withoutPersonalOnlyDetails(h4(held) as never))).not.toMatch(/h4|IOE/);
  });

  it("takes an I-765 picked as an H-4's on its own field, and its request for evidence by its own filing", () => {
    expect(classifyRoadNumber("IOE0000000003", "I-765 H-4")).toMatchObject({ field: "h4ReceiptNumber", form: "I-765 H-4" });
    expect(classifyRoadNumber("IOE0000000003", "I-765")).toMatchObject({ field: "eadReceiptNumber" });
    expect(stepRfePending("I-765", { h4FilingDate: "2026-03-01" })).toBe(true);
    expect(stepRfePending("I-765", held)).toBe(false);
    expect(stepRfePending("I-765", { ...held, h4DenialDate: "2026-08-01" })).toBe(false);
    expect(stepRfeFiledOn("I-765", held)).toBe("2026-03-01");
  });

  it("refuses a decision before the filing, and a card before its approval", () => {
    const ids = (c: Record<string, unknown>) => validateCase(c as never).errors.map((e) => e.ruleId);
    expect(ids({ h4_filing_date: "2026-03-01", h4_approval_date: "2026-02-01" })).toContain("V-H4-02");
    expect(ids({ h4_approval_date: "2026-03-01", h4_card_received_date: "2026-02-01" })).toContain("V-H4-03");
    expect(ids({ h4_approval_date: "2026-03-01", h4_card_end_date: "2026-02-01" })).toContain("V-H4-04");
    expect(ids({ h4_basis: "other" })).toContain("V-H4-05");
    expect(ids({ h4_filing_date: "2026-01-01", h4_approval_date: "2026-02-01", h4_card_end_date: "2027-02-01", h4_basis: "ac21" })).toEqual([]);
  });
});
