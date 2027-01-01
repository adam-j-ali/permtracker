import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const profile = vi.fn();

vi.mock("convex/react", () => ({
  useQuery: () => profile(),
  useMutation: () => vi.fn(),
}));
vi.mock("@/lib/contexts/AuthContext", () => ({ useAuthContext: () => ({ isSigningOut: false }) }));

import DeadlineEnforcementToggle from "../DeadlineEnforcementToggle";

beforeEach(() => profile.mockReset());

// Auto-close is the person's own setting, off unless they turn it on (owner, Dec 1 2026). Each state says what it does.
describe("DeadlineEnforcementToggle", () => {
  it("is off when the account never turned it on, and says an expired case will say it can be closed", () => {
    profile.mockReturnValue({ autoDeadlineEnforcementEnabled: false });
    render(<DeadlineEnforcementToggle />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText(/Off\. Cases stay open/)).toHaveTextContent(/says so, with a way to close the case/);
  });

  it("says when it checks once on: each morning and when the dashboard opens", () => {
    profile.mockReturnValue({ autoDeadlineEnforcementEnabled: true });
    render(<DeadlineEnforcementToggle />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/^On\./)).toHaveTextContent("each morning and when you open the dashboard");
  });
});
