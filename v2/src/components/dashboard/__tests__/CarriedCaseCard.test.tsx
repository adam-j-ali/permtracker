import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";

import { rememberCarried } from "@/lib/carriedCase";
import { calculatePWDExpiration } from "@/lib/perm";

const onboarding = vi.hoisted(() => ({ showWizard: false, side: "managing" }));
vi.mock("@/components/onboarding/OnboardingProvider", () => ({ useOnboardingOptional: () => onboarding }));

const convex = vi.hoisted(() => ({ cases: [] as object[], start: vi.fn(), update: vi.fn() }));
vi.mock("convex/react", () => ({
  useQuery: () => convex.cases,
  useMutation: (fn: never) => (getFunctionName(fn) === "myRoad:start" ? convex.start : convex.update),
}));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const { CarriedCaseCard } = await import("../CarriedCaseCard");

describe("the dashboard's card for dates from the deadline calculator", () => {
  beforeEach(() => {
    onboarding.showWizard = false;
    window.localStorage.clear();
  });
  afterEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("offers the stored dates as a case, and goes when dismissed", () => {
    rememberCarried({ pwd: "2026-01-15", first: "2026-02-01" });
    render(<CarriedCaseCard />);
    expect(screen.getByText(/^Wage determination January 15, 2026, first recruitment step February 1, 2026\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add as a case" })).toHaveAttribute(
      "href",
      "/cases/new?calc=2026-01-15_2026-02-01",
    );
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    });
    expect(screen.queryByText(/Your dates from the deadline calculator/)).toBeNull();
    expect(window.localStorage.getItem("pt:calculator-case")).toBeNull();
  });

  it("stays out of the way while the setup wizard takes the dates, and when there are none", () => {
    onboarding.showWizard = true;
    rememberCarried({ pwd: "2026-01-15" });
    const { unmount } = render(<CarriedCaseCard />);
    expect(screen.queryByText(/Your dates from the deadline calculator/)).toBeNull();
    unmount();
    onboarding.showWizard = false;
    window.localStorage.clear();
    render(<CarriedCaseCard />);
    expect(screen.queryByText(/Your dates from the deadline calculator/)).toBeNull();
  });
});

describe("the same card on the waiting side", () => {
  const DATES = { pwd: "2026-06-01", first: "2026-07-01", last: "2026-08-15" };
  const WAGE_DAYS = { pwdDeterminationDate: DATES.pwd, pwdExpirationDate: calculatePWDExpiration(DATES.pwd) };
  const road = (facts: object) => ({ _id: "road", _creationTime: 1, ownRoad: true, caseStatus: "pwd", ...facts });
  const put = async () => {
    rememberCarried(DATES);
    render(<CarriedCaseCard />);
    fireEvent.click(screen.getByRole("button", { name: "Put them on my case" }));
    await waitFor(() => expect(push.mock.calls.length > 0 || screen.getByRole("status").textContent !== "").toBe(true));
  };

  beforeEach(() => {
    onboarding.showWizard = false;
    onboarding.side = "waiting";
    convex.cases = [];
    convex.start.mockReset().mockResolvedValue({ caseId: "made" });
    convex.update.mockReset().mockResolvedValue(null);
    push.mockReset();
    window.localStorage.clear();
  });
  afterEach(() => {
    onboarding.side = "managing";
    window.localStorage.clear();
  });

  it("saves the wage determination on the person's own case and opens the guide with the rest named", async () => {
    convex.cases = [road({ pwdFilingDate: "2026-01-05" })];
    await put();
    expect(convex.start).not.toHaveBeenCalled();
    expect(convex.update).toHaveBeenCalledExactlyOnceWith({ id: "road", ...WAGE_DAYS });
    expect(push.mock.calls[0]![0]).toBe("/cases/road?guide=recruitment&at=job-order&calc=2026-06-01_2026-07-01_2026-08-15");
  });

  it("never writes over another determination day: the guide opens on it", async () => {
    convex.cases = [road({ pwdDeterminationDate: "2026-05-20", pwdExpirationDate: "2027-05-19" })];
    await put();
    expect(convex.update).not.toHaveBeenCalled();
    expect(push.mock.calls[0]![0]).toContain("at=wage-request");
  });

  it("leaves a case whose PERM is filed alone and starts one beside it", async () => {
    convex.cases = [road({ eta9089FilingDate: "2026-02-02" })];
    await put();
    expect(convex.start).toHaveBeenCalledWith({ whose: "own" });
    expect(convex.update).toHaveBeenCalledExactlyOnceWith({ id: "made", ...WAGE_DAYS });
  });

  it("says why when the dates have no place or the save is refused, and keeps them", async () => {
    convex.cases = [road({ caseBasis: "family" })];
    convex.start.mockResolvedValue({ caseId: "road" });
    await put();
    expect(screen.getByRole("status")).toHaveTextContent("no PERM step");
    expect(convex.update).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("pt:calculator-case")).not.toBeNull();
  });
});
