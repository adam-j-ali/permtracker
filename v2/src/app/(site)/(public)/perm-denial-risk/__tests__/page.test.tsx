import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import Page from "../page";

vi.mock("@/lib/db/publicData", () => ({
  getDisclosureStats: async () => ({
    byState: [{ state: "CA", certified: 180, denied: 20 }],
    topOccupations: [{ code: "15-1252", title: "Software Developers", certified: 180, denied: 20 }],
    sourceFiles: [],
    risk: {
      baseline: { decided: 200, denied: 20, denialRate: 10 },
      byWage: [],
      byYear: [{ bucket: "2025", decided: 200, denied: 20, denialRate: 10 }],
      byFlag: [{ bucket: "layoff", decided: 100, denied: 15, denialRate: 15 }],
    },
  }),
  // Nothing stored yet: a load from before the fiscal years were kept.
  getDenialYears: async () => null,
  getCasesMeta: async () => null,
}));
vi.mock("@/lib/db/wageBands", () => ({ getWageDenialBands: async () => null, isMonotonic: () => true, peakBand: () => null }));
vi.mock("@/lib/db/pulse", () => ({ getObservedDays: async () => [] }));
vi.mock("@/lib/db/outcomeDays", () => ({ getOutcomeDays: async () => [] }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));

describe("the denial page with no fiscal years stored", () => {
  it("shows the pooled cuts and no year box", async () => {
    render(await Page());
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.getAllByText("Software Developers").length).toBeGreaterThan(0);
    expect(screen.queryByLabelText("Fiscal year")).toBeNull();
  });
});
