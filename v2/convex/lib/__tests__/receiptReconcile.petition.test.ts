/** An I-360 or I-526 in the petition's slot is where it belongs: USCIS's form check says nothing about it. */
import { describe, expect, it } from "vitest";
import { reconcileCase } from "../receiptReconcile";

const fact = (form: string) => ({ receipt: "IOE0000000201", form, status: "Case Was Received", receivedOn: "2026-11-02", checkedAt: 1 });

describe("the petition's slot", () => {
  it.each(["I-360", "I-526", "I-526E", "I-140"])("takes a %s receipt with no wrong-form notice", (form) => {
    const r = reconcileCase({ i140ReceiptNumber: "IOE0000000201" } as never, fact(form) as never, { correct: true });
    expect(r.notices.map((n) => n.title)).not.toContain("Check this receipt number");
    expect(r.notices.map((n) => n.title).join(" ")).not.toContain("moved");
  });
  it("still flags an I-485 receipt typed in the petition's slot", () => {
    const r = reconcileCase({ i140ReceiptNumber: "IOE0000000201" } as never, fact("I-485") as never, { correct: true });
    expect(r.notices.length).toBeGreaterThan(0);
  });
});
