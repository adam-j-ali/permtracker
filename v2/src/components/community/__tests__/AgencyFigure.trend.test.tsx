import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// The components project mocks StepBothSources for the pages that hold it; this tests the card itself.
vi.unmock("@/components/community/StepBothSources");

import { AgencyFigure } from "../StepBothSources";

/** Every step's agency card shows the figure's recent history where its reader keeps one: in words, and as a line. */
const h = {
  value: "3.9 months",
  label: "USCIS's median for the I-140",
  note: "Half took less.",
  when: "Quarter ended June 30, 2026",
  href: "/uscis-processing-times/i-140",
  kind: "official" as const,
};

describe("a step's agency card", () => {
  it("says the trend in words and draws its line when the figure has a history", () => {
    const trend = { points: [8, 8, 7, 6, 6, 5, 5, 4, 4], goodWhen: "down" as const, per: "quarter" as const };
    const { container } = render(<AgencyFigure h={{ ...h, trend }} />);
    expect(screen.getByText("Down 50% from two years ago")).toBeInTheDocument();
    expect(container.querySelector("svg polyline")).not.toBeNull();
  });

  it("draws neither when it has none", () => {
    const { container } = render(<AgencyFigure h={h} />);
    expect(screen.queryByText(/ago$/)).toBeNull();
    expect(container.querySelector("svg polyline")).toBeNull();
  });
});
