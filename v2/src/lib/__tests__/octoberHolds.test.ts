import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { OCTOBER_HOLDS_DAY, SUSPENSION_FIRST_DAYS, suspensionCheckpoint } from "../octoberHolds";

/**
 * The 180-day mark under 20 CFR 656.31(b)(2): "No later than 180 days after the suspension began", DOL may resume
 * processing or extend the suspension. Counted from the October 8, 2026 holds, the guide and the under-review page
 * print the same day, so the two can't drift apart.
 */
describe("the October 8, 2026 holds and the 180-day mark", () => {
  it("counts 180 days from the day the holds began", () => {
    // Act
    const day = suspensionCheckpoint(OCTOBER_HOLDS_DAY);
    // Assert
    expect(OCTOBER_HOLDS_DAY).toBe("2026-10-08");
    expect(SUSPENSION_FIRST_DAYS).toBe(180);
    expect(day).toBe("Tuesday, April 6, 2027");
  });

  it("names a weekday that matches its date, across a month end and a year end", () => {
    expect(suspensionCheckpoint("2026-12-10")).toBe("Tuesday, June 8, 2027");
  });

  it("agrees with the guide for people whose employer was suspended", () => {
    // Arrange
    const guide = readFileSync(join(process.cwd(), "content/guides/employer-suspended-from-perm.mdx"), "utf8");
    // Assert
    expect(guide).toContain(`the 180th day is ${suspensionCheckpoint(OCTOBER_HOLDS_DAY)}`);
  });
});
