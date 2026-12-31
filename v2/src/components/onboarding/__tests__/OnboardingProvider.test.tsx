import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";

import { TOUR_PHASES } from "@/lib/onboarding/constants";

const state = vi.hoisted(() => ({ profile: undefined as unknown, onboarding: null as unknown, pathname: "/dashboard", updateStep: vi.fn() }));

vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("@/lib/toast", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn() }));
vi.mock("@/lib/contexts/AuthContext", () => ({ useAuthContextOptional: () => null }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),

  useQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref);
    if (name === "onboarding:getOnboardingState") return state.onboarding;
    if (name === "users:currentUserProfile") return state.profile;
    throw new Error(`unexpected query ${name}`);
  },
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) =>
    getFunctionName(ref) === "onboarding:updateOnboardingStep" ? state.updateStep : vi.fn().mockResolvedValue(null),
}));

const { OnboardingProvider, useOnboarding } = await import("../OnboardingProvider");

function Probe() {
  const o = useOnboarding();
  return (
    <div>
      <p data-testid="side">{o.side ?? "unknown"}</p>
      <p data-testid="phases">{o.tourPhases ? o.tourPhases.map((p) => p.label).join(",") : "none"}</p>
      <p data-testid="phase">{o.tourPhase ?? "none"}</p>
      <p data-testid="setup">{o.showWizard ? "open" : "shut"}</p>
      <button type="button" onClick={o.advanceTourPhase}>
        advance
      </button>
    </div>
  );
}

const NEW = Date.parse("2026-12-08T23:27:00-05:00");
const MID_TOUR = {
  onboardingStep: "tour_pending",
  onboardingCompletedAt: NEW,
  onboardingChecklist: [],
  onboardingChecklistDismissed: false,
  termsAcceptedAt: NEW,
  fullName: null,
};

/**
 * The tour machinery serves both sides: the provider reads which side the account is on (sideOf) and runs that side's
 * phases, so a person waiting on their own case gets the tour of their green card home and a case manager keeps theirs.
 */
describe("OnboardingProvider's tour, by side", () => {
  beforeEach(() => {
    state.updateStep.mockReset();
    state.updateStep.mockResolvedValue(null);
    state.onboarding = MID_TOUR;
    state.pathname = "/dashboard";
  });

  it("leaves an unfinished tour for later when another page is opened, such as a case from an email", () => {
    state.profile = { _id: "p", jobTitle: "Immigration Attorney", createdAt: NEW, _creationTime: NEW };
    state.pathname = "/cases/abc";
    const tree = (
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>
    );
    const { rerender } = render(tree);
    expect(screen.getByTestId("phase")).toHaveTextContent("none");
    state.pathname = "/dashboard";
    rerender(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    expect(screen.getByTestId("phase")).toHaveTextContent("dashboard");
  });

  it("keeps setup off an invitation and the case it shares, and opens it on the next page", () => {
    state.onboarding = { ...MID_TOUR, onboardingStep: null, onboardingCompletedAt: null };
    state.profile = { _id: "p", jobTitle: "Immigration Attorney", createdAt: NEW, _creationTime: NEW };
    const at = (pathname: string) => {
      state.pathname = pathname;
      const { unmount } = render(
        <OnboardingProvider>
          <Probe />
        </OnboardingProvider>,
      );
      const setup = screen.getByTestId("setup").textContent;
      unmount();
      return setup;
    };
    expect(["/cases/team/accept", "/cases/shared/accept", "/cases/shared/abc"].map(at)).toEqual(["shut", "shut", "shut"]);
    expect(["/dashboard", "/cases", "/cases/abc"].map(at)).toEqual(["open", "open", "open"]);
  });

  it("runs the green card home's tour for a new account that skipped the role question, and ends it after its one part", async () => {
    state.profile = { _id: "p", jobTitle: undefined, createdAt: NEW, _creationTime: NEW };
    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    expect(screen.getByTestId("side")).toHaveTextContent("waiting");
    expect(screen.getByTestId("phases")).toHaveTextContent("Your journey");
    expect(screen.getByTestId("phase")).toHaveTextContent("dashboard");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "advance" }));
    });
    expect(state.updateStep).toHaveBeenCalledWith({ step: "tour_completed" });
    expect(screen.getByTestId("phase")).toHaveTextContent("none");
  });

  it("runs the case manager's tour for a role that files cases, and ends it after its one page", async () => {
    state.profile = { _id: "p", jobTitle: "Immigration Attorney", createdAt: NEW, _creationTime: NEW };
    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    expect(screen.getByTestId("side")).toHaveTextContent("managing");
    expect(screen.getByTestId("phases")).toHaveTextContent(TOUR_PHASES.map((p) => p.label).join(","));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "advance" }));
    });
    expect(state.updateStep).toHaveBeenCalledWith({ step: "tour_completed" });
    expect(screen.getByTestId("phase")).toHaveTextContent("none");
  });

  it("holds the tour back until it knows the side, so nobody starts on the other side's", () => {
    state.profile = undefined;
    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    expect(screen.getByTestId("side")).toHaveTextContent("unknown");
    expect(screen.getByTestId("phases")).toHaveTextContent("none");
  });
});
