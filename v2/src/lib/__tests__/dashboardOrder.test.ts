import { describe, expect, it } from "vitest";

import { dashboardOrder } from "@/lib/dashboardOrder";

/**
 * Two people use the dashboard: someone waiting on their own green card, and someone managing cases. The side comes
 * from the account (sideOf, convex/lib/audience.ts). The person waiting opens on "Your green card", then their receipts
 * and what they follow; the person managing opens on the deadlines. Every part shows for both.
 */
describe("dashboardOrder", () => {
  it("opens the waiting side on the green card home, then receipts and follows", () => {
    const order = dashboardOrder("waiting");
    expect(order.slice(0, 4)).toEqual(["home", "addReceipt", "receipts", "watches"]);
    expect(order.indexOf("deadlines")).toBeGreaterThan(order.indexOf("watches"));
  });

  it("opens the managing side on the deadlines", () => {
    expect(dashboardOrder("managing")[0]).toBe("deadlines");
  });

  it("shows every part to both sides, each once, the home and the add-a-receipt box only to the waiting side", () => {
    const waiting = dashboardOrder("waiting");
    const managing = dashboardOrder("managing");
    expect([...waiting].filter((p) => p !== "addReceipt" && p !== "home").sort()).toEqual([...managing].sort());
    expect(managing).not.toContain("addReceipt");
    expect(managing).not.toContain("home");
    expect(new Set(waiting).size).toBe(waiting.length);
  });
});
