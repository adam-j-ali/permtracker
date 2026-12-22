import { describe, expect, it } from "vitest";

import { countOutcomes } from "@/lib/newestDays";

describe("countOutcomes", () => {
  it("counts each outcome once and never an evidence request", () => {
    const rows = ["approved", "approved", "denied", "revoked", "rejected", "withdrawn", "closed", "rfe"].map((grp) => ({ grp }));
    expect(countOutcomes(rows)).toEqual({ good: 2, bad: 3, other: 2 });
  });
});
