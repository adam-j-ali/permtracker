import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";

// Our records and DOL's record are read over the network (src/lib/myCase/fillFromDol.ts): none here, at once.
vi.stubGlobal("fetch", async () => ({ ok: false, json: async () => ({}) }));


/**
 * Setup's second step asks only what isn't known. The side comes from sign-up as the saved role: someone waiting on
 * their own green card goes straight to one box for any number from their case; someone managing cases is asked which
 * job, and may skip it; an account whose answer was lost is asked the two-way question here. Nothing leaves the app.
 */

const calls = vi.hoisted(() => ({
  push: vi.fn(),
  add: vi.fn(),
  finish: vi.fn(),
  saveRole: vi.fn(),
  setGoal: vi.fn(async () => ({ ok: true, message: "Saved." })),
  start: vi.fn(async () => ({ caseId: "road1" })),
  profile: { current: undefined as undefined | null | { jobTitle?: string; _creationTime: number } },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: calls.push }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() }, updateToastAuthState: vi.fn() }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),

  useQuery: () => calls.profile.current,
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "myRoad:add") return calls.add;
    if (name === "myRoad:start") return calls.start;
    if (name === "onboarding:updateOnboardingStep") return calls.finish;
    if (name === "onboarding:saveOnboardingRole") return calls.saveRole;
    // The fill from DOL's record saves through the case's own update (src/lib/myCase/fillFromDol.ts).
    if (name === "myRoad:setGoal") return calls.setGoal;
    if (name === "cases:update" || name === "myRoad:noteDolStatus") return async () => ({ ok: true, message: "Saved." });
    throw new Error(`unexpected mutation ${name}`);
  },
}));

const { RoleStep } = await import("../RoleStep");
const { OwnCaseStep } = await import("../OwnCaseStep");

const NOW = Date.parse("2026-12-09T06:00:00Z");

beforeEach(() => {
  for (const f of [calls.push, calls.add, calls.finish, calls.saveRole]) f.mockReset();
  calls.finish.mockResolvedValue(null);
  calls.saveRole.mockResolvedValue(null);
  calls.profile.current = { _creationTime: NOW };
});

describe("RoleStep", () => {
  it("takes someone waiting on their own case straight to adding it, asking nothing", () => {
    calls.profile.current = { jobTitle: "Waiting on my own case", _creationTime: NOW };
    const onNext = vi.fn();
    render(<RoleStep onNext={onNext} />);
    expect(screen.getByRole("heading", { name: "Add your case" })).toBeInTheDocument();
    expect(calls.saveRole).not.toHaveBeenCalled();
    expect(onNext).not.toHaveBeenCalled();
  });

  it("leads Other to the case box too", () => {
    calls.profile.current = { jobTitle: "Other", _creationTime: NOW };
    render(<RoleStep onNext={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Add your case" })).toBeInTheDocument();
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

describe("OwnCaseStep", () => {
  it("puts the number on the road, then goes on to the step that offers the tour, in the app", async () => {
    calls.add.mockResolvedValue({ ok: true, message: "Added your PERM case to your road." });
    render(<OwnCaseStep />);
    fireEvent.change(screen.getByLabelText("Case or receipt number"), { target: { value: " g-100-26010-550166 " } });
    fireEvent.click(screen.getByRole("button", { name: "Add my case" }));
    await waitFor(() => expect(calls.finish).toHaveBeenCalledWith({ step: "completion" }));
    expect(calls.add).toHaveBeenCalledWith({ number: "g-100-26010-550166" });
    expect(calls.push).not.toHaveBeenCalled();
  });

  it("stays on the step and says why when the number can't go on the road", async () => {
    calls.add.mockResolvedValue({ ok: false, message: "That isn't a DOL case number." });
    render(<OwnCaseStep />);
    fireEvent.change(screen.getByLabelText("Case or receipt number"), { target: { value: "hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Add my case" }));
    expect(await screen.findByText("That isn't a DOL case number.")).toBeInTheDocument();
    expect(calls.finish).not.toHaveBeenCalled();
  });

  it("skips to the step that offers the tour without leaving the app", async () => {
    render(<OwnCaseStep />);
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    await waitFor(() => expect(calls.finish).toHaveBeenCalledWith({ step: "completion" }));
    expect(calls.add).not.toHaveBeenCalled();
  });

  it("starts with the number a lookup carried through sign-up, and drops it once it's on the road", async () => {
    // Sign-up sent the new account to /dashboard?road=... (afterSignIn), where setup opens.
    window.history.replaceState(null, "", "/dashboard?road=IOE0000000011_I-485");
    calls.add.mockResolvedValue({ ok: true, message: "Added your I-485 receipt to your road." });
    try {
      const { container } = render(<OwnCaseStep />);
      expect(container.textContent).toContain("The I-485 receipt you looked up is in the box.");
      expect(screen.getByLabelText("Case or receipt number")).toHaveValue("IOE0000000011");
      fireEvent.click(screen.getByRole("button", { name: "Add my case" }));
      await waitFor(() => expect(calls.finish).toHaveBeenCalledWith({ step: "completion" }));
      // The form the lookup read goes with it, so setup asks nothing.
      expect(calls.add).toHaveBeenCalledWith({ number: "IOE0000000011", form: "I-485" });
      expect(window.location.search).toBe("");
    } finally {
      window.history.replaceState(null, "", "/");
      window.localStorage.clear();
    }
  });
});

describe("OwnCaseStep with no number to hand", () => {
  it("makes the road and finishes setup when the person starts from their dates", async () => {
    const { OwnCaseStep } = await import("../OwnCaseStep");
    render(<OwnCaseStep />);
    fireEvent.click(screen.getByRole("button", { name: "Start from your dates" }));
    await waitFor(() => expect(calls.start).toHaveBeenCalled());
    await waitFor(() => expect(calls.finish).toHaveBeenCalledWith({ step: "completion" }));
  });
});

describe("OwnCaseStep's goal: picked only once it's saved", () => {
  const firstGoal = () => screen.getAllByRole("button", { pressed: false })[0]!;

  it("marks the choice once the server saved it", async () => {
    calls.setGoal.mockResolvedValueOnce({ ok: true, message: "Saved." });
    render(<OwnCaseStep />);
    const button = firstGoal();
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute("aria-pressed")).toBe("true"));
  });

  it("leaves it unpicked and says why when the server declines", async () => {
    calls.setGoal.mockResolvedValueOnce({ ok: false, message: "Your road already has a step filled in, so its kind can't change." });
    render(<OwnCaseStep />);
    const button = firstGoal();
    fireEvent.click(button);
    await screen.findByText(/already has a step filled in/);
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("leaves it unpicked and says so when the save fails", async () => {
    calls.setGoal.mockRejectedValueOnce(new Error("offline"));
    render(<OwnCaseStep />);
    const button = firstGoal();
    fireEvent.click(button);
    await screen.findByText(/Couldn't save that choice/);
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });
});
