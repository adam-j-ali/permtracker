import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { getFunctionName } from "convex/server";

const state = vi.hoisted(() => ({ profile: undefined as unknown, cases: 1 }));

vi.mock("@/components/share/ShareMyCasesButton", () => ({ useCaseCards: () => [], ShareMyCasesButton: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn() }));
vi.mock("convex/react", () => ({
  useQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "users:currentUser") return { _id: "u", name: "Chrome Review", _creationTime: Date.now() };
    if (name === "users:currentUserProfile") return state.profile;
    if (name === "dashboard:getSummary") return { pwd: { count: state.cases }, closed: { count: 0 } };
    if (name === "deadlineEnforcement:isEnforcementEnabled") return false;
    if (name === "myRoad:openRoads") return { tps: false, daca: false, n400: false, o1: false, opt: false, i751: false, h4: false, k1: false };
    if (name === "i485jReceipts:isOpen") return false;
    throw new Error(`unexpected query ${name}`);
  },
  useMutation: () => vi.fn().mockResolvedValue(null),
}));

// Each part stands in as a marked box: this test is about which comes first.
const part = (name: string) => {
  const Part = () => <div data-part={name} />;
  Part.displayName = `Part(${name})`;
  return Part;
};
vi.mock("@/components/greenCard/YourGreenCardHome", () => ({ YourGreenCardHome: part("home") }));
// The waiting side's home names the goal around the green card home (WaitingHome): drawn here as the home part.
vi.mock("@/components/greenCard/WaitingHome", () => ({ WaitingHome: part("home") }));
vi.mock("@/components/dashboard/DeadlineHeroWidget", () => ({ default: part("deadlines") }));
vi.mock("@/components/dashboard/CountCasesAsk", () => ({ CountCasesAsk: part("countAsk") }));
vi.mock("@/components/dashboard/MyReceiptsWidget", () => ({ default: part("receipts") }));
vi.mock("@/components/dashboard/UscisUpdatesWidget", () => ({ default: () => null }));
vi.mock("@/components/dashboard/MyWatchesWidget", () => ({ default: part("watches") }));
vi.mock("@/components/cases/shared/SharedWithYouList", () => ({ SharedWithYouList: part("shared") }));
vi.mock("@/components/onboarding/OnboardingChecklist", () => ({ OnboardingChecklist: part("onboarding") }));
vi.mock("@/components/dashboard/SummaryTilesGrid", () => ({ default: part("summary") }));
vi.mock("@/components/dashboard/RecentActivityWidget", () => ({ default: part("activity") }));
vi.mock("@/components/dashboard/CarriedCaseCard", () => ({ CarriedCaseCard: () => null }));
vi.mock("@/components/cases/PastedReadsSaver", () => ({ PastedReadsSaver: () => null }));
vi.mock("@/components/cases/CaseCapNotice", () => ({ CaseCapNotice: () => null }));
vi.mock("@/components/dashboard/AutoClosureAlertBanner", () => ({ default: () => null }));

const { DashboardPageClient } = await import("../DashboardPageClient");

const parts = (root: HTMLElement) => Array.from(root.querySelectorAll("[data-part]")).map((el) => el.getAttribute("data-part"));

const DEC_8 = Date.parse("2026-12-08T23:27:00-05:00");
const SEP_20 = Date.parse("2026-09-20T12:00:00-04:00");

/**
 * Dec 8 2026: the Chrome Web Store reviewer's new account (userType "individual", as every account's is; no role, since
 * setup was skipped; only the sample case) opened on the case manager's deadlines and case counts. The side comes from
 * the role and the account's age (sideOf), and the dashboard waits for it rather than guess.
 */
describe("the dashboard's first part", () => {
  beforeEach(() => {
    state.cases = 1;
    state.profile = undefined;
  });

  it("is Your green card for a new account that skipped the role question", () => {
    state.profile = { _id: "p", userType: "individual", jobTitle: undefined, createdAt: DEC_8, _creationTime: DEC_8 };
    const { container } = render(<DashboardPageClient />);
    expect(parts(container)[0]).toBe("home");
  });

  it("is Your green card for an account waiting on its own case", () => {
    state.profile = { _id: "p", userType: "individual", jobTitle: "Waiting on my own case", createdAt: SEP_20, _creationTime: SEP_20 };
    const { container } = render(<DashboardPageClient />);
    expect(parts(container)[0]).toBe("home");
  });

  it("counts nothing for a case manager with no case, and leaves the one button to the deadlines panel", () => {
    state.profile = { _id: "p", userType: "individual", jobTitle: "Immigration Attorney", createdAt: DEC_8, _creationTime: DEC_8 };
    state.cases = 0;
    const { container, queryByRole } = render(<DashboardPageClient />);
    expect(parts(container)[0]).toBe("deadlines");
    expect(parts(container)).not.toContain("summary");
    expect(parts(container)).not.toContain("activity");
    expect(queryByRole("link", { name: "Add a case" })).toBeNull();
  });

  it("stays the deadlines for an attorney, however new the account", () => {
    state.profile = { _id: "p", userType: "individual", jobTitle: "Immigration Attorney", createdAt: DEC_8, _creationTime: DEC_8 };
    const { container } = render(<DashboardPageClient />);
    expect(parts(container)[0]).toBe("deadlines");
    expect(parts(container)).not.toContain("home");
  });

  it("stays the deadlines for an older account that never gave a role", () => {
    state.profile = { _id: "p", userType: "individual", jobTitle: undefined, createdAt: SEP_20, _creationTime: SEP_20 };
    const { container } = render(<DashboardPageClient />);
    expect(parts(container)[0]).toBe("deadlines");
  });

  it("draws no part while the profile loads, so neither side flashes before the other", () => {
    const { container } = render(<DashboardPageClient />);
    expect(parts(container)).toEqual([]);
  });
});
