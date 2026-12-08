import { describe, expect, it } from "vitest";

import { dashboardOrder } from "@/lib/dashboardOrder";

/**
 * Two people use the dashboard: someone waiting on their own green card, and someone managing cases. The person waiting
 * sees their receipts and what they follow first; the person managing sees deadlines first. Every part shows for both.
 */
describe("dashboardOrder", () => {
  it("leads with receipts and follows for an account waiting on its own case", () => {
    const order = dashboardOrder("own-case");
    expect(order.slice(0, 3)).toEqual(["addReceipt", "receipts", "watches"]);
    expect(order.indexOf("deadlines")).toBeGreaterThan(order.indexOf("watches"));
  });

  it("leads with deadlines for everyone else", () => {
    for (const a of ["practice", "other", "unstated"] as const) {
      expect(dashboardOrder(a)[0]).toBe("deadlines");
    }
  });

  it("shows every part to everyone, each once, the add-a-receipt box only to someone waiting on their own case", () => {
    const own = dashboardOrder("own-case");
    const practice = dashboardOrder("practice");
    expect([...own].filter((p) => p !== "addReceipt").sort()).toEqual([...practice].sort());
    expect(practice).not.toContain("addReceipt");
    expect(new Set(own).size).toBe(own.length);
  });
});
