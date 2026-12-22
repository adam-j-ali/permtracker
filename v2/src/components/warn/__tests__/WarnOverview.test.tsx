import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import { WarnOverview } from "../WarnOverview";
import { packGroups, packNotices, unpackGroups, unpackNotices, type WarnGroup } from "@/lib/warnPack";
import type { WarnNotice } from "@/lib/db/warn";

const group = (month: string, company: string, notices: number, employees: number): WarnGroup => ({
  month,
  state: "NJ",
  slug: "example-co",
  company,
  notices,
  employees,
});

const groups = [group("2025-03", "Example Co", 2, 100), group("2026-11", "Example Company", 1, 40), group("2026-12", "Example Co", 1, 0)];
const draw = () => render(<WarnOverview groups={packGroups(groups)} tableHoldsAll thisMonth="2026-12" />);

describe("layoff notices over a span of months", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("opens on every matched notice", () => {
    draw();
    expect(screen.getByText("4 notices from sponsors held, naming 140 employees.")).toBeInTheDocument();
  });

  it("counts the months the address holds", () => {
    window.history.replaceState(null, "", "/layoffs?time=2");
    draw();
    expect(screen.getByText("2 notices from sponsors dated from November 2026 to December 2026, naming 40 employees.")).toBeInTheDocument();
  });

  it("writes a reader's pick into the address", () => {
    draw();
    fireEvent.change(screen.getByLabelText("Time frame"), { target: { value: "month" } });
    expect(window.location.search).toBe("?time=2026-12");
  });
});

describe("the packed layoff payloads", () => {
  it("names a sponsor by the spelling its notices use most, and keeps every count", () => {
    const back = unpackGroups(packGroups(groups));
    expect(back.map((g) => g.company)).toEqual(["Example Co", "Example Co", "Example Co"]);
    expect(back.map((g) => [g.month, g.state, g.notices, g.employees])).toEqual(groups.map((g) => [g.month, g.state, g.notices, g.employees]));
  });

  it("gives the table back every field it draws or downloads", () => {
    const notice: WarnNotice = {
      id: "a",
      state: "NJ",
      noticeDate: "2026-11",
      effectiveDate: null,
      company: "Example Co",
      kind: "layoff",
      employees: null,
      county: "Essex",
      industry: null,
      employerSlug: "example-co",
      sourceUrl: "https://example.org/warn",
      site: "1 Main St",
    };
    expect(unpackNotices(packNotices([notice, { ...notice, id: "b" }]))).toEqual([notice, { ...notice, id: "b" }]);
  });
});
