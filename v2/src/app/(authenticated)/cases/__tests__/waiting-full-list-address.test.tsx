// @vitest-environment jsdom
/**
 * On the waiting side, the full list of cases is its own address (?all=1): Back from a case opened there returns to it,
 * and the way back to the person's own cases is a navigation, not a switch in the page's memory (Dec 10 2026: every
 * way back from a case in the full list landed on their own cases).
 */
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "../../../../../test-utils/render-utils";

const state = { query: "" };
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/cases",
  useSearchParams: () => new URLSearchParams(state.query),
}));
vi.mock("@/components/onboarding/OnboardingProvider", () => ({ useOnboardingOptional: () => ({ side: "waiting" }) }));
vi.mock("@/components/cases/MyCasesList", () => ({
  MyCasesList: ({ onShowAll }: { onShowAll: () => void }) => (
    <button type="button" onClick={onShowAll}>
      See every case
    </button>
  ),
}));
const ROADS = [{ _id: "a", _creationTime: 1, caseType: "green-card", ownRoad: true }];
const PAGE = { cases: [], pagination: { currentPage: 1, totalPages: 1, totalCount: 0, pageSize: 12, totalUnfilteredCount: 1, truncated: false } };
vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    // The person's own cases for their view; the full list's page empty (its own tests cover it).
    useQuery: (fn: Parameters<typeof getFunctionName>[0]) => {
      const name = getFunctionName(fn);
      return name === "cases:list" ? ROADS : name === "cases:listFiltered" ? PAGE : undefined;
    },
    useMutation: () => vi.fn(),
    useConvex: () => ({}),
  };
});

const { CasesPageClient } = await import("../CasesPageClient");

afterEach(() => {
  cleanup();
  push.mockClear();
  state.query = "";
  window.sessionStorage.clear();
});

describe("the waiting side's full list of cases", () => {
  it("opens at its own address and remembers it for the case page's way back", () => {
    // Arrange
    renderWithProviders(<CasesPageClient />);
    // Act
    fireEvent.click(screen.getByRole("button", { name: "See every case" }));
    // Assert
    expect(push).toHaveBeenCalledWith("/cases?activeOnly=false&all=1", { scroll: false });
    expect(window.sessionStorage.getItem("pt:cases-view")).toBe("mine");
  });

  it("shows the full list at ?all=1, with the way back to the person's own cases", () => {
    state.query = "all=1";
    renderWithProviders(<CasesPageClient />);
    expect(screen.queryByRole("button", { name: "See every case" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Back to your cases/ }));
    expect(push).toHaveBeenCalledWith("/cases", { scroll: false });
    expect(window.sessionStorage.getItem("pt:cases-view")).toBe("all");
  });

  it("opens the full list for an address that asks for its export, and stays there once the panel's word is gone", () => {
    state.query = "open=export";
    const replace = vi.spyOn(window.history, "replaceState");
    window.history.pushState(null, "", "/cases?open=export");
    renderWithProviders(<CasesPageClient />);
    expect(screen.queryByRole("button", { name: "See every case" })).toBeNull();
    expect(replace.mock.calls.map((c) => c[2])).toContain("/cases?all=1");
    replace.mockRestore();
    window.history.pushState(null, "", "/");
  });
});
