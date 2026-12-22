import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CapExemptByYear } from "@/components/h1b/CapExemptByYear";
import type { CapExemptDoc } from "@/lib/capExempt";

vi.mock("@/hooks/useUrlSearchParams", () => ({
  useUrlSearchParams: () => new URLSearchParams(),
  patchAddress: vi.fn(),
}));

/** A doc built before the fiscal years were stored. */
const older: CapExemptDoc = {
  employers: 1,
  withLcas: 1,
  kinds: { "higher-ed": { employers: 1, lcas: 3 }, affiliated: { employers: 0, lcas: 0 }, research: { employers: 0, lcas: 0 } },
  lcas: 3,
  allLcas: 30,
  months: [],
  states: [],
  statesTotal: 0,
  top: [{ slug: "state-u", linked: true, name: "State University", kind: "higher-ed", state: "MI", requests: 2, lcas: 3, positions: 3, uscisNew: 0, uscisAppr: 0 }],
  asOf: { pwFrom: null, pwThrough: null, lcaFy: 2025, lcaThrough: "2025-09-30", uscisFy: 2025 },
};

describe("a doc with no fiscal years", () => {
  it("shows the newest year's list and no year box", () => {
    render(<CapExemptByYear doc={older} />);
    expect(screen.getByRole("link", { name: "State University" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Fiscal year")).toBeNull();
  });
});
