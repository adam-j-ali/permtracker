import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { carriedList } from "@/lib/import/carriedList";
import { calculatePWDExpiration } from "@/lib/perm";

/**
 * The case manager's cases in setup: pasted numbers first, each filled in from DOL's record, so the dashboard opens
 * full of their own cases; a case with no number yet is started by hand, folded under the paste. Its stage is never
 * asked for: cases.create works it out from the dates (a picked stage was ignored, Oct 19 2026). A new account that
 * came from the deadline calculator opens the by-hand form and saves the case with its dates.
 */

const calls = vi.hoisted(() => ({ create: vi.fn(), complete: vi.fn(), info: vi.fn() }));

vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),
  // The numbers already held (cases.numbersHeld): none.
  useQuery: () => [],
  useMutation: () => calls.create,
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() }, updateToastAuthState: vi.fn() }));
vi.mock("../../OnboardingProvider", () => ({
  useOnboarding: () => ({
    setOnboardingCaseId: vi.fn(),
    setOnboardingCaseInfo: calls.info,
    completeChecklistItem: calls.complete,
  }),
}));

const { CreateCaseStep } = await import("../CreateCaseStep");

function openByHand() {
  fireEvent.click(screen.getByRole("button", { name: /Start a case by hand/ }));
}

function fill() {
  fireEvent.change(screen.getByLabelText(/Employer name/), { target: { value: "Acme" } });
  fireEvent.change(screen.getByLabelText(/Position title/), { target: { value: "Engineer" } });
  fireEvent.click(screen.getByRole("button", { name: "Create case" }));
}

describe("CreateCaseStep", () => {
  beforeEach(() => {
    calls.create.mockReset().mockResolvedValue("case-1");
    calls.complete.mockReset().mockResolvedValue(null);
    calls.info.mockReset();
    window.localStorage.clear();
  });
  afterEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("saves the first case with the calculator's dates and forgets them after", async () => {
    window.history.replaceState(null, "", "/dashboard?calc=2026-01-15_2026-02-01_2026-03-10");
    const onNext = vi.fn();
    render(<CreateCaseStep onNext={onNext} />);
    expect(screen.getByText(/From the deadline calculator: wage determination January 15, 2026/)).toBeInTheDocument();
    fill();
    await waitFor(() => expect(onNext).toHaveBeenCalled());
    expect(calls.create).toHaveBeenCalledWith(
      expect.objectContaining({
        employerName: "Acme",
        pwdDeterminationDate: "2026-01-15",
        pwdExpirationDate: calculatePWDExpiration("2026-01-15"),
        recruitmentNotes: expect.stringMatching(/first recruitment step February 1, 2026, last March 10, 2026/),
      }),
    );
    expect(window.location.search).toBe("");
  });

  it("leads with the paste, adds each number's case from DOL's record, then goes on", async () => {
    // Arrange: DOL's record for the one number
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      json: async () => ({ record: { caseNumber: "G-100-26104-425560", employer: "Northwind Analytics", title: "Data Engineer", filed: "2026-04-14" }, fromDol: true }),
    }));
    const onNext = vi.fn();
    try {
      render(<CreateCaseStep onNext={onNext} />);
      // The by-hand form waits, folded, under the paste.
      expect(screen.getByRole("button", { name: /Start a case by hand/ })).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("button", { name: "Create case" })).toBeNull();
      // Act
      fireEvent.change(screen.getByLabelText("Case numbers"), { target: { value: "G-100-26104-425560" } });
      fireEvent.click(screen.getByRole("button", { name: "Read DOL's records" }));
      fireEvent.click(await screen.findByRole("button", { name: "Add 1 case" }));
      // Assert
      await waitFor(() => expect(onNext).toHaveBeenCalled());
      expect(calls.create).toHaveBeenCalledWith(
        expect.objectContaining({ employerName: "Northwind Analytics", caseNumber: "G-100-26104-425560", eta9089FilingDate: "2026-04-14" }),
      );
      expect(calls.info).toHaveBeenCalledWith(expect.objectContaining({ count: 1 }));
      expect(calls.complete).toHaveBeenCalledWith("create_case");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("offers another number or a case by hand when DOL lists none of them", async () => {
    vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => ({ record: { caseNumber: "G-100-26104-425560" }, fromDol: false }) }));
    try {
      render(<CreateCaseStep onNext={vi.fn()} />);
      fireEvent.change(screen.getByLabelText("Case numbers"), { target: { value: "G-100-26104-425560" } });
      fireEvent.click(screen.getByRole("button", { name: "Read DOL's records" }));
      expect(await screen.findByRole("button", { name: "Change the numbers" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Start a case by hand instead" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Add \d/ })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("offers the list checked on the attorney page, sends nothing until Add is pressed, and drops it once added", async () => {
    calls.create.mockResolvedValue({ importedCount: 2 });
    const row = (n: number) => ({ employerName: "Acme", beneficiaryIdentifier: "[NEEDS ENTRY]", positionTitle: `Engineer ${n}` });
    carriedList.put({ valid: [row(1), row(2)], duplicates: [], errors: [], warnings: [], filledExpirations: [] } as never);
    const onNext = vi.fn();
    render(<CreateCaseStep onNext={onNext} />);
    expect(screen.queryByRole("button", { name: "Read DOL's records" })).toBeNull();
    expect(calls.create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Add 2 cases" }));
    await waitFor(() => expect(onNext).toHaveBeenCalled());
    expect(calls.create.mock.calls[0]![0].cases.map((c: { positionTitle: string }) => c.positionTitle)).toEqual(["Engineer 1", "Engineer 2"]);
    expect(calls.info).toHaveBeenCalledWith(expect.objectContaining({ count: 2, ownList: true }));
    expect(carriedList.read()).toBeNull();
  });

  it("goes on with nothing added when skipped", () => {
    const onNext = vi.fn();
    render(<CreateCaseStep onNext={onNext} />);
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(onNext).toHaveBeenCalled();
    expect(calls.create).not.toHaveBeenCalled();
  });

  it("asks for no stage and adds no dates without them", async () => {
    const onNext = vi.fn();
    render(<CreateCaseStep onNext={onNext} />);
    openByHand();
    expect(screen.queryByText("Current PERM stage")).toBeNull();
    expect(screen.getByText(/stage follows its dates/)).toBeInTheDocument();
    fill();
    await waitFor(() => expect(onNext).toHaveBeenCalled());
    const args = calls.create.mock.calls[0]![0];
    expect(args).not.toHaveProperty("pwdDeterminationDate");
    // No stage set by hand: the server works it out from the dates.
    expect(args).not.toHaveProperty("progressStatusOverride");
  });

  it("creates a case with neither the employer nor the job title", async () => {
    const onNext = vi.fn();
    render(<CreateCaseStep onNext={onNext} />);
    openByHand();
    fireEvent.click(screen.getByRole("button", { name: "Create case" }));
    await waitFor(() => expect(onNext).toHaveBeenCalled());
    const args = calls.create.mock.calls[0]![0];
    expect(args.employerName).toBeUndefined();
    expect(args.positionTitle).toBeUndefined();
  });
});
