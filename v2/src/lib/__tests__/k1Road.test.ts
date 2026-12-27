/**
 * A K-1's road: its steps from its own facts, the 90 days to marry, a K-2 child's shorter road, and the switch that
 * keeps it closed. Expected days worked out with Python's datetime.
 */
import { describe, expect, it } from "vitest";

import { k1MarryBy, k1MarryEvents, k1MarryLines, k1WeekLines } from "@convex/lib/k1Road";
import { PERSONAL_ONLY_BASES, PERSONAL_ONLY_FIELDS, withoutPersonalOnlyDetails } from "@convex/lib/perm/greenCard";
import { caseRoadView, nowStepLabel, restingLabel } from "@convex/lib/road/caseRoadView";
import { classifyRoadNumber } from "@convex/lib/roadNumbers";
import { ALL_CLOSED, switchedDetailsRefused } from "@convex/lib/roadSwitches";
import { slotFor } from "@convex/lib/uscisAccountPlace";
import { k1PostedTime } from "@/lib/caseStepFigures";
import { myCaseRoad } from "@/lib/myCase/road";
import { stepRfeFiledOn, stepRfePending } from "@/lib/myCase/stepRfe";
import { validateCase } from "@/lib/perm";

const day = (d: string) => d;
const k1 = (f: Record<string, unknown> = {}) => ({ caseBasis: "k1" as const, caseStatus: "i485", ...f });
const states = (f: Record<string, unknown>) => Object.fromEntries(caseRoadView(k1(f) as never).map((s) => [s.id, s.state]));
const child = { derivative: true, householdOf: "main", householdRole: "child" };
// Python: date(2026, 11, 2) + timedelta(89) == 2027-01-30, the day of entry counted as day one.
const entered = { k1EntryDate: "2026-11-02" };

describe("the K-1 road's steps", () => {
  it("moves by its own facts, a later one closing what comes before it", () => {
    expect(Object.values(states({}))).toEqual(["now", "ahead", "ahead", "ahead", "ahead", "ahead", "ahead"]);
    expect(states({ k1ReceiptNumber: "IOE0000000004" })).toMatchObject({ k1Filed: "done", k1Decision: "now" });
    expect(states({ k1ApprovalDate: "2026-06-01" })).toMatchObject({ k1Decision: "done", k1Nvc: "now", k1Visa: "ahead" });
    expect(states({ k1InterviewDate: "2026-09-01" })).toMatchObject({ k1Nvc: "done", k1Visa: "now" });
    expect(states({ k1VisaIssuedDate: "2026-09-10" })).toMatchObject({ k1Visa: "done", k1Entry: "now" });
    expect(states(entered)).toMatchObject({ k1Entry: "done", k1Wedding: "now", k1GreenCard: "ahead" });
    expect(states({ ...entered, k1MarriageDate: "2026-12-01" })).toMatchObject({ k1Wedding: "done", k1GreenCard: "now" });
    // The day USCIS received the I-485 says it was filed, as its number or its filing day does.
    for (const filed of [{ i485FilingDate: "2027-01-05" }, { i485ReceiptDate: "2027-01-05" }, { i485ReceiptNumber: "IOE0000000004" }]) {
      expect(states({ ...entered, ...filed }), JSON.stringify(filed)).toMatchObject({ k1Wedding: "done", k1GreenCard: "now" });
    }
    expect(states({ cardReceivedDate: "2027-09-01" })).toMatchObject({ k1Wedding: "done", k1GreenCard: "done" });
  });

  it("stops at a denial that stands, the petition's or the I-485's", () => {
    const denied = { k1FilingDate: "2026-01-05", k1DenialDate: "2026-08-01" };
    expect(states(denied)).toMatchObject({ k1Decision: "stopped", k1Nvc: "ahead" });
    expect(restingLabel(k1(denied) as never)).toBe("I-129F denied");
    expect(states({ ...denied, k1ApprovalDate: "2026-09-01" })).toMatchObject({ k1Decision: "done" });
    const second = { k1MarriageDate: "2026-12-01", i485FilingDate: "2027-01-05", i485DenialDate: "2027-08-01" };
    expect(states(second).k1GreenCard).toBe("stopped");
    expect(restingLabel(k1(second) as never)).toBe("I-485 denied");
    expect(restingLabel(k1({ cardReceivedDate: "2027-09-01" }) as never)).toBe("Green card received");
    expect(nowStepLabel(k1({ k1FilingDate: "2026-01-05" }) as never)).toBe("Now: I-129F decision");
  });

  it("gives a K-2 child their own visa, entry and I-485, never the petition or the wedding", () => {
    expect(states(child)).toEqual({ k1Visa: "now", k1Entry: "ahead", k1GreenCard: "ahead" });
    expect(states({ ...child, ...entered })).toEqual({ k1Visa: "done", k1Entry: "done", k1GreenCard: "now" });
    const road = myCaseRoad(k1({ ...child }));
    expect(road.steps.map((s) => s.key)).toEqual(["k1Visa", "k1Entry", "k1GreenCard"]);
    expect(road.about).toEqual([]);
    expect(road.ask?.question).toContain("your child");
  });
});

describe("the 90 days to marry", () => {
  it("counts the day of entry as day one, and goes once the wedding is in", () => {
    expect(k1MarryBy(k1(entered))).toBe("2027-01-30");
    expect(k1MarryBy(k1())).toBeNull();
    expect(k1MarryBy(k1({ k1EntryDate: "2026-02-30" }))).toBeNull();
    expect(k1MarryEvents(k1(entered))).toEqual([{ label: "Marry by", date: "2027-01-30" }]);
    expect(k1MarryEvents(k1({ ...entered, k1MarriageDate: "2026-12-01" }))).toEqual([]);
    expect(k1MarryBy(k1({ ...child, ...entered }))).toBeNull();
  });

  it("says the day and the days left, then that it has passed", () => {
    const open = k1MarryLines(k1(entered), "2027-01-30", day);
    expect(open[0]).toBe("Marry by 2027-01-30: that's today.");
    // The days from today to that day, as every screen counts them.
    expect(k1MarryLines(k1(entered), "2026-11-27", day)[0]).toBe("Marry by 2027-01-30: 64 days left.");
    expect(k1MarryLines(k1(entered), "2027-01-29", day)[0]).toBe("Marry by 2027-01-30: 1 day left.");
    expect(open.join(" ")).toContain("If your I-94 ends sooner, go by that day.");
    const late = k1MarryLines(k1(entered), "2027-01-31", day);
    expect(late[0]).toBe("The day to marry by was 2027-01-30.");
    expect(late.join(" ")).toContain("immigration attorney");
    expect(k1MarryLines(k1({ ...entered, k1MarriageDate: "2026-12-01" }), "2027-01-05", day)).toEqual([]);
  });

  it("goes in the Monday email while the days run, and never after", () => {
    expect(k1WeekLines(k1(entered), "2026-11-02", day)).toEqual(["Your 90 days to marry are running. Marry by 2027-01-30."]);
    expect(k1WeekLines(k1(entered), "2027-01-30", day)).toHaveLength(1);
    expect(k1WeekLines(k1(entered), "2027-01-31", day)).toEqual([]);
    expect(k1WeekLines(k1(entered), "2026-11-01", day)).toEqual([]);
    expect(k1WeekLines(k1({ ...entered, k1MarriageDate: "2026-12-01" }), "2026-12-07", day)).toEqual([]);
    expect(k1WeekLines(k1({ ...child, ...entered }), "2026-12-07", day)).toEqual([]);
  });
});

describe("what a K-1 case keeps", () => {
  const held = { k1ReceiptNumber: "IOE0000000004", k1FilingDate: "2026-01-05", k1EntryDate: "2026-11-02", k1MarriageDate: "2026-12-01" };

  it("is refused while the switch is off, and stays out of the assistant and the public figures", () => {
    expect(switchedDetailsRefused({ caseBasis: "k1" }, ALL_CLOSED)).toHaveLength(1);
    for (const [field, value] of Object.entries(held)) expect(switchedDetailsRefused({ [field]: value }, ALL_CLOSED)).toHaveLength(1);
    expect(switchedDetailsRefused(held, { ...ALL_CLOSED, k1: true })).toEqual([]);
    expect(PERSONAL_ONLY_BASES.has("k1")).toBe(true);
    for (const field of Object.keys(held)) expect(PERSONAL_ONLY_FIELDS as readonly string[]).toContain(field);
    expect(JSON.stringify(withoutPersonalOnlyDetails(k1(held) as never))).not.toMatch(/k1|IOE/);
  });

  it("takes the I-129F on its own field, and the I-485 and what's filed with it", () => {
    expect(classifyRoadNumber("IOE0000000004", "I-129F")).toMatchObject({ field: "k1ReceiptNumber", form: "I-129F" });
    const c = { _id: "a", caseStatus: "i485", caseBasis: "k1" };
    expect(slotFor("I-129F", c)).toBe("k1ReceiptNumber");
    expect(slotFor("I-485", c)).toBe("i485ReceiptNumber");
    expect(slotFor("I-765", c)).toBe("eadReceiptNumber");
    expect(slotFor("I-131", c)).toBe("apReceiptNumber");
    expect(slotFor("I-140", c)).toBeNull();
    expect(slotFor("I-485", { ...c, caseBasis: "tps" })).toBeNull();
    expect(stepRfePending("I-129F", { k1FilingDate: "2026-01-05" })).toBe(true);
    expect(stepRfePending("I-129F", { k1FilingDate: "2026-01-05", k1ApprovalDate: "2026-06-01" })).toBe(false);
    expect(stepRfeFiledOn("I-129F", { k1FilingDate: "2026-01-05" })).toBe("2026-01-05");
  });

  it("refuses dates out of order, and an entry or a wedding that hasn't happened", () => {
    const ids = (c: Record<string, unknown>, today?: string) => validateCase({ case_basis: "k1", ...c } as never, { today }).errors.map((e) => e.ruleId);
    expect(ids({ k1_filing_date: "2026-03-01", k1_approval_date: "2026-02-01" })).toContain("V-K1-02");
    expect(ids({ k1_approval_date: "2026-03-01", k1_nvc_received_date: "2026-02-01" })).toContain("V-K1-03");
    expect(ids({ k1_interview_date: "2026-03-01", k1_visa_issued_date: "2026-02-01" })).toContain("V-K1-04");
    expect(ids({ k1_visa_issued_date: "2026-03-01", k1_entry_date: "2026-02-01" })).toContain("V-K1-05");
    expect(ids({ k1_entry_date: "2026-03-01", k1_marriage_date: "2026-02-01" })).toContain("V-K1-06");
    expect(ids({ k1_marriage_date: "2026-03-01", i485_filing_date: "2026-02-01" })).toContain("V-K1-07");
    expect(ids({ k1_entry_date: "2026-12-23" }, "2026-12-22")).toContain("V-DT-02");
    expect(ids({ k1_marriage_date: "2026-12-23" }, "2026-12-22")).toContain("V-DT-02");
    // A K-1 can ask for a work permit on arrival, before the I-485 (the guide on marrying a US citizen).
    expect(ids({ k1_entry_date: "2026-03-01", ead_filing_date: "2026-03-05", k1_marriage_date: "2026-04-01", i485_filing_date: "2026-04-10" }, "2026-12-22")).toEqual([]);
  });

  it("reads USCIS's one posted time for the I-129F, and none once the posting is old", () => {
    const row = { form: "I-129F", subtype: "x", label: "All", office: "SCOPS", officeLabel: "Service Center Operations", posted: 9.5 };
    const posted = { published: "2026-12-09", postings: [], newest: [row], series: [], longestGapDays: null, project: "" };
    expect(k1PostedTime(null, "2026-12-22")).toBeNull();
    expect(k1PostedTime(posted as never, "2026-12-22")).toMatchObject({ min: 9.5, max: 9.5, postedOn: "2026-12-09" });
    expect(k1PostedTime(posted as never, "2028-12-22")).toBeNull();
  });
});
