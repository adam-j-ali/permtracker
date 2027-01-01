// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EXAMPLE_ONLINE_RECEIPT } from "@/lib/uscis/exampleReceipts";

const capture = vi.fn();
vi.mock("@/lib/analytics", () => ({ analytics: { capture: (...a: unknown[]) => capture(...a) } }));
vi.mock("@/components/receipts/useReceiptFigures", () => ({ useReceiptFigures: () => ({ data: null, failed: false }) }));
vi.mock("@/hooks/useStepFigures", () => ({ useStepFigures: () => ({ figures: null, failed: false }) }));
const restartTour = vi.fn();
vi.mock("@/components/onboarding/OnboardingProvider", () => ({ useOnboardingOptional: () => ({ restartTour }) }));

const answers = new Map<unknown, unknown>();
vi.mock("convex/react", () => ({ useQuery: (ref: unknown) => answers.get(ref), useMutation: () => vi.fn() }));
vi.mock("@/components/app/FirstReads", () => ({
  useFirstQuery: (ref: unknown) => answers.get(ref),
  useSeeded: () => undefined,
  useSeededValues: () => ({}),
  useReaderDay: () => "2026-12-30",
}));
vi.mock("@convex/_generated/api", () => ({
  api: {
    cases: { list: "cases.list" },
    caseReceipts: { mine: "caseReceipts.mine", watch: "caseReceipts.watch", stop: "caseReceipts.stop" },
    emailPrefs: { mine: "emailPrefs.mine" },
    uscisAccountReads: { noticesMine: "uscisAccountReads.noticesMine" },
    users: { currentUserProfile: "users.currentUserProfile" },
  },
}));

import { HomeFiguresProvider } from "../HomeFiguresProvider";
import { YourGreenCardHome } from "../YourGreenCardHome";

const CASE = {
  _id: "case1",
  caseStatus: "i140",
  caseNumber: "G-100-00000-000000",
  caseBasis: "employment",
  eta9089FilingDate: "2025-09-01",
  eta9089CertificationDate: "2026-08-20",
  i140FilingDate: "2026-09-15",
};
const WATCH = { state: "on", status: "Case Was Received", group: "waiting", checkedAt: 1, changedAt: 1, notFound: false };

describe("the green card home on the dashboard", () => {
  beforeEach(() => {
    capture.mockClear();
    answers.clear();
  });

  it("shows nothing until the account's cases and receipts are read", () => {
    const { container } = render(<YourGreenCardHome />);
    expect(container).toBeEmptyDOMElement();
  });

  it("sits under the dashboard's own heading, and says what it showed without a single number", () => {
    answers.set("cases.list", [CASE]);
    answers.set("caseReceipts.mine", { verified: true, canWatch: true, email: null, receipts: [{ caseId: "case1", caseLabel: "x", field: "i140ReceiptNumber", form: "I-140", receipt: EXAMPLE_ONLINE_RECEIPT, watch: WATCH }], followed: [] });
    answers.set("emailPrefs.mine", null);
    render(<YourGreenCardHome />);
    expect(screen.getByRole("heading", { level: 2, name: "Your case" })).toBeInTheDocument();
    expect(capture).toHaveBeenCalledWith("green_card_home_viewed", { step: "i140", cases: 1, receipts: 1, alerts: 0, next: 3, sample: false });
    expect(JSON.stringify(capture.mock.calls)).not.toMatch(/G-100|IOE|EAC|WAC|LIN|SRC/);
  });

  it("waits for what the account follows too, so an empty alerts list never flashes before it", () => {
    answers.set("cases.list", [CASE]);
    answers.set("caseReceipts.mine", { verified: true, canWatch: true, email: null, receipts: [], followed: [] });
    const { container } = render(<YourGreenCardHome />);
    expect(container).toBeEmptyDOMElement();
  });

  it("draws the sample's road, marked as a sample, for an account holding only the sample case, with its tour a press away", () => {
    answers.set("cases.list", [{ _id: "s", isSample: true, caseStatus: "recruitment", pwdCaseNumber: "P-100-00000-000000", jobOrderStartDate: "2026-10-29" }]);
    answers.set("caseReceipts.mine", { verified: true, canWatch: true, email: null, receipts: [], followed: [] });
    answers.set("emailPrefs.mine", null);
    render(<YourGreenCardHome />);
    expect(screen.getByRole("heading", { level: 2, name: "Your case" })).toBeInTheDocument();
    expect(screen.getByText("Sample")).toBeInTheDocument();
    expect(screen.queryByText("P-100-00000-000000")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Take a short tour" }));
    expect(restartTour).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith("green_card_home_viewed", expect.objectContaining({ step: "recruitment", sample: true }));
  });

  it("shows nothing for an account that holds nothing at all: the add box beside it asks for the first number", () => {
    answers.set("cases.list", []);
    answers.set("caseReceipts.mine", { verified: true, canWatch: true, email: null, receipts: [], followed: [] });
    answers.set("emailPrefs.mine", null);
    const { container } = render(<YourGreenCardHome />);
    expect(container).toBeEmptyDOMElement();
  });

  it("dates the case from the figures the dashboard's server read, and says when DOL's line couldn't be read", () => {
    const waiting = { _id: "p", caseStatus: "eta9089", caseBasis: "employment", eta9089FilingDate: "2026-01-15" };
    answers.set("cases.list", [waiting]);
    answers.set("caseReceipts.mine", { verified: true, canWatch: true, email: null, receipts: [], followed: [] });
    answers.set("emailPrefs.mine", null);
    const plan = {
      figures: {
        spans: {
          pwd: null,
          recruitment: { low: 60, mid: 90, high: 150 },
          perm: { low: 250, mid: 280, high: 300 },
          i140Prep: { low: 20, mid: 30, high: 60 },
          i140: { EB2: null, EB3: null },
          i485: null,
          ead: null,
          ap: null,
          consular: null,
        },
        pace: {},
        bulletinMonth: "2026-12",
      },
      asOf: { pwd: null, perm: "2026-12-08", ap: null },
      check: null,
    };
    render(
      <HomeFiguresProvider figures={{ corpus: null, plan }}>
        <YourGreenCardHome />
      </HomeFiguresProvider>,
    );
    // When DOL's line couldn't be read, the top card says so in plain view, and so does the line's own card.
    expect(screen.getByRole("region", { name: "Where you are" })).toHaveTextContent("DOL's line couldn't be read just now.");
    expect(screen.getByRole("region", { name: "How you compare" })).toHaveTextContent("DOL's line couldn't be read just now.");
    expect(screen.getByRole("heading", { name: "DOL's PERM line" })).toBeInTheDocument();
  });

  it("says nothing of DOL's line without the server's figures (the stories, a page that doesn't read them)", () => {
    answers.set("cases.list", [{ _id: "p", caseStatus: "eta9089", caseBasis: "employment", eta9089FilingDate: "2026-01-15" }]);
    answers.set("caseReceipts.mine", { verified: true, canWatch: true, email: null, receipts: [], followed: [] });
    answers.set("emailPrefs.mine", null);
    render(<YourGreenCardHome />);
    expect(screen.queryByRole("region", { name: "How you compare" })).not.toBeInTheDocument();
  });

  it("holds each saved receipt's own email switch, and sends a receipt only followed to Settings", () => {
    const off = { ...WATCH, state: "off" };
    const held = { caseId: "case1", caseLabel: "x", field: "i140ReceiptNumber", form: "I-140", receipt: EXAMPLE_ONLINE_RECEIPT, watch: off };
    answers.set("cases.list", [CASE]);
    answers.set("caseReceipts.mine", { verified: true, canWatch: true, email: null, receipts: [held], followed: [{ receipt: "LIN3500000001", watch: WATCH }] });
    answers.set("emailPrefs.mine", null);
    render(<YourGreenCardHome />);
    const numbers = within(screen.getByRole("region", { name: "Your numbers" }));
    expect(numbers.getByRole("button", { name: `Email me changes to the I-140, worker petition receipt ${EXAMPLE_ONLINE_RECEIPT}` })).toBeInTheDocument();
    expect(numbers.getAllByRole("button")).toHaveLength(1);
    expect(numbers.getByText("LIN3500000001", { selector: "summary *" }).closest("li")).toHaveTextContent("You get an email when the status changes.");
  });

  it("names the section and the first part of the address of a link followed, never the case or receipt", () => {
    answers.set("cases.list", [CASE]);
    answers.set("caseReceipts.mine", { verified: true, canWatch: true, email: null, receipts: [], followed: [] });
    answers.set("emailPrefs.mine", null);
    render(<YourGreenCardHome />);
    fireEvent.click(within(screen.getByRole("region", { name: "Your numbers" })).getByRole("link", { name: /^Open the case/ }));
    expect(capture).toHaveBeenCalledWith("green_card_link_followed", { section: "your-numbers", to: "cases" });
  });
});
