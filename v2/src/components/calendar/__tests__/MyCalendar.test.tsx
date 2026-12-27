import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

import type { RoadWindow } from "@/lib/caseRoadView";

// The road's estimate is read from the server's figures (useRoadWindow); none unless a test sets one.
const estimate = vi.hoisted(() => ({ current: null as RoadWindow | null, byCase: {} as Record<string, RoadWindow> }));
vi.mock("@/components/cases/useRoadWindow", () => ({ useRoadWindow: (c: { _id: string }, enabled = true) => (enabled ? (estimate.byCase[c._id] ?? estimate.current) : null) }));

const { MyCalendar, googleCalendarHref } = await import("../MyCalendar");

const ROAD = {
  _id: "road",
  _creationTime: 1,
  caseBasis: "employment",
  ebCategory: "EB-3-professional",
  greenCardPath: "adjustment",
  i140ApprovalDate: "2026-05-01",
  i485FilingDate: "2026-06-01",
  i485InterviewDate: "2027-01-15",
};

describe("the waiting side's calendar", () => {
  it("puts what's coming up first, counted in days, with a link to add it to the person's own calendar", () => {
    render(<MyCalendar cases={[ROAD]} today="2026-12-09" onShowAll={() => {}} />);
    const coming = screen.getByRole("region", { name: "Coming up" });
    expect(within(coming).getByText("In 37 days")).toBeInTheDocument();
    expect(within(coming).getByText("January 15, 2027")).toBeInTheDocument();
    const link = within(coming).getByRole("link", { name: /Add to Google Calendar/ });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("href")).toContain("dates=20270115%2F20270116");
  });

  it("lists what already happened newest first, under one heading a year", () => {
    render(<MyCalendar cases={[ROAD]} today="2026-12-09" onShowAll={() => {}} />);
    const past = screen.getByRole("region", { name: "Already happened" });
    const years = within(past).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(years).toEqual(["2026"]);
  });

  it("shows when the step is likely decided as a window marked an estimate, never a day to add to a calendar", () => {
    // Arrange: a PERM at DOL, likely decided in a window that opens next week
    estimate.current = { step: "perm", from: "2026-12-18", to: "2027-02-09", source: "estimate" };
    const perm = { _id: "perm", _creationTime: 1, caseBasis: "employment", caseStatus: "eta9089", eta9089FilingDate: "2026-04-14" };
    try {
      // Act
      const { container } = render(<MyCalendar cases={[perm]} today="2026-12-09" onShowAll={() => {}} />);
      // Assert
      const card = container.querySelector("[data-likely-window]") as HTMLElement;
      expect(card).toHaveTextContent("PERM decision, likely");
      expect(card).toHaveTextContent("Dec 18, 2026 to Feb 9, 2027");
      expect(card).toHaveTextContent("An estimate, not a set day");
      expect(within(card).queryByRole("link", { name: /Add to Google Calendar/ })).toBeNull();
    } finally {
      estimate.current = null;
    }
  });

  it("puts a day already set above an estimate that ends later, and below one that ends sooner", () => {
    const perm = { _id: "perm", _creationTime: 2, ownCase: true, caseBasis: "employment", eta9089FilingDate: "2026-04-14" };
    const order = (to: string) => {
      estimate.byCase.perm = { step: "perm", from: "2026-12-10", to, source: "estimate" };
      const { container, unmount } = render(<MyCalendar cases={[ROAD, perm]} today="2026-12-09" onShowAll={() => {}} />);
      const items = [...container.querySelectorAll("section:first-of-type > ul > li")].map((li) => (li.hasAttribute("data-likely-window") ? "estimate" : "interview"));
      unmount();
      return items;
    };
    try {
      expect(order("2027-02-09")).toEqual(["interview", "estimate"]);
      expect(order("2027-01-10")).toEqual(["estimate", "interview"]);
    } finally {
      delete estimate.byCase.perm;
    }
  });

  it("keeps an estimate that has passed first while the case is still at that step, and drops it once it's past it", () => {
    // Arrange: a PERM most cases were past by last month, with an interview still ahead on another case
    estimate.byCase.perm = { step: "perm", from: "2026-08-01", to: "2026-11-09", source: "estimate" };
    const perm = { _id: "perm", _creationTime: 2, ownCase: true, caseBasis: "employment", caseStatus: "eta9089", eta9089FilingDate: "2026-04-14" };
    try {
      // Act
      const { container, unmount } = render(<MyCalendar cases={[ROAD, perm]} today="2026-12-09" onShowAll={() => {}} />);
      // Assert
      const first = container.querySelector("section:first-of-type > ul > li")!;
      expect(first).toHaveTextContent("PERM decision");
      expect(first).toHaveTextContent("PERM decision, was likely by Nov 9, 2026 Later than expected 30 days past the last likely day");
      expect(first).toHaveTextContent("Was likely Aug 1 to Nov 9, 2026");
      unmount();
      const after = render(<MyCalendar cases={[ROAD, { ...perm, caseStatus: "i140", eta9089CertificationDate: "2026-12-01" }]} today="2026-12-09" onShowAll={() => {}} />);
      expect(after.container.querySelector("[data-likely-window]")).toBeNull();
    } finally {
      delete estimate.byCase.perm;
    }
  });

  it("says two cases' estimate once when it's the same days, each case a link by its name", () => {
    const own = { _id: "own", _creationTime: 1, caseBasis: "employment", caseStatus: "i485", ebCategory: "EB-2", greenCardPath: "adjustment", i140ApprovalDate: "2026-01-14", i485FilingDate: "2026-03-02" };
    const spouse = { ...own, _id: "sp", _creationTime: 2, householdRole: "spouse", roadName: "Omar's card" };
    estimate.current = { step: "i485", from: "2027-01-09", to: "2027-05-09", source: "reported" };
    try {
      const { container } = render(<MyCalendar cases={[own, spouse]} today="2026-12-09" onShowAll={() => {}} />);
      const cards = container.querySelectorAll<HTMLElement>("[data-likely-window]");
      expect(cards).toHaveLength(1);
      expect(within(cards[0]!).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/cases/own", "/cases/sp"]);
      expect(within(cards[0]!).getByRole("link", { name: "Omar's card" })).toHaveAttribute("data-private");
    } finally {
      estimate.current = null;
    }
  });

  it("names each day's case when the account keeps more than one, and sends no asylum day to another calendar", () => {
    const child = { ...ROAD, _id: "child", _creationTime: 2, householdRole: "child", roadName: "Omar's card" };
    const asylum = { _id: "asylum", _creationTime: 3, ownCase: true, caseBasis: "asylum", i589FilingDate: "2026-07-28", asylumInterviewDate: "2027-02-01" };
    render(<MyCalendar cases={[ROAD, child, asylum]} today="2026-12-09" onShowAll={() => {}} />);
    const items = within(screen.getByRole("region", { name: "Coming up" })).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(within(items[1]!).getByText("Omar's card").closest("[data-private]")).not.toBeNull();
    expect(items[2]).toHaveTextContent("Your asylum case");
    // The way to the case, and nothing that hands the day to another calendar.
    expect(within(items[2]!).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/cases/asylum"]);
  });

  it("shows the nearest three estimates, each naming its case, and folds the rest", () => {
    const perm = (n: number) => ({ _id: `p${n}`, _creationTime: n, ownCase: true, caseBasis: "employment", roadName: `Road ${n}`, eta9089FilingDate: "2026-04-14" });
    for (const n of [1, 2, 3, 4]) estimate.byCase[`p${n}`] = { step: "perm", from: "2026-12-20", to: `2027-0${6 - n}-01`, source: "estimate" };
    try {
      const { container } = render(<MyCalendar cases={[1, 2, 3, 4].map(perm)} today="2026-12-09" onShowAll={() => {}} />);
      const fold = container.querySelector("details") as HTMLElement;
      const shown = [...container.querySelectorAll("[data-likely-window]")].filter((x) => !fold.contains(x));
      expect(shown.map((x) => /Road \d/.exec(x.textContent ?? "")?.[0])).toEqual(["Road 4", "Road 3", "Road 2"]);
      expect(within(fold).getByText("1 more estimate")).toBeInTheDocument();
      expect(fold).toHaveTextContent("Road 1");
    } finally {
      estimate.byCase = {};
    }
  });

  it("holds a long past to eight days until the rest is asked for, and folds back", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...ROAD, _id: `c${i}`, _creationTime: i, ownCase: true }));
    render(<MyCalendar cases={many} today="2026-12-09" onShowAll={() => {}} />);
    const past = screen.getByRole("region", { name: "Already happened" });
    expect(within(past).getAllByRole("listitem")).toHaveLength(8);
    fireEvent.click(within(past).getByRole("button", { name: "Show all 24 dates" }));
    expect(within(past).getAllByRole("listitem")).toHaveLength(24);
    fireEvent.click(within(past).getByRole("button", { name: "Show the newest 8" }));
    expect(within(past).getAllByRole("listitem")).toHaveLength(8);
  });

  it("builds an all-day event that ends the next day", () => {
    expect(googleCalendarHref({ words: "I-485: interview", date: "2026-12-31" })).toContain("dates=20261231%2F20270101");
  });
});
