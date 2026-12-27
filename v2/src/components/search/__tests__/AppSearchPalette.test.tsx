// @vitest-environment jsdom
/**
 * The app's search box: your own cases first, then the app's pages, then the
 * public data, and nothing asked of the server for a one-letter query.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFunctionName } from "convex/server";

const useQuery = vi.fn();
/** The cases a firm shares with the account (clientCaseLinks.sharedDates), apart from the account's own. */
const shared = vi.fn((..._args: unknown[]): unknown => []);
vi.mock("convex/react", () => ({
  useQuery: (fn: never, ...args: unknown[]) => {
    const answer = getFunctionName(fn) === "clientCaseLinks:sharedDates" ? shared : useQuery;
    return answer(fn, ...args);
  },
}));

import { AppSearchPalette } from "../AppSearchPalette";
import { recordSearch } from "@/lib/search/recentSearches";

const CASES = {
  cases: [
    { _id: "c1", employerName: "Juniper Biologics", positionTitle: "Senior Statistician", beneficiaryIdentifier: "A. Lindqvist", progressStatus: "working" },
  ],
  pagination: { totalCount: 3 },
};

describe("AppSearchPalette", () => {
  beforeEach(() => {
    useQuery.mockReset();
    useQuery.mockReturnValue(undefined);
    shared.mockReset();
    shared.mockReturnValue([]);
  });

  it("asks nothing of the server until two letters are typed, and lists the app's pages", () => {
    render(<AppSearchPalette open onOpenChange={() => {}} />);
    expect(useQuery.mock.calls.every((c) => c[1] === "skip")).toBe(true);
    expect(shared.mock.calls.every((c) => c[1] === "skip")).toBe(true);
    expect(screen.getByText("Dashboard")).toBeInTheDocument();
    expect(screen.getByText("Add a case")).toBeInTheDocument();
  });

  it("shows the matching cases, a way to every match, and the public search", async () => {
    useQuery.mockReturnValue(CASES);
    const user = userEvent.setup();
    render(<AppSearchPalette open onOpenChange={() => {}} />);
    await user.type(screen.getByPlaceholderText(/case number/i), "juniper");

    const last = useQuery.mock.calls.at(-1);
    expect(last?.[1]).toMatchObject({ searchQuery: "juniper" });
    expect(screen.getByText("Juniper Biologics")).toBeInTheDocument();
    expect(screen.getByText("Senior Statistician, A. Lindqvist")).toBeInTheDocument();
    expect(screen.getByText(/Every match on the cases page \(3\)/)).toBeInTheDocument();
    expect(screen.getByText(/Every public filing for/)).toBeInTheDocument();
  });

  it("offers DOL's own status for a case number", async () => {
    useQuery.mockReturnValue({ cases: [], pagination: { totalCount: 0 } });
    const user = userEvent.setup();
    render(<AppSearchPalette open onOpenChange={() => {}} />);
    await user.type(screen.getByPlaceholderText(/case number/i), "G-100-26010-550166");
    expect(screen.getByText("None of your cases match.")).toBeInTheDocument();
    expect(screen.getByText("G-100-26010-550166").closest("[cmdk-item]")).toHaveTextContent("DOL's status for G-100-26010-550166");
  });

  it("finds a case a firm shares by its employer, who shares it or its number, and names nothing of it otherwise", async () => {
    useQuery.mockReturnValue({ cases: [], pagination: { totalCount: 0 } });
    shared.mockReturnValue([
      { linkId: "l1", title: "Harbor Analytics", sharedBy: "Dana Lee", case: { employerName: "Harbor Analytics", positionTitle: "Data Engineer", progressStatus: "filed", eta9089CaseNumber: "G-100-26010-550166" } },
    ]);
    const user = userEvent.setup();
    render(<AppSearchPalette open onOpenChange={() => {}} />);
    const box = screen.getByPlaceholderText(/case number/i);
    for (const q of ["harbor", "dana lee", "26010550166"]) {
      await user.clear(box);
      await user.type(box, q);
      expect(screen.getByRole("group", { name: "Cases shared with you" }), q).toHaveTextContent("Harbor Analytics Shared by Dana Lee");
      expect(screen.queryByText("None of your cases match."), q).toBeNull();
    }
    await user.clear(box);
    await user.type(box, "juniper");
    expect(screen.queryByText("Harbor Analytics")).toBeNull();
    expect(screen.getByText("None of your cases match.")).toBeInTheDocument();
  });

  // The privacy mask (src/lib/privacyMask.ts) blurs what carries data-private.
  it("marks the box, each case's names, a typed number and the recent searches for the privacy mask", async () => {
    // Arrange
    recordSearch({ label: "Juniper Biologics", href: "/cases?search=Juniper%20Biologics" });
    useQuery.mockReturnValue(CASES);
    const user = userEvent.setup();
    render(<AppSearchPalette open onOpenChange={() => {}} />);
    // Assert: the recent search, before anything is typed
    expect(screen.getByText("Juniper Biologics").closest("[data-private]")).not.toBeNull();
    // Act
    await user.type(screen.getByPlaceholderText(/case number/i), "juniper");
    // Assert: the box, the case's name and the line naming the person; the progress stays readable
    expect(screen.getByPlaceholderText(/case number/i)).toHaveAttribute("data-private");
    expect(screen.getByText("Juniper Biologics").closest("[data-private]")).not.toBeNull();
    expect(screen.getByText("Senior Statistician, A. Lindqvist").closest("[data-private]")).not.toBeNull();
    expect(screen.getByText("juniper").closest("[data-private]")).not.toBeNull();
    window.localStorage.clear();
  });
});
