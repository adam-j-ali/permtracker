import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/uscisMonthShare", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/uscisMonthShare")>()),
  formMonthRow: (_doc: unknown, _form: string, month: string) =>
    month === "2025-10" ? { month, counted: 100, approved: 0.41, open: 0.58, closed: 0.01, withdrawn: 0, full: false } : null,
}));

import { monthRowLine } from "../SampleMonthProgress";

/** A shared link names a month the page may no longer list: its figures are still said. */
describe("monthRowLine", () => {
  const doc = { as_of: "2026-12-24" } as never;

  it("says a month older than the listed rows", () => {
    expect(monthRowLine(doc, "I-130", "2025-10")).toMatch(/^October 2025: 41% approved and 58% still open, of 100 I-130s with IOE numbers we checked, as of /);
  });

  it("says nothing for a month the sample holds no figure for", () => {
    expect(monthRowLine(doc, "I-130", "2019-01")).toBeNull();
  });
});
