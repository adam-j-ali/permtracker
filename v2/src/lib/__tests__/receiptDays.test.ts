import { describe, expect, it } from "vitest";

import { CASE_RECEIPT_FIELDS, RECEIPT_DECIDED_FIELDS } from "@convex/lib/caseReceipts";
import { RECEIPT_DATE_FIELDS } from "@convex/lib/receiptReconcile";
import { caseCards } from "../myCase/caseCards";
import { receiptDayCount } from "../receiptDays";

const none = { filed: null, received: null, approved: null, denied: null };
const TODAY = "2026-12-22";

describe("a saved receipt's day count", () => {
  it("counts from the filing day to today while it waits, and says so", () => {
    expect(receiptDayCount({ ...none, filed: "2026-05-22" }, { grp: "waiting", status: "Case Was Received" }, TODAY)).toEqual({ days: 214, words: "days since filing", span: "Counted from May 22, 2026" });
    expect(receiptDayCount({ ...none, filed: "2026-12-21" }, null, TODAY)?.words).toBe("day since filing");
  });

  it("counts whole calendar days across a clock change", () => {
    expect(receiptDayCount({ ...none, filed: "2026-10-31" }, null, "2026-11-02")?.days).toBe(2);
  });

  it("counts from USCIS's receipt when the case holds no filing day", () => {
    expect(receiptDayCount({ ...none, received: "2026-12-12" }, null, TODAY)).toMatchObject({ days: 10, words: "days since USCIS received the form" });
  });

  it("stops at the decision", () => {
    expect(receiptDayCount({ ...none, filed: "2026-01-01", approved: "2026-04-11" }, { grp: "approved", status: "Case Was Approved" }, TODAY)).toEqual({
      days: 100,
      words: "days from filing to approval",
      span: "January 1, 2026 to April 11, 2026",
    });
    expect(receiptDayCount({ ...none, filed: "2026-01-01", denied: "2026-01-02" }, { grp: "denied", status: "Case Was Denied" }, TODAY)?.words).toBe("day from filing to denial");
  });

  it("shows no count when USCIS's status is final and the case holds no decision day, or there's no day to count from", () => {
    for (const group of ["approved", "denied", "withdrawn", "closed", "rejected", "revoked"]) {
      expect(receiptDayCount({ ...none, filed: "2026-01-01" }, { grp: group, status: "Case Was Updated" }, TODAY), group).toBeNull();
    }
    expect(receiptDayCount(none, { grp: "waiting", status: "Case Was Received" }, TODAY)).toBeNull();
    expect(receiptDayCount({ ...none, filed: "2027-01-01" }, null, TODAY)).toBeNull();
    expect(receiptDayCount({ ...none, filed: "2026-05-01", approved: "2026-04-01" }, null, TODAY)).toBeNull();
    expect(receiptDayCount(undefined, null, TODAY)).toBeNull();
  });

  it("reads the same filing and decision days as the cases page does for every receipt it lists", () => {
    for (const { field } of CASE_RECEIPT_FIELDS) {
      const filed = RECEIPT_DATE_FIELDS[field].filed;
      const { approved, denied } = RECEIPT_DECIDED_FIELDS[field];
      if (!filed || !approved) continue;
      const number = { [field]: "IOE0000000012", [filed]: "2026-01-01" };
      const cards = (extra: object) => caseCards([{ _id: "c", ...number, ...extra }], TODAY);
      // The H-2 petition has no line on that page.
      if (cards({}).length === 0) continue;
      expect(cards({ [approved]: "2026-04-11" })[0]?.days, field).toBe(100);
      if (denied) expect(cards({ [denied]: "2026-04-11" })[0]?.days, field).toBe(100);
    }
  });
});
