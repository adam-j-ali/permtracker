import { describe, expect, it } from "vitest";

import { readWindowDays } from "@/lib/db/publicData";

describe("how long a read of a source counts as recent", () => {
  it("lasts from one planned read to the next, so a source read on schedule is never called overdue", () => {
    expect(readWindowDays("Weekly")).toBeGreaterThan(7);
    expect(readWindowDays("Yearly")).toBeGreaterThan(31);
    expect(readWindowDays("Daily")).toBe(1);
  });
});
