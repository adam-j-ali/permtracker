import { describe, expect, it } from "vitest";
import { addsRefusals, withoutDates } from "../fillGuard";

const today = "2026-12-14";

describe("a date filled in for the person", () => {
  it("is refused when it would leave the case refusing its owner's next save", () => {
    // The person typed an I-485 interview on Mar 5; a received day of Mar 10 would put the filing after it.
    const c = { i485InterviewDate: "2026-03-05" };
    expect(addsRefusals(c, { i485FilingDate: "2026-03-10", i485ReceiptDate: "2026-03-10" }, today)).toBe(true);
  });

  it("is kept when the case stays as valid as it was, even a case already holding a problem of its own", () => {
    expect(addsRefusals({ i485InterviewDate: "2026-06-05" }, { i485FilingDate: "2026-03-10" }, today)).toBe(false);
    // An approval typed for a day still ahead is the person's own problem; filling a receipt date adds nothing to it.
    const own = { i485ApprovalDate: "2027-01-05", i485FilingDate: "2026-03-10" };
    expect(addsRefusals(own, { i485ReceiptDate: "2026-03-10" }, today)).toBe(false);
  });

  it("drops only the dates, never a receipt number", () => {
    expect(withoutDates({ i485ReceiptNumber: "IOE0000000001", i485ReceiptDate: "2026-03-10", i485FilingDate: "2026-03-10" })).toEqual({
      i485ReceiptNumber: "IOE0000000001",
    });
  });
});
