import { describe, expect, it } from "vitest";

import { nextAfter, type NextStatusesDoc } from "@/lib/uscisNext";

// Every form's pooled moves out of "Case Was Received" exist, so an I-485J would otherwise get them as its own future.
const doc: NextStatusesDoc = {
  as_of: "2026-12-13",
  from: "2026-09-15",
  days: 89,
  window: 90,
  floor: 30,
  entries: [
    {
      form: null,
      status: "Case Was Received",
      moves: 500,
      timed: 400,
      next: [{ status: "Case Was Approved", n: 300, timed: 250, median: 60 } as never],
    },
  ],
};

describe("what usually comes next, for a receipt USCIS's page never moves", () => {
  it("gives an I-485J nothing, while an I-485 still gets the pooled figures", () => {
    expect(nextAfter(doc, "I-485J", "Case Was Received")).toBeNull();
    expect(nextAfter(doc, "I-485", "Case Was Received")?.pooled).toBe(true);
  });
});
