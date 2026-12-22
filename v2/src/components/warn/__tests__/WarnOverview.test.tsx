import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import { WarnOverview } from "../WarnOverview";
import type { WarnNotice } from "@/lib/db/warn";

const notice = (id: string, noticeDate: string, employees: number | null): WarnNotice => ({
  id,
  state: "NJ",
  noticeDate,
  effectiveDate: null,
  company: "Example Co",
  kind: null,
  employees,
  county: null,
  industry: null,
  employerSlug: "example-co",
  sourceUrl: "",
  site: null,
});

// Two states print the month alone.
const rows = [notice("a", "2025-03-04", 100), notice("b", "2026-11", 40), notice("c", "2026-12-02", null)];

describe("layoff notices over a span of months", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("opens on every notice held", () => {
    render(<WarnOverview rows={rows} held={3} thisMonth="2026-12" />);
    expect(screen.getByText("3 notices from sponsors held, naming 140 employees.")).toBeInTheDocument();
  });

  it("counts the months the address holds, a month-only notice among them", () => {
    window.history.replaceState(null, "", "/layoffs?time=2");
    render(<WarnOverview rows={rows} held={3} thisMonth="2026-12" />);
    expect(screen.getByText("2 notices from sponsors dated from November 2026 to December 2026, naming 40 employees.")).toBeInTheDocument();
  });

  it("writes a reader's pick into the address", () => {
    render(<WarnOverview rows={rows} held={3} thisMonth="2026-12" />);
    fireEvent.change(screen.getByLabelText("Time frame"), { target: { value: "month" } });
    expect(window.location.search).toBe("?time=2026-12");
  });

  it("says how many of the notices it carries, and offers no month it holds part of", () => {
    window.history.replaceState(null, "", "/layoffs?time=all");
    const view = render(<WarnOverview rows={rows} held={9} thisMonth="2026-12" />);
    expect(screen.getByText("2 notices from sponsors dated from April 2025 to December 2026, naming 40 employees.")).toBeInTheDocument();
    view.unmount();
    window.history.replaceState(null, "", "/layoffs");
    render(<WarnOverview rows={rows} held={9} thisMonth="2026-12" />);
    expect(screen.getByText("The newest 3 of 9 notices from sponsors name 140 employees.")).toBeInTheDocument();
  });
});
