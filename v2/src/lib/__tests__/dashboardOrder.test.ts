import { describe, expect, it } from "vitest";

import { dashboardOrder } from "@/lib/dashboardOrder";

/**
 * Two people use the dashboard: someone waiting on their own green card, and someone managing cases. The person waiting
 * sees their receipts and what they follow first; the person managing sees deadlines first. Every part shows for both.
 */
describe("dashboardOrder", () => {
  it("leads with the green card home, then receipts and follows, for an account waiting on its own case", () => {
    const order = dashboardOrder("own-case");
    expect(order.slice(0, 4)).toEqual(["home", "addReceipt", "receipts", "watches"]);
    expect(order.indexOf("deadlines")).toBeGreaterThan(order.indexOf("watches"));
  });

  it("treats Other as waiting too: the roles that file cases are the only managing side", () => {
    expect(dashboardOrder("other")).toEqual(dashboardOrder("own-case"));
  });

  it("leads with deadlines for those who file cases, and for an account that never said", () => {
    for (const a of ["practice", "unstated"] as const) {
      expect(dashboardOrder(a)[0]).toBe("deadlines");
    }
  });

  it("shows every part to everyone, each once, the home and the add-a-receipt box only to someone waiting on their own case", () => {
    const own = dashboardOrder("own-case");
    const practice = dashboardOrder("practice");
    expect([...own].filter((p) => p !== "addReceipt" && p !== "home").sort()).toEqual([...practice].sort());
    expect(practice).not.toContain("addReceipt");
    expect(practice).not.toContain("home");
    expect(new Set(own).size).toBe(own.length);
  });
});
