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
  useConvex: () => ({ query: async () => null }),

  useQuery: (ref: Parameters<typeof getFunctionName>[0]) => state.answers.get(getFunctionName(ref)),
}));

const { OnboardingChecklist } = await import("../OnboardingChecklist");

const NOTHING = { verified: true, canWatch: true, email: null, receipts: [], followed: [] };
const NO_ALERTS = { caseAlerts: [], uscisAlerts: [], queueAlerts: [], bulletinAlerts: [], employerAlerts: [], blockAlerts: [] };
const SAMPLE = { _id: "s", _creationTime: 1, isSample: true, caseStatus: "recruitment" };
const road = (fields: Record<string, unknown>) => ({ _id: "r", _creationTime: 2, ownRoad: true, ...fields });

/** The person's own road, one of each kind (caseRoadOf): a job with a PERM, a self-petition, family, asylum. */
const ROADS = {
  employment: road({ caseBasis: "employment", ebCategory: "EB-3", caseStatus: "pwd" }),
  "self-petition": road({ caseBasis: "employment", ebCategory: "EB-2-NIW", caseStatus: "i140" }),
  family: road({ caseBasis: "family", caseStatus: "i130" }),
  asylum: road({ caseBasis: "asylum", caseStatus: "i485" }),
} as const;

const shownList = () => within(screen.getByRole("region", { name: "Getting started" }));
/** The steps' own words, each one's name and line (the frame's heading names the site, PERM Tracker). */
const shownWords = () => shownList().getAllByRole("link").map((a) => a.textContent).join(" ");

/**
 * "Getting started" for each side. The case manager's list (create a case, add its dates, the calendar) is wrong for a
 * person waiting on their own green card, and so is a PERM case for a road with none: their list fits their own road,
 * each step ticked by what the account holds, never by a click on the list.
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

  it("starts someone with no road yet from the page that adds a case, with no PERM case asked for", () => {
    render(<OnboardingChecklist />);
    const list = shownList();
    expect(list.getByRole("link", { name: /Add your case/ })).toHaveAttribute("href", "/cases/new");
    expect(list.getByRole("link", { name: /Turn on alerts/ })).toHaveAttribute("href", "/settings?tab=notifications");
    expect(list.getByText("1/3 complete")).toBeInTheDocument();
    expect(shownWords()).not.toMatch(/\bPERM\b|wage request|deadline calendar|Add your first case/i);
  });

  it("keeps the PERM case for a road with a labor certification, on the road's own page", () => {
    state.answers.set("cases:list", [SAMPLE, ROADS.employment]);
    render(<OnboardingChecklist />);
    const list = shownList();
    expect(list.getByRole("link", { name: /Add your PERM case/ })).toHaveAttribute("href", "/cases/r");
    expect(list.getByRole("link", { name: /Add your I-140/ })).toHaveAttribute("href", "/cases/r");
    expect(list.getByText("2/5 complete")).toBeInTheDocument();
  });

  it.each(["self-petition", "family", "asylum"] as const)("asks nothing about a PERM case or a wage request on a %s road", (name) => {
    state.answers.set("cases:list", [SAMPLE, ROADS[name]]);
    render(<OnboardingChecklist />);
    expect(shownWords()).not.toMatch(/\bPERM\b|wage request|\bDOL\b/i);
  });

  it.each(Object.keys(ROADS) as (keyof typeof ROADS)[])("asks for a USCIS receipt on a %s road only if the person has one", (name) => {
    state.answers.set("cases:list", [SAMPLE, ROADS[name]]);
    render(<OnboardingChecklist />);
    for (const link of shownList().getAllByRole("link")) {
      if (/receipt/i.test(link.textContent ?? "")) expect(link.textContent).toMatch(/if you have one/i);
    }
  });

  it("names the road's own form: the I-130 for family, the I-589 for asylum", () => {
    state.answers.set("cases:list", [SAMPLE, ROADS.family]);
    const { unmount } = render(<OnboardingChecklist />);
    expect(shownList().getByRole("link", { name: /Add your I-130/ })).toBeInTheDocument();
    expect(shownWords()).not.toMatch(/I-140|I-589/);
    unmount();

    state.answers.set("cases:list", [SAMPLE, ROADS.asylum]);
    render(<OnboardingChecklist />);
    expect(shownList().getByRole("link", { name: /Add your I-589/ })).toBeInTheDocument();
    expect(shownList().getByRole("link", { name: /Add your interview date/ })).toBeInTheDocument();
    expect(shownWords()).not.toMatch(/I-140|I-130|Turn on alerts/);
  });

  it("ticks each step from what the account holds: a receipt followed, a case of its own (never the sample), an alert on", () => {
    state.answers.set("caseReceipts:mine", { ...NOTHING, followed: [{ receipt: "IOE0000000001", watch: null }] });
    state.answers.set("cases:list", [SAMPLE, { ...ROADS.employment, caseNumber: "G-100-26059-671463" }]);
    state.answers.set("emailPrefs:mine", { ...NO_ALERTS, uscisAlerts: [{ receipt: "IOE0000000001", confirmed: true, active: true }] });
    render(<OnboardingChecklist />);
    expect(screen.getByText("5/5 complete")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Add your I-140/ })).not.toBeInTheDocument();
  });

  // Found on the dev server (Dec 9 2026): a backend a release behind answers without `followed`, and the read took
  // the whole dashboard down. It reads the list as the green card home does.
  it("still draws when the receipts answer comes from a backend a release behind, without its followed list", () => {
    state.answers.set("caseReceipts:mine", { verified: true, canWatch: true, email: null, receipts: [] });
    render(<OnboardingChecklist />);
    expect(screen.getByText("1/3 complete")).toBeInTheDocument();
  });

  it("counts the sample alone as no case of the person's own", () => {
    render(<OnboardingChecklist />);
    expect(screen.getByRole("link", { name: /Add your case/ })).toBeInTheDocument();
  });

  it("keeps the case manager's list for the managing side", () => {
    state.side = "managing";
    render(<OnboardingChecklist />);
    for (const item of CHECKLIST_ITEMS) expect(screen.getByText(item.label)).toBeInTheDocument();
  });

  it("starts with the account made, ticked, so the list never starts at nothing", () => {
    state.side = "managing";
    render(<OnboardingChecklist />);
    expect(screen.getByText("Make your account")).toBeInTheDocument();
    expect(screen.getByText(`1/${CHECKLIST_ITEMS.length + 1} complete`)).toBeInTheDocument();
  });

  it("shows nothing until it knows the side", () => {
    state.side = null;
    const { container } = render(<OnboardingChecklist />);
    expect(container).toBeEmptyDOMElement();
  });

  it("ticks a firm's first case for a case of its own, never for the sample, and is a way to add one until then", () => {
    state.side = "managing";
    const { unmount } = render(<OnboardingChecklist />);
    const open = shownList().getByRole("button", { name: /Add your first case/ });
    expect(open).toBeEnabled();
    expect(open).not.toHaveTextContent(/done/i);
    expect(shownList().getByText(`1/${CHECKLIST_ITEMS.length + 1} complete`)).toBeInTheDocument();
    unmount();
    state.answers.set("cases:list", [SAMPLE, { _id: "c", _creationTime: 2, caseStatus: "pwd", dates: {} }]);
    render(<OnboardingChecklist />);
    expect(shownList().getByRole("button", { name: /Add your first case/ })).toBeDisabled();
    expect(shownList().getByText(`2/${CHECKLIST_ITEMS.length + 1} complete`)).toBeInTheDocument();
  });

  it("ticks a firm's dates once a case of its own holds one, never for the sample's", () => {
    state.side = "managing";
    const dated = { dates: { pwdFiled: "2026-05-01" } };
    state.answers.set("cases:list", [{ ...SAMPLE, ...dated }]);
    const { unmount } = render(<OnboardingChecklist />);
    expect(shownList().getByRole("button", { name: /Add dates to your case/ })).toBeEnabled();
    unmount();
    state.answers.set("cases:list", [{ _id: "c", _creationTime: 2, caseStatus: "pwd", ...dated }]);
    render(<OnboardingChecklist />);
    expect(shownList().getByRole("button", { name: /Add dates to your case/ })).toBeDisabled();
  });
});
