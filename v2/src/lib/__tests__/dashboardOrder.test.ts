import { describe, expect, it } from "vitest";

import { dashboardOrder } from "@/lib/dashboardOrder";

/**
 * Two people use the dashboard: someone waiting on their own green card, and someone managing cases. The side comes
 * from the account (sideOf, convex/lib/audience.ts). The person waiting opens on "Your green card", then their receipts
 * and what they follow; the person managing opens on the deadlines. Every part shows for both.
 */
describe("dashboardOrder", () => {
  it("opens the waiting side on the green card home and its case-number box, with nothing that repeats the home", () => {
    const order = dashboardOrder("waiting");
    expect(order.slice(0, 2)).toEqual(["home", "addReceipt"]);
    // The home lists the person's numbers and alerts itself.
    expect(order).not.toContain("receipts");
    expect(order).not.toContain("watches");
  });

  it("opens the managing side on the deadlines", () => {
    expect(dashboardOrder("managing")[0]).toBe("deadlines");
  });

  it("gives each side its own parts once: the home and the add box to the waiting side, the stage counts, recent activity and Getting started to the managing side", () => {
    const waiting = dashboardOrder("waiting");
    const managing = dashboardOrder("managing");
    expect(waiting).not.toContain("summary");
    expect(waiting).not.toContain("activity");
    expect(managing).toEqual(expect.arrayContaining(["summary", "activity"]));
    expect(managing).not.toContain("addReceipt");
    expect(managing).not.toContain("home");
    // The waiting side has no Getting started list: its home starts with adding a case number.
    expect(waiting).not.toContain("onboarding");
    expect([...waiting].filter((p) => p !== "addReceipt" && p !== "home").sort()).toEqual(
      [...managing].filter((p) => !["summary", "activity", "onboarding", "receipts", "watches"].includes(p)).sort(),
    );
    expect(new Set(waiting).size).toBe(waiting.length);
  });
});
