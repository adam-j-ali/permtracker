import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MonthEmpties } from "@/components/uscis/MonthEmpties";
import type { FormMonthLines } from "@/lib/monthLines";

const address = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(address.search),
}));

const lines: FormMonthLines = {
  form: "I-130",
  weeks: ["2026-12-06", "2026-12-13"],
  rows: [["2025-03", 1000, [350, 340]], ["2026-02", 1000, [510, 500]], ["2026-03", 1000, [630, 610]]],
};

describe("MonthEmpties", () => {
  beforeEach(() => {
    address.search = "";
  });

  it("opens on a month with both lines, and follows the month in the address", () => {
    const { unmount } = render(<MonthEmpties lines={lines} />);
    expect(screen.getByText(/^50 of 100 filed in February 2026/)).toBeInTheDocument();
    unmount();
    address.search = "filed=2026-03";
    render(<MonthEmpties lines={lines} />);
    expect(screen.getByText("61 of 100 filed in March 2026 are still waiting, 2 fewer than a week ago.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Filed in March 2025/ })).toBeInTheDocument();
  });

  it("waits for the page's own picker where there is one", () => {
    const { container } = render(<MonthEmpties lines={lines} picker={false} />);
    expect(container).toBeEmptyDOMElement();
  });
});
