import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";

/**
 * Setup's second step asks only what isn't known. The side comes from sign-up as the saved role: someone waiting on
 * their own green card goes to their own setup (WaitingSetup, tested on its own); someone managing cases is asked which
 * job, and may skip it; an account whose answer was lost is asked the two-way question here.
 */

const calls = vi.hoisted(() => ({
  saveRole: vi.fn(),
  profile: { current: undefined as undefined | null | { jobTitle?: string; _creationTime: number } },
}));

vi.mock("convex/react", () => ({
  useQuery: () => calls.profile.current,
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "onboarding:saveOnboardingRole") return calls.saveRole;
    throw new Error(`unexpected mutation ${name}`);
  },
}));
vi.mock("../WaitingSetup", () => ({ WaitingSetup: () => <h2>What are you waiting on?</h2> }));

const { RoleStep } = await import("../RoleStep");

const NOW = Date.parse("2026-12-09T06:00:00Z");

beforeEach(() => {
  calls.saveRole.mockReset();
  calls.saveRole.mockResolvedValue(null);
  calls.profile.current = { _creationTime: NOW };
});

describe("RoleStep", () => {
  it("takes someone waiting on their own case to their own setup, asking nothing here", () => {
    calls.profile.current = { jobTitle: "Waiting on my own case", _creationTime: NOW };
    const onNext = vi.fn();
    render(<RoleStep onNext={onNext} />);
    expect(screen.getByRole("heading", { name: "What are you waiting on?" })).toBeInTheDocument();
    expect(calls.saveRole).not.toHaveBeenCalled();
    expect(onNext).not.toHaveBeenCalled();
  });

  it("leads Other to the same setup", () => {
    calls.profile.current = { jobTitle: "Other", _creationTime: NOW };
    render(<RoleStep onNext={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "What are you waiting on?" })).toBeInTheDocument();
  });

  it("asks the two-way question when sign-up's answer was lost, and saves it", async () => {
    const onNext = vi.fn();
    render(<RoleStep onNext={onNext} />);
    expect(screen.getByRole("heading", { name: "Which one are you?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Pick which one you are first.")).toBeInTheDocument();
    expect(calls.saveRole).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: /Waiting on my own case/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(calls.saveRole).toHaveBeenCalledWith({ role: "Waiting on my own case" }));
    expect(onNext).not.toHaveBeenCalled();
  });

  it("asks a case manager only which job, never the waiting side's choices, and lets them go on without", async () => {
    calls.profile.current = { jobTitle: "Managing cases", _creationTime: NOW };
    const onNext = vi.fn();
    render(<RoleStep onNext={onNext} />);
    expect(screen.queryByRole("button", { name: /Waiting on my own case/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Other/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onNext).toHaveBeenCalled();
    expect(calls.saveRole).not.toHaveBeenCalled();
  });

  it.each(["Immigration Attorney", "Paralegal", "HR Professional", "Employer/Petitioner"])(
    "saves %s and goes on to the case manager's setup",
    async (role) => {
      calls.profile.current = { jobTitle: "Managing cases", _creationTime: NOW };
      const onNext = vi.fn();
      render(<RoleStep onNext={onNext} />);
      fireEvent.click(screen.getByRole("button", { name: new RegExp(role.replace("/", "\\/")) }));
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      await waitFor(() => expect(onNext).toHaveBeenCalled());
      expect(calls.saveRole).toHaveBeenCalledWith({ role });
    },
  );
});
