/** The screen after a password reset: silence means there was nothing to turn off, so a read that failed has to say so. */
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let read: { status: string; data?: unknown } = { status: "pending" };
vi.mock("convex/react", () => ({ useConvexAuth: () => ({ isAuthenticated: true }), useQuery_experimental: () => read }));

import { AfterReset } from "../AfterReset";

const NOT_READ = /couldn't check what a new password leaves on/;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("after a reset", () => {
  it("goes straight on only when the account was read and nothing is left on", () => {
    read = { status: "success", data: { on: [], shared: [], moreShared: 0 } };
    const onward = vi.fn();
    render(<AfterReset onward={onward} />);
    expect(onward).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an error", { status: "error" }],
    ["no account", { status: "success", data: null }],
  ])("says it couldn't check after %s, and waits for the person", (_, state) => {
    read = state;
    const onward = vi.fn();
    render(<AfterReset onward={onward} />);
    expect(screen.getByText(NOT_READ)).toBeInTheDocument();
    expect(onward).not.toHaveBeenCalled();
  });

  it("says it couldn't check when the answer never comes", () => {
    read = { status: "pending" };
    const onward = vi.fn();
    render(<AfterReset onward={onward} />);
    expect(screen.queryByText(NOT_READ)).toBeNull();
    act(() => vi.advanceTimersByTime(6_000));
    expect(screen.getByText(NOT_READ)).toBeInTheDocument();
    expect(onward).not.toHaveBeenCalled();
  });

  it("names what's on and each shared case, with the way to each", () => {
    read = { status: "success", data: { on: ["googleCalendar"], shared: [{ caseId: "c1", title: "Example Widgets" }], moreShared: 2 } };
    render(<AfterReset onward={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Google Calendar" })).toHaveAttribute("href", "/settings?tab=calendar-sync");
    expect(screen.getByRole("link", { name: "Example Widgets" })).toHaveAttribute("href", "/cases/c1");
    expect(screen.getByRole("link", { name: "2 more in your cases" })).toHaveAttribute("href", "/cases");
  });
});
