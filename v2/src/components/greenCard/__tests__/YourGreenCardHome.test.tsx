// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EXAMPLE_ONLINE_RECEIPT } from "@/lib/uscis/exampleReceipts";

const capture = vi.fn();
vi.mock("@/lib/analytics", () => ({ analytics: { capture: (...a: unknown[]) => capture(...a) } }));
vi.mock("@/components/receipts/useReceiptFigures", () => ({ useReceiptFigures: () => ({ data: null, failed: false }) }));
vi.mock("@/hooks/useStepFigures", () => ({ useStepFigures: () => ({ figures: null, failed: false }) }));

const answers = new Map<unknown, unknown>();
vi.mock("convex/react", () => ({ useQuery: (ref: unknown) => answers.get(ref) }));
vi.mock("@convex/_generated/api", () => ({
  api: { cases: { list: "cases.list" }, caseReceipts: { mine: "caseReceipts.mine" }, emailPrefs: { mine: "emailPrefs.mine" } },
}));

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
    expect(screen.getByRole("heading", { level: 2, name: "Your green card" })).toBeInTheDocument();
    expect(capture).toHaveBeenCalledWith("green_card_home_viewed", { step: "i140", cases: 1, receipts: 1, alerts: 0, next: 3 });
    expect(JSON.stringify(capture.mock.calls)).not.toMatch(/G-100|IOE|EAC|WAC|LIN|SRC/);
  });

  it("names the section and the first part of the address of a link followed, never the case or receipt", () => {
    answers.set("cases.list", [CASE]);
    answers.set("caseReceipts.mine", { verified: true, canWatch: true, email: null, receipts: [], followed: [] });
    answers.set("emailPrefs.mine", null);
    render(<YourGreenCardHome />);
    fireEvent.click(screen.getByRole("link", { name: "G-100-00000-000000" }));
    expect(capture).toHaveBeenCalledWith("green_card_link_followed", { section: "your-numbers", to: "cases" });
  });
});
