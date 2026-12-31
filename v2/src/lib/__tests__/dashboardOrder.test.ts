import { describe, expect, it } from "vitest";

import { dashboardOrder } from "@/lib/dashboardOrder";

/**
 * Two people use the dashboard: someone waiting on their own green card, and someone managing cases. The side comes
 * from the account (sideOf, convex/lib/audience.ts). The person waiting opens on "Your green card", then their receipts
 * and what they follow; the person managing opens on the deadlines. Every part shows for both.
 */
describe("dashboardOrder", () => {
  it("opens the waiting side on the green card home, which holds the button that adds a case, with nothing that repeats it", () => {
    const order = dashboardOrder("waiting");
    expect(order[0]).toBe("home");
    // The home lists the person's numbers and alerts itself.
    expect(order).not.toContain("receipts");
    expect(order).not.toContain("watches");
    // Its own dates are in the home (YourDates), and our question to the person comes after everything of theirs.
    expect(order).not.toContain("deadlines");
    expect(order.at(-1)).toBe("countAsk");
  });

  it("opens the managing side on the deadlines and then the decisions coming, with the stage counts above the long receipt and follow lists", () => {
    const order = dashboardOrder("managing");
    expect(order.slice(0, 2)).toEqual(["deadlines", "decisions"]);
    expect(order.indexOf("summary")).toBeLessThan(order.indexOf("receipts"));
    expect(order.indexOf("activity")).toBeLessThan(order.indexOf("watches"));
  });

  it("gives each side its own parts once: the home to the waiting side, the stage counts, recent activity and Getting started to the managing side", () => {
    const waiting = dashboardOrder("waiting");
    const managing = dashboardOrder("managing");
    expect(waiting).not.toContain("summary");
    expect(waiting).not.toContain("activity");
    expect(managing).toEqual(expect.arrayContaining(["team", "summary", "activity"]));
    expect(managing).not.toContain("home");
    // The waiting side has no Getting started list: its home starts with adding a case number.
    expect(waiting).not.toContain("onboarding");
    // The waiting side's home draws the cases shared with the person itself.
    expect([...waiting].filter((p) => p !== "home").sort()).toEqual(
      [...managing].filter((p) => !["deadlines", "decisions", "uscisUpdates", "team", "shared", "summary", "activity", "onboarding", "receipts", "watches"].includes(p)).sort(),
    );
    expect(new Set(waiting).size).toBe(waiting.length);
  });
});
