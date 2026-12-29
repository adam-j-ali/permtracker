import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { N400LineTool } from "@/components/uscis/N400LineTool";
import { shiftMonth } from "@convex/lib/months";
import { packCountry, type N400Counts, type PackedQuarters } from "@/lib/n400Offices";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  usePathname: () => window.location.pathname,
  useRouter: () => ({ replace: vi.fn() }),
}));

const ENDS = ["2024-12-31", "2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"];
const quarters = (pending: number): PackedQuarters => ENDS.map(() => [300, 300, pending]);
const counts: N400Counts = {
  country: packCountry(Array.from({ length: 26 }, (_, i) => ({ month: shiftMonth("2024-10", i), received: 1_000, decided: 1_000, done: i < 16 ? 1 : 0 }))),
  ends: ENDS,
  offices: { ALL: quarters(1_000), DAL: quarters(1_300), MEM: quarters(800) },
};

describe("the N-400 estimate's address", () => {
  it("holds the two offices compared and never the reader's filing day", () => {
    window.history.replaceState(null, "", "/n400-by-field-office?office=dallas-texas&with=memphis-tennessee");
    const { container } = render(<N400LineTool counts={counts} follow={null} />);
    fireEvent.change(container.querySelector('input[type="date"]')!, { target: { value: "2026-07-16" } });
    expect(screen.getByText(/reaches the people who filed that day/)).toBeTruthy();
    expect(window.location.search).toBe("?office=dallas-texas&with=memphis-tennessee");
    expect([...document.querySelectorAll("a")].every((a) => !a.href.includes("2026-07-16"))).toBe(true);
  });
});
