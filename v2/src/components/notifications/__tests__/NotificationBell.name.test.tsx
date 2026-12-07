// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("convex/react", () => ({ useQuery: () => 2, useMutation: () => vi.fn() }));
vi.mock("@/lib/contexts/AuthContext", () => ({ useAuthContext: () => ({ isSigningOut: false }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import NotificationBell from "../NotificationBell";

describe("the notifications bell's name", () => {
  it("holds the badge's visible count as a word of its own (WCAG 2.5.3)", () => {
    render(<NotificationBell />);
    const name = screen.getByRole("button").getAttribute("aria-label") || "";
    expect(name.split(/\s+/)).toContain("2");
    expect(name).toMatch(/notification/i);
  });
});
