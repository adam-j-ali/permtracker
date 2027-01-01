import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PUBLIC_FIGURES_VERSION } from "@convex/lib/policyConsent";

const setCountCaseDates = vi.fn();
let counting: { on: boolean; facts: boolean; all?: boolean } | null | undefined = { on: false, facts: true };
vi.mock("convex/react", () => ({
  useQuery: () => counting,
  useMutation: () => setCountCaseDates,
}));
vi.mock("@/lib/contexts/AuthContext", () => ({ useAuthContext: () => ({ isSigningOut: false }) }));
const handleOperationError = vi.fn();
vi.mock("@/lib/errors", () => ({ handleOperationError: (...a: unknown[]) => handleOperationError(...a) }));

const { default: CountCasesToggle } = await import("../CountCasesToggle");

describe("CountCasesToggle", () => {
  beforeEach(() => {
    setCountCaseDates.mockReset();
    handleOperationError.mockReset();
  });

  it("is off unless the account switched it on, and says what's shared and what isn't", () => {
    counting = { on: false, facts: true };
    render(<CountCasesToggle />);
    const sw = screen.getByRole("switch", { name: "Count my cases in the public figures" });
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText(/No name, employer, job or case number is shared/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "How your cases are handled" })).toHaveAttribute("href", "/privacy#counted-cases");
  });

  it("saves the choice when switched", async () => {
    counting = { on: false, facts: true };
    setCountCaseDates.mockResolvedValue(null);
    render(<CountCasesToggle />);
    fireEvent.click(screen.getByRole("switch", { name: "Count my cases in the public figures" }));
    await waitFor(() => expect(setCountCaseDates).toHaveBeenCalledWith({ on: true, version: PUBLIC_FIGURES_VERSION }));
  });

  it("says only the dates count for an account that agreed to those alone, and adds the rest with one press", async () => {
    counting = { on: true, facts: true, all: false };
    setCountCaseDates.mockResolvedValue(null);
    const { rerender } = render(<CountCasesToggle />);
    const words = () => document.getElementById("count-cases-toggle-about")!.textContent;
    expect(words()).toMatch(/The days your steps were filed and decided/);
    expect(words()).not.toMatch(/country|office/);
    fireEvent.click(screen.getByRole("button", { name: "Count the country and office too" }));
    await waitFor(() => expect(setCountCaseDates).toHaveBeenCalledWith({ on: true, version: PUBLIC_FIGURES_VERSION }));
    counting = { on: true, facts: true, all: true };
    rerender(<CountCasesToggle />);
    expect(words()).toMatch(/country and office/);
    expect(screen.queryByRole("button", { name: "Count the country and office too" })).toBeNull();
  });

  it("shows on for an account that chose it, and says so when a save fails", async () => {
    counting = { on: true, facts: true };
    setCountCaseDates.mockRejectedValue(new Error("offline"));
    render(<CountCasesToggle />);
    const sw = screen.getByRole("switch", { name: "Count my cases in the public figures" });
    expect(sw).toHaveAttribute("aria-checked", "true");
    fireEvent.click(sw);
    await waitFor(() => expect(handleOperationError).toHaveBeenCalled());
  });
});
