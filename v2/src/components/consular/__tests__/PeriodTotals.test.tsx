import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import { PeriodCell, PeriodHead, PeriodPick } from "../PeriodTotals";

// Thirteen months, so the oldest falls outside the standing 12.
const months = ["2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09"];
const n = [1000, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 3, 4];

const draw = () =>
  render(
    <>
      <PeriodPick months={months} counts={[n]} />
      <p data-testid="head">
        <PeriodHead months={months} />
      </p>
      <p data-testid="cell">
        <PeriodCell months={months} n={n} />
      </p>
    </>,
  );

describe("a visa table's total column", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("opens on the newest 12 months", () => {
    draw();
    expect(screen.getByText("18 employment visas were issued from October 2025 to September 2026.")).toBeInTheDocument();
    expect(screen.getByTestId("head")).toHaveTextContent("12 months");
    expect(screen.getByTestId("cell")).toHaveTextContent("18");
  });

  it("counts the months the address holds", () => {
    window.history.replaceState(null, "", "/visa-issuances?time=3");
    draw();
    expect(screen.getByText("9 employment visas were issued from July 2026 to September 2026.")).toBeInTheDocument();
    expect(screen.getByTestId("head")).toHaveTextContent("3 months");
    expect(screen.getByTestId("cell")).toHaveTextContent("9");
  });
});
