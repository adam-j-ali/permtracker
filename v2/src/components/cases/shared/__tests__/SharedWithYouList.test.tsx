/**
 * "Cases shared with you": each case another account shared with this one opens read-only at its link's page, says
 * who shared it and where DOL has it, and nothing shows when nothing is shared.
 */
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@convex/_generated/dataModel";

const state = vi.hoisted(() => ({ items: undefined as unknown }));
vi.mock("convex/react", () => ({ useQuery: () => state.items }));
vi.mock("@convex/_generated/api", () => ({ api: { clientCaseLinks: { sharedWithMe: "clientCaseLinks:sharedWithMe" } } }));

const { SharedWithYouList } = await import("../SharedWithYouList");

const item = {
  linkId: "link1" as Id<"clientCaseLinks">,
  title: "ACME Robotics",
  positionTitle: "Robotics Engineer",
  caseStatus: "eta9089",
  liveStatus: "ANALYST REVIEW",
  sharedBy: "Jordan Lee",
  acceptedAt: 1,
};

describe("cases shared with you", () => {
  afterEach(() => {
    state.items = undefined;
  });

  it("lists each case, opening read-only at its link's page", () => {
    state.items = [item];
    render(<SharedWithYouList />);
    expect(screen.getByRole("heading", { name: /cases shared with you/i })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /ACME Robotics/ });
    expect(link).toHaveAttribute("href", "/cases/shared/link1");
    expect(link).toHaveTextContent("Robotics Engineer. Shared by Jordan Lee. Read-only.");
  });

  it("shows nothing while it loads or when nothing is shared", () => {
    const { container, rerender } = render(<SharedWithYouList />);
    expect(container).toBeEmptyDOMElement();
    state.items = [];
    rerender(<SharedWithYouList />);
    expect(container).toBeEmptyDOMElement();
  });
});
