import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";

// Our records and DOL's record are read over the network (src/lib/myCase/fillFromDol.ts): none here, at once.
vi.stubGlobal("fetch", async () => ({ ok: false, json: async () => ({}) }));

/**
 * Setup for someone waiting on their own green card, one question a screen: what they're waiting on, a number from
 * their case, then their own road before anything else is asked, then only what the road still lacks. Skipping always
 * reaches the tour's offer, and nothing leaves the app.
 */

const calls = vi.hoisted(() => ({
  add: vi.fn(),
  finish: vi.fn(),
  update: vi.fn(async () => null),
  setGoal: vi.fn(async () => ({ ok: true, message: "Saved." })),
  start: vi.fn(async () => ({ caseId: "road1" })),
  cases: { current: [] as Record<string, unknown>[] },
  openRoads: { current: undefined as undefined | Record<string, boolean> },
  profile: { current: undefined as undefined | { jobTitle?: string } },
  role: vi.fn(async () => null),
}));

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() }, updateToastAuthState: vi.fn() }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),
  useQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "cases:list") return calls.cases.current;
    if (name === "users:currentUserProfile") return calls.profile.current;
    if (name === "myRoad:openRoads") return calls.openRoads.current;
    return undefined;
  },
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "myRoad:add") return calls.add;
    if (name === "myRoad:start") return calls.start;
    if (name === "myRoad:setGoal") return calls.setGoal;
    if (name === "onboarding:updateOnboardingStep") return calls.finish;
    if (name === "cases:update") return calls.update;
    if (name === "onboarding:saveOnboardingRole") return calls.role;
    return async () => ({ ok: true, message: "Saved." });
  },
}));

const { WaitingSetup, WaitingDone } = await import("../WaitingSetup");

const ROAD = {
  _id: "road1",
  _creationTime: 1,
  ownRoad: true,
  caseBasis: "employment",
  caseStatus: "eta9089",
  caseNumber: "G-100-26104-000000",
  eta9089FilingDate: "2026-04-14",
};

beforeEach(() => {
  for (const f of [calls.add, calls.finish, calls.setGoal, calls.start, calls.update]) f.mockClear();
  calls.finish.mockResolvedValue(null);
  calls.cases.current = [];
  calls.profile.current = undefined;
  calls.role.mockClear();
  window.localStorage.clear();
});

describe("WaitingSetup: one question a screen", () => {
  it("asks what the person is waiting on first, under a bar that already says the account is made", async () => {
    render(<WaitingSetup />);
    expect(screen.getByRole("heading", { name: "What are you waiting on?" })).toBeInTheDocument();
    const bar = screen.getByRole("progressbar", { name: "Setup" });
    expect(Number(bar.getAttribute("aria-valuenow"))).toBeGreaterThan(0);
    expect(bar).toHaveAttribute("aria-valuetext", expect.stringMatching(/^Account made/));
    // One tap saves the goal and moves on to the number.
    fireEvent.click(screen.getByRole("button", { name: /A green card through a job/ }));
    await screen.findByRole("heading", { name: "Add a number from your case" });
    expect(calls.setGoal).toHaveBeenCalledWith({ goal: "perm" });
  });

  it("shows the green card roads first and keeps every other road one tap away, under Something else", async () => {
    calls.openRoads.current = { tps: true, daca: true, n400: true, o1: true, opt: true };
    try {
      render(<WaitingSetup />);
      expect(screen.queryByRole("button", { name: "Asylum" })).toBeNull();
      const more = screen.getByRole("button", { name: /Something else/ });
      expect(more).toHaveTextContent("Asylum, TPS, DACA, citizenship, O-1, OPT or H-1B");
      fireEvent.click(more);
      fireEvent.click(screen.getByRole("button", { name: "Asylum" }));
      await screen.findByRole("heading", { name: "Add a number from your case" });
      expect(calls.setGoal).toHaveBeenCalledWith({ goal: "asylum" });
    } finally {
      calls.openRoads.current = undefined;
    }
  });

  it("stays on the question and says why when the goal can't be saved", async () => {
    calls.setGoal.mockResolvedValueOnce({ ok: false, message: "Your road already has a step filled in, so its kind can't change." });
    render(<WaitingSetup />);
    const job = screen.getByRole("button", { name: /A green card through a job/ });
    fireEvent.click(job);
    await screen.findByText(/already has a step filled in/);
    expect(job).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("heading", { name: "What are you waiting on?" })).toBeInTheDocument();
  });

  it("shows the person their own road once the number is on it, before asking anything else", async () => {
    // Arrange: the goal is saved; the number lands and the road holds it
    calls.cases.current = [{ ...ROAD, caseNumber: undefined, eta9089FilingDate: undefined }];
    calls.add.mockImplementation(async () => {
      calls.cases.current = [ROAD];
      return { ok: true, message: "Added your PERM case to your road." };
    });
    const { rerender } = render(<WaitingSetup />);
    // Act
    fireEvent.change(screen.getByLabelText("Case or receipt number"), { target: { value: "G-100-26104-000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Add my case" }));
    await screen.findByText("Added your PERM case to your road.");
    rerender(<WaitingSetup />);
    // Assert
    expect(screen.getByRole("heading", { name: "You're at PERM" })).toBeInTheDocument();
    expect(calls.finish).not.toHaveBeenCalled();
    // Then only what the road lacks, each one optional.
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Optional")).toBeInTheDocument();
    expect(screen.getByLabelText("Which green card category are you in?")).toBeInTheDocument();
  });

  it("stays on the number and says why when it can't go on the road", async () => {
    calls.cases.current = [{ ...ROAD, caseNumber: undefined, eta9089FilingDate: undefined }];
    calls.add.mockResolvedValue({ ok: false, message: "That isn't a DOL case number." });
    render(<WaitingSetup />);
    fireEvent.change(screen.getByLabelText("Case or receipt number"), { target: { value: "hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Add my case" }));
    expect(await screen.findByText("That isn't a DOL case number.")).toBeInTheDocument();
    expect(calls.finish).not.toHaveBeenCalled();
  });

  it("goes on to the tour's offer when the number is skipped, without leaving the app", async () => {
    calls.cases.current = [{ ...ROAD, caseNumber: undefined, eta9089FilingDate: undefined }];
    render(<WaitingSetup />);
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    await waitFor(() => expect(calls.finish).toHaveBeenCalledWith({ step: "completion" }));
    expect(calls.add).not.toHaveBeenCalled();
  });

  it("promises emails on the last screen only once a case holds a number", () => {
    calls.cases.current = [{ ...ROAD, caseNumber: undefined }];
    const { unmount } = render(<WaitingDone onTakeTour={vi.fn()} onSkip={vi.fn()} />);
    expect(screen.getByText(/^Add a number from your case any time/)).toBeInTheDocument();
    unmount();
    calls.cases.current = [ROAD];
    render(<WaitingDone onTakeTour={vi.fn()} onSkip={vi.fn()} />);
    expect(screen.getByText(/^We'll email you when your case moves/)).toBeInTheDocument();
  });

  it("offers the case manager's setup only to an account with no role yet", async () => {
    calls.profile.current = { jobTitle: "Waiting on my own case" };
    const { unmount } = render(<WaitingSetup />);
    expect(screen.queryByRole("button", { name: "I manage cases for other people" })).toBeNull();
    unmount();
    calls.profile.current = {};
    render(<WaitingSetup />);
    fireEvent.click(screen.getByRole("button", { name: "I manage cases for other people" }));
    await waitFor(() => expect(calls.role).toHaveBeenCalledWith({ role: "Managing cases" }));
  });

  it("asks the filing day first when the person starts from their dates", async () => {
    calls.cases.current = [{ _id: "road1", _creationTime: 1, ownRoad: true, caseBasis: "family", caseStatus: "i130" }];
    render(<WaitingSetup />);
    fireEvent.click(screen.getByRole("button", { name: "Start from your dates" }));
    await waitFor(() => expect(calls.start).toHaveBeenCalled());
    expect(await screen.findByLabelText(/When was your .* filed\?/)).toHaveAttribute("type", "date");
  });

  it("starts on the number a lookup carried through sign-up, and drops it once it's on the road", async () => {
    window.history.replaceState(null, "", "/dashboard?road=IOE0000000011_I-485");
    calls.add.mockResolvedValue({ ok: true, message: "Added your I-485 receipt to your road." });
    try {
      render(<WaitingSetup />);
      expect(screen.getByRole("heading", { name: "Add the I-485 receipt you looked up" })).toBeInTheDocument();
      expect(screen.getByLabelText("Case or receipt number")).toHaveValue("IOE0000000011");
      fireEvent.click(screen.getByRole("button", { name: "Add my case" }));
      await waitFor(() => expect(calls.add).toHaveBeenCalledWith({ number: "IOE0000000011", form: "I-485" }));
      expect(window.location.search).toBe("");
    } finally {
      window.history.replaceState(null, "", "/");
      window.localStorage.clear();
    }
  });
});
