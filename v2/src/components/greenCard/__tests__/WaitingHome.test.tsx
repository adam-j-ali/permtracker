/**
 * The waiting side's home is named for what the person is working toward, and their own H-1B is its own card, never a
 * green card step.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const state: { cases: unknown[]; mine: unknown } = { cases: [], mine: { receipts: [], followed: [] } };
vi.mock("@/components/share/ShareMyCasesButton", () => ({ useCaseCards: () => [], ShareMyCasesButton: () => null }));
vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  // The profile (RoadAsk reads it) is null here; every other query is the cases.
  return {
    useQuery: (q: Parameters<typeof getFunctionName>[0]) => {
      const name = getFunctionName(q);
      return name === "users:currentUserProfile" ? null : name === "caseReceipts:mine" ? state.mine : state.cases;
    },
    useMutation: () => vi.fn(),
  };
});
vi.mock("../YourGreenCardHome", () => ({
  YourGreenCardHome: ({ headingAs }: { headingAs: string }) => <div data-testid="gc-home" data-heading={headingAs} />,
}));

const { WaitingHome } = await import("../WaitingHome");

const VISA = {
  _id: "v1",
  ownVisa: true,
  caseType: "h1b",
  lcaCaseNumber: "I-200-26212-123456",
  lcaCertificationDate: "2026-03-01",
  h1bReceiptNumber: "EAC5590000001",
  h1bFilingDate: "2026-04-01",
  h1bFirstStatusDate: "2025-10-01",
};
const ROAD = { _id: "r1", ownRoad: true, caseNumber: "G-100-26212-140019" };

describe("the waiting side's home: Your journey, as the menu names it", () => {
  it("puts the green card home under Your journey, with no H-1B", () => {
    state.cases = [ROAD];
    render(<WaitingHome />);
    expect(screen.getByRole("heading", { level: 1, name: "Your journey" })).toBeInTheDocument();
    expect(screen.getByTestId("gc-home")).toHaveAttribute("data-heading", "h2");
  });

  it("shows what the person follows when they follow receipts but have no road (Dec 10 2026: two follows were invisible)", () => {
    // Arrange: no case saved, two receipts followed from the case status page
    state.cases = [];
    state.mine = { receipts: [], followed: [{ receipt: "IOE0000000001", watch: "on" }, { receipt: "IOE0000000002", watch: "on" }] };
    // Act
    render(<WaitingHome />);
    // Assert
    expect(screen.getByTestId("gc-home")).toBeInTheDocument();
    state.mine = { receipts: [], followed: [] };
  });

  it("asks for a case number when nothing is saved yet", () => {
    state.cases = [];
    render(<WaitingHome />);
    expect(screen.getByRole("heading", { level: 1, name: "Your journey" })).toBeInTheDocument();
    expect(screen.getByText("Add a case number and your road fills in.")).toBeInTheDocument();
  });

  it("shows the H-1B under Your journey with only an H-1B: its steps, its numbers and the six-year limit", () => {
    state.cases = [VISA];
    render(<WaitingHome />);
    expect(screen.getByRole("heading", { level: 1, name: "Your journey" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Your H-1B" })).toBeInTheDocument();
    expect(screen.queryByTestId("gc-home")).not.toBeInTheDocument();
    expect(screen.getByText("Certified March 1, 2026")).toBeInTheDocument();
    expect(screen.getByText("The six-year limit ends September 30, 2031")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "EAC5590000001" })).toHaveAttribute("href", "/uscis-case-status?receipt=EAC5590000001");
  });

  it("is Your journey with both, the H-1B first and the green card under it", () => {
    state.cases = [VISA, ROAD];
    render(<WaitingHome />);
    expect(screen.getByRole("heading", { level: 1, name: "Your journey" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Your H-1B" })).toBeInTheDocument();
    expect(screen.getByTestId("gc-home")).toHaveAttribute("data-heading", "h2");
  });
});
