// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test-utils/render-utils";
import {
  createMockDeadlineGroups,
  createEmptyDeadlineGroups,
  createMockDeadlineItem,
} from "../../../../test-utils/deadline-fixtures";

vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),

  useQuery: vi.fn(),
  useMutation: vi.fn(() => vi.fn()),
}));

import { useQuery } from "convex/react";
import { getFunctionName } from "convex/server";
import DeadlineHeroWidget, { deadlineAnswer, SAMPLE_ANSWER } from "../DeadlineHeroWidget";

describe("DeadlineHeroWidget", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders skeleton when data is loading", () => {
    vi.mocked(useQuery).mockReturnValue(undefined);
    const { container } = renderWithProviders(<DeadlineHeroWidget />);
    expect(container.querySelectorAll('[class*="h-"]').length).toBeGreaterThan(0);
  });

  describe("with data", () => {
    beforeEach(() => {
      vi.mocked(useQuery).mockImplementation(((fn: unknown) =>
        getFunctionName(fn as never) === "dashboard:getSummary" ? undefined : getFunctionName(fn as never) === "cases:list" ? [] : createMockDeadlineGroups()) as never);
    });

    it("renders the heading with its total, the four groups and a calendar link", () => {
      renderWithProviders(<DeadlineHeroWidget />);

      const heading = screen.getByRole("heading", { level: 2 });
      expect(heading).toHaveTextContent("Deadlines");
      expect(heading).toHaveTextContent("8");
      for (const group of ["Overdue", "This week", "This month", "Later"]) {
        expect(screen.getByRole("heading", { level: 3, name: new RegExp(`^${group}`) })).toBeInTheDocument();
      }
      expect(screen.getByRole("link", { name: "Calendar" })).toHaveAttribute("href", "/calendar");
    });

    it("leads with how many are late and how many are due this week", () => {
      renderWithProviders(<DeadlineHeroWidget />);
      expect(screen.getByText("2 deadlines are late and 3 more are due this week")).toBeInTheDocument();
    });

    it.each([
      [{ thisWeek: [] }, "2 deadlines are late, and the next is in 15 days"],
      [{ overdue: [] }, "3 deadlines this week, the first in 2 days"],
      [{ overdue: [], thisWeek: [createMockDeadlineItem({ daysUntil: 1 })] }, "1 deadline this week, tomorrow"],
      [{ overdue: [], thisWeek: [] }, "The next deadline is in 15 days"],
    ])("says the board in one line %#", (groups, words) => {
      expect(deadlineAnswer(createMockDeadlineGroups(groups), 5)).toBe(words);
    });

    it("counts a case's deadlines on one day once, in the total, the group and the line", () => {
      const missed = { caseId: "case_x" as never, dueDate: "2026-07-19", daysUntil: -160, urgency: "overdue" as const };
      const overdue = [createMockDeadlineItem({ ...missed, type: "pwd_expiration", label: "PWD expiration" }), createMockDeadlineItem({ ...missed, type: "recruitment_window_closes", label: "ETA 9089 filing window closes" })];
      vi.mocked(useQuery).mockImplementation(((fn: unknown) =>
        getFunctionName(fn as never) === "dashboard:getSummary" ? undefined : getFunctionName(fn as never) === "cases:list" ? [] : createMockDeadlineGroups({ overdue, thisWeek: [], thisMonth: [], later: [] })) as never);
      renderWithProviders(<DeadlineHeroWidget />);
      expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Deadlines1");
      expect(screen.getByText("1 deadline is late")).toBeInTheDocument();
      expect(screen.getAllByTestId("deadline-item")).toHaveLength(1);
    });
    it("flies a red strip across the top only while a deadline is late", () => {
      const { container } = renderWithProviders(<DeadlineHeroWidget />);
      expect(container.querySelector('[data-testid="deadlines-late-strip"]')).not.toBeNull();
    });
  });

  describe("empty state", () => {
    const summaryWith = (open: number) => ({
      pwd: { count: open },
      recruitment: { count: 0 },
      eta9089: { count: 0 },
      i140: { count: 0 },
      complete: { count: 0 },
      closed: { count: 3 },
      duplicates: { count: 0 },
    });
    function answer(summary: unknown, cases: unknown[] = []) {
      vi.mocked(useQuery).mockImplementation(((fn: unknown) =>
        getFunctionName(fn as never) === "dashboard:getSummary"
          ? summary
          : getFunctionName(fn as never) === "cases:list"
            ? cases
            : createEmptyDeadlineGroups()) as never);
    }

    it("asks an account with no cases to add one", () => {
      answer(summaryWith(0));
      renderWithProviders(<DeadlineHeroWidget />);
      expect(screen.getByText("Your first case fills this board")).toBeInTheDocument();
      expect(screen.getAllByRole("link", { name: "Add a case" })).toHaveLength(1);
      expect(screen.getByRole("heading", { name: "Deadlines" }).textContent).toBe("Deadlines");
    });

    it("says the dates belong to the sample while it's the account's only case", () => {
      answer(summaryWith(1), [{ isSample: true }]);
      renderWithProviders(<DeadlineHeroWidget />);
      expect(screen.getByText(SAMPLE_ANSWER)).toBeInTheDocument();
    });

    it("tells an account with open cases that nothing is due, not to add one", () => {
      answer(summaryWith(44));
      renderWithProviders(<DeadlineHeroWidget />);
      expect(screen.getByText(/^Nothing is due on your 44 open cases/)).toBeInTheDocument();
      expect(screen.queryByText(/add a case/i)).not.toBeInTheDocument();
    });

    it("keeps the four groups on the board when cases have nothing due, and no red strip", () => {
      answer(summaryWith(44));
      const { container } = renderWithProviders(<DeadlineHeroWidget />);
      for (const group of ["Overdue", "This week", "This month", "Later"]) {
        expect(screen.getByRole("heading", { level: 3, name: new RegExp(`^${group}`) })).toBeInTheDocument();
      }
      expect(container.querySelector('[data-testid="deadlines-late-strip"]')).toBeNull();
    });

    it("shows an account with no cases the four deadlines the app works out, and the way to add a case", () => {
      answer(summaryWith(0));
      renderWithProviders(<DeadlineHeroWidget />);
      const kinds = screen.getByRole("list", { name: "Deadlines worked out for each case" });
      expect(kinds.querySelectorAll("li")).toHaveLength(4);
      expect(kinds).toHaveTextContent(/wage determination/i);
      expect(kinds).toHaveTextContent(/recruitment/i);
      expect(kinds).toHaveTextContent(/ETA-9089/);
      expect(kinds).toHaveTextContent(/I-140/);
      expect(screen.getByRole("link", { name: "Add a case" })).toHaveAttribute("href", "/cases/new");
    });

    it("says nothing about cases while the summary loads", () => {
      answer(undefined);
      renderWithProviders(<DeadlineHeroWidget />);
      expect(screen.queryByText(/open cases/i)).not.toBeInTheDocument();
    });
  });
});
