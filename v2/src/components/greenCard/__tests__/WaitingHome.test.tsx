/**
 * The waiting side's home is named for what the person is working toward, and their own H-1B is its own card, never a
 * green card step.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { FORM_PAGES } from "@/lib/uscisForms";

const state: { cases: unknown[]; mine: unknown; prefs: unknown; dates: unknown } = { cases: [], mine: { receipts: [], followed: [] }, prefs: null, dates: undefined };
vi.mock("@/components/share/ShareMyCasesButton", () => ({ useCaseCards: () => [], ShareMyCasesButton: () => null }));
vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  // The profile (RoadAsk reads it) is null here; every other query is the cases.
  return {
    useQuery: (q: Parameters<typeof getFunctionName>[0]) => {
      const name = getFunctionName(q);
      return name === "uscisAccountReads:updatesMine" ? { doors: {}, receipts: [] } : name === "users:currentUserProfile" ? null : name === "caseReceipts:mine" ? state.mine : name === "emailPrefs:mine" ? state.prefs : name === "dashboard:getDeadlines" ? state.dates : state.cases;
    },
    useMutation: () => vi.fn(),
    useConvex: () => ({}),
  };
});
vi.mock("../YourGreenCardHome", () => ({
  useGreenCardHome: ({ enabled, headingAs, answerPlace }: { enabled: boolean; headingAs: string; answerPlace: boolean }) => ({
    content: enabled ? <div data-testid="gc-home" data-heading={headingAs} /> : null,
    today: null,
    answer: enabled && answerPlace ? <p data-testid="answer-slot">When</p> : null,
    alerts: null,
    compares: false,
    track: () => undefined,
  }),
}));

const { WaitingHome } = await import("../WaitingHome");
const { POSTED_FORM, postedFollowHref } = await import("../YourAlerts");

const VISA = {
  _id: "v1",
  ownVisa: true,
  caseType: "h1b",
  lcaCaseNumber: "I-200-26212-123456",
  lcaCertificationDate: "2026-03-01",
  h1bReceiptNumber: "EAC5590000001",
  h1bFilingDate: "2026-04-01",
  h1bFirstStatusDate: "2025-10-01",
};
const ROAD = { _id: "r1", ownRoad: true, caseNumber: "G-100-26212-140019" };

describe("the waiting side's home: Your journey, as the menu names it", () => {
  it("puts the green card home under Your journey, with no H-1B", () => {
    state.cases = [ROAD];
    render(<WaitingHome />);
    expect(screen.getByRole("heading", { level: 1, name: "Your journey" })).toBeInTheDocument();
    expect(screen.getByTestId("gc-home")).toHaveAttribute("data-heading", "h2");
  });

  it("lists the person's dates after their figures, and before them when one is late or near", () => {
    const due = (label: string, daysUntil: number) => ({ caseId: "v1", type: "x", label, dueDate: "2027-04-01", daysUntil, employerName: "Northwind Analytics", beneficiaryName: "", positionTitle: "" });
    const board = (over: object) => ({ overdue: [], thisWeek: [], thisMonth: [], later: [], ...over });
    state.cases = [ROAD, VISA];
    state.dates = board({ later: [due("Work permit renewal opens", 1480), due("H-1B extension filing opens", 96), due("H-1B stay ends", 278), due("Six years in H-1B end", 279)] });
    const order = () => screen.getByRole("region", { name: "Your dates" }).compareDocumentPosition(screen.getByTestId("gc-home")) & Node.DOCUMENT_POSITION_FOLLOWING;
    const { unmount } = render(<WaitingHome />);
    const dates = screen.getByRole("region", { name: "Your dates" });
    expect(within(dates).getAllByRole("link").map((l) => l.textContent)).toEqual([
      expect.stringMatching(/H-1B extension filing opens .*Your H-1B .*in about 3 months$/),
      expect.stringMatching(/H-1B stay ends .*in about 9 months$/),
      expect.stringMatching(/Six years in H-1B end/),
      expect.stringMatching(/Work permit renewal opens .*in about 4 years$/),
      "Open your calendar",
    ]);
    expect(within(dates).getByText("1 later date").closest("details")).not.toHaveAttribute("open");
    expect(order()).toBe(0);
    unmount();
    state.dates = board({ overdue: [due("RFE response due", -3)], later: [due("H-1B stay ends", 278)] });
    render(<WaitingHome />);
    expect(screen.getByRole("region", { name: "Your dates" })).toHaveTextContent("3 days late");
    expect(order()).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    state.dates = undefined;
  });

  it("says a pending asylum case's next step is its interview, not the I-485", () => {
    state.cases = [{ _id: "a1", ownRoad: true, caseBasis: "asylum", caseStatus: "i485", i589FilingDate: "2025-01-10" }];
    const { container, unmount } = render(<WaitingHome />);
    expect(container.textContent).toContain("Next: Asylum interview");
    unmount();
    state.cases = [{ _id: "a1", ownRoad: true, caseBasis: "asylum", caseStatus: "i485", i589FilingDate: "2023-01-10", asylumDecisionDate: "2025-02-01", asylumOfficeOutcome: "granted" }];
    expect(render(<WaitingHome />).container.textContent).toContain("Next: Green card");
  });

  it("leads with the case it answers for, its answer inside its card, and never says You're here on someone else's", () => {
    state.cases = [
      { _id: "h1", householdRole: "spouse", householdOf: "r1", derivative: true, caseType: "green-card", greenCardPath: "adjustment", i485FilingDate: "2026-03-02" },
      VISA,
      { ...ROAD, i140ApprovalDate: "2025-01-05", i485FilingDate: "2026-01-05" },
    ];
    render(<WaitingHome />);
    const [lead, ...short] = within(screen.getByRole("region", { name: "Where you are on each road" })).getAllByRole("article");
    expect(lead).toHaveAccessibleName("Your green card through a job");
    expect(lead).toHaveTextContent("You're here");
    expect(within(lead!).getByTestId("answer-slot")).toBeInTheDocument();
    expect(short.map((l) => l.textContent).join(" ")).not.toContain("You're here");
    expect(short).toHaveLength(2);
  });

  it("says when under a road with no answer elsewhere, above the question about whose case it is", () => {
    const entered = new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10);
    state.cases = [{ _id: "k1", ownRoad: true, caseBasis: "k1", k1FilingDate: "2026-01-05", k1ApprovalDate: "2026-08-01", k1EntryDate: entered }];
    const { unmount } = render(<WaitingHome />);
    expect(screen.getByText(/^Marry by .+: \d+ days left\.$/)).toBeInTheDocument();
    unmount();
    // An H-1B's, a season's and a second green card road's lanes say it too, and the H-1B's card doesn't repeat it.
    const year = new Date().getUTCFullYear() + 2;
    const FILED = `The petition can be filed from April 1, ${year}, six months before the job starts on October 1, ${year}.`;
    state.cases = [
      { ...ROAD, i140ApprovalDate: "2025-01-05", i485FilingDate: "2026-01-05" },
      { _id: "f2", caseType: "green-card", caseBasis: "family", familyCategory: "IR", greenCardPath: "adjustment", i130FilingDate: "2025-01-05", i130ApprovalDate: "2026-01-05" },
      { _id: "v2", ownVisa: true, caseType: "h1b", lcaCertificationDate: "2026-03-01", h1bStartDate: `${year}-10-01` },
      { _id: "s2", ownCase: true, caseType: "h2b", h2PetitionFilingDate: "2026-01-05", h2PetitionApprovalDate: "2026-02-05", h2EndDate: `${year}-06-30` },
    ];
    const lanes = render(<WaitingHome />);
    expect(screen.getAllByText(FILED)).toHaveLength(1);
    expect(screen.getByText(`The season ends June 30, ${year}.`)).toBeInTheDocument();
    expect(lanes.container.textContent).toContain("You can file your I-485 now.");
    lanes.unmount();
    // The green card home's answer card speaks for the main green card road.
    state.cases = [{ ...ROAD, i130FilingDate: "2026-01-05", caseBasis: "family" }];
    render(<WaitingHome />);
    expect(screen.queryByText(/Marry by|decided by|likely/)).toBeNull();
  });

  it("shows what the person follows when they follow receipts but have no road (Dec 10 2026: two follows were invisible)", () => {
    // Arrange: no case saved, two receipts followed from the case status page
    state.cases = [];
    state.mine = { receipts: [], followed: [{ receipt: "IOE0000000001", watch: "on" }, { receipt: "IOE0000000002", watch: "on" }] };
    // Act
    render(<WaitingHome />);
    // Assert
    expect(screen.getByTestId("gc-home")).toBeInTheDocument();
    state.mine = { receipts: [], followed: [] };
  });

  it.each([
    ["tps", "I-821"],
    ["daca", "I-821D"],
    ["n400", "N-400"],
  ])("gives someone whose only case is %s their alerts, with the start of one on its receipt", (caseBasis, form) => {
    const receipt = (id: string, over: object = {}) => ({ caseId: "p1", field: "x", form, receipt: id, watch: { state: "off" }, days: { approved: null, denied: null }, ...over });
    state.cases = [{ _id: "p1", ownRoad: true, caseType: "green-card", caseBasis }, { _id: "s1", isSample: true, caseType: "green-card" }];
    state.mine = {
      canWatch: true,
      followed: [],
      receipts: [
        receipt("IOE0000000001"),
        receipt("IOE0000000002", { days: { approved: "2026-05-01", denied: null } }),
        receipt("IOE0000000003", { caseId: "s1" }),
      ],
    };
    state.prefs = { caseAlerts: [], uscisAlerts: [], queueAlerts: [], bulletinAlerts: [], employerAlerts: [], blockAlerts: [], policyAlerts: [{ what: "rules", confirmed: true, active: true }] };
    render(<WaitingHome />);
    const alerts = within(screen.getByRole("region", { name: "Your alerts" }));
    expect(alerts.getByRole("link", { name: "Rules" })).toBeInTheDocument();
    // One start: never on a receipt USCIS has decided, nor the sample case's.
    expect(alerts.getAllByRole("button")).toHaveLength(1);
    expect(alerts.getByText("IOE0000000001")).toBeInTheDocument();
    expect(alerts.getByRole("link", { name: new RegExp(`posts a new time for the ${form}`) })).toHaveAttribute("href", `/uscis-processing-times/${form.toLowerCase()}#posted-follow`);
    expect(screen.queryByTestId("gc-home")).not.toBeInTheDocument();
    state.mine = { receipts: [], followed: [] };
    state.prefs = null;
  });

  it("links the posted time only to a form that has its page", () => {
    for (const form of Object.values(POSTED_FORM)) expect(FORM_PAGES.map((p) => `/uscis-processing-times/${p.slug}#posted-follow`)).toContain(postedFollowHref(form));
  });

  it("asks for a case number when nothing is saved yet", () => {
    state.cases = [];
    render(<WaitingHome />);
    expect(screen.getByRole("heading", { level: 1, name: "Your journey" })).toBeInTheDocument();
    expect(screen.getByText("Add a case number. Your road fills in, and we'll email you when your case moves.")).toBeInTheDocument();
  });

  it("shows the H-1B under Your journey with only an H-1B: its steps, its numbers and the six-year limit", () => {
    state.cases = [VISA];
    render(<WaitingHome />);
    expect(screen.getByRole("heading", { level: 1, name: "Your journey" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Your H-1B" })).toBeInTheDocument();
    expect(screen.queryByTestId("gc-home")).not.toBeInTheDocument();
    expect(screen.getByText("Certified March 1, 2026")).toBeInTheDocument();
    expect(screen.getByText("The six-year limit ends September 30, 2031")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "EAC5590000001" })).toHaveAttribute("href", "/uscis-case-status?receipt=EAC5590000001");
  });

  it("is Your journey with both, the H-1B first and the green card under it", () => {
    state.cases = [VISA, ROAD];
    render(<WaitingHome />);
    expect(screen.getByRole("heading", { level: 1, name: "Your journey" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Your H-1B" })).toBeInTheDocument();
    expect(screen.getByTestId("gc-home")).toHaveAttribute("data-heading", "h2");
  });
});
