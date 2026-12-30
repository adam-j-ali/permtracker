import { expect, it } from "vitest";

import { mixesKinds } from "@/lib/i485Kinds";

// Which months carry the note decides what a family or job filer is told about their own month.
it("marks I-485 months from the break on, and no other form or earlier month", () => {
  expect(mixesKinds("I-485", "2025-02")).toBe(false);
  expect(mixesKinds("I-485", "2025-03")).toBe(true);
  expect(mixesKinds("I-485")).toBe(true);
  expect(mixesKinds("I-130", "2025-03")).toBe(false);
});
