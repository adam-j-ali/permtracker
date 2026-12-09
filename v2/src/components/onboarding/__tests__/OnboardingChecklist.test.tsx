import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";

import { CHECKLIST_ITEMS } from "@/lib/onboarding/constants";

const state = vi.hoisted(() => ({
  side: "waiting" as "waiting" | "managing" | null,
  completed: [] as string[],
  answers: new Map<string, unknown>(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../OnboardingProvider", () => ({
  useOnboarding: () => ({
    side: state.side,
    completedChecklistItems: state.completed,
    isChecklistDismissed: false,
    dismissChecklist: vi.fn(),
  }),
}));
vi.mock("convex/react", () => ({
  useQuery: (ref: Parameters<typeof getFunctionName>[0]) => state.answers.get(getFunctionName(ref)),
}));

const { OnboardingChecklist } = await import("../OnboardingChecklist");

const NOTHING = { verified: true, canWatch: true, email: null, receipts: [], followed: [] };
const NO_ALERTS = { caseAlerts: [], uscisAlerts: [], queueAlerts: [], bulletinAlerts: [], employerAlerts: [], blockAlerts: [] };
const SAMPLE = { _id: "s", isSample: true, caseStatus: "recruitment" };

/**
 * "Getting started" for each side. The case manager's list (create a case, add its dates, the calendar) is wrong for a
 * person waiting on their own green card, so their list is the three things that make the home theirs, each ticked by
 * what the account holds, never by a click on the list.
 */
describe("OnboardingChecklist", () => {
  beforeEach(() => {
    state.side = "waiting";
    state.completed = [];
    state.answers.clear();
    state.answers.set("cases:list", [SAMPLE]);
    state.answers.set("caseReceipts:mine", NOTHING);
    state.answers.set("emailPrefs:mine", { ...NO_ALERTS });
  });

  it("gives the waiting side its own three steps, each a link to where it's done", () => {
    render(<OnboardingChecklist />);
    const list = screen.getByRole("region", { name: "Getting started" });
    expect(within(list).getByRole("link", { name: /Add your USCIS receipt/ })).toHaveAttribute("href", "/dashboard#add-receipt");
    expect(within(list).getByRole("link", { name: /Add your PERM case/ })).toHaveAttribute("href", "/dashboard#add-receipt");
    expect(within(list).getByRole("link", { name: /Turn on alerts/ })).toHaveAttribute("href", "/settings#notifications");
    expect(within(list).getByText("0/3 complete")).toBeInTheDocument();
    expect(within(list).queryByText(/deadline calendar|Create your first case/i)).not.toBeInTheDocument();
  });

  it("ticks each step from what the account holds: a receipt followed, a case of its own (never the sample), an alert on", () => {
    state.answers.set("caseReceipts:mine", { ...NOTHING, followed: [{ receipt: "IOE0000000001", watch: null }] });
    state.answers.set("cases:list", [SAMPLE, { _id: "c", caseStatus: "perm", caseNumber: "G-100-26059-671463" }]);
    state.answers.set("emailPrefs:mine", { ...NO_ALERTS, uscisAlerts: [{ receipt: "IOE0000000001", confirmed: true, active: true }] });
    render(<OnboardingChecklist />);
    expect(screen.getByText("3/3 complete")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Add your USCIS receipt/ })).not.toBeInTheDocument();
  });

  // Found on the dev server (Dec 9 2026): a backend a release behind answers without `followed`, and the read took
  // the whole dashboard down. It reads the list as the green card home does.
  it("still draws when the receipts answer comes from a backend a release behind, without its followed list", () => {
    state.answers.set("caseReceipts:mine", { verified: true, canWatch: true, email: null, receipts: [] });
    render(<OnboardingChecklist />);
    expect(screen.getByText("0/3 complete")).toBeInTheDocument();
  });

  it("counts the sample alone as no case of the person's own", () => {
    render(<OnboardingChecklist />);
    expect(screen.getByRole("link", { name: /Add your PERM case/ })).toBeInTheDocument();
  });

  it("keeps the case manager's list for the managing side", () => {
    state.side = "managing";
    render(<OnboardingChecklist />);
    for (const item of CHECKLIST_ITEMS) expect(screen.getByText(item.label)).toBeInTheDocument();
  });

  it("shows nothing until it knows the side", () => {
    state.side = null;
    const { container } = render(<OnboardingChecklist />);
    expect(container).toBeEmptyDOMElement();
  });
});
