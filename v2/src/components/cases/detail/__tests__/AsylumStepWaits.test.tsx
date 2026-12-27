/** What a saved asylum case's step says of other people's waits: only while the asylum office has the claim, and asked with nothing of the case. */
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AsylumFigures } from "@/lib/asylumFigures";

const dataFetch = vi.hoisted(() => vi.fn());
vi.mock("@/lib/net/dataFetch", () => ({ dataFetch }));
const use = vi.hoisted(() => ({ on: false, ask: false }));
vi.mock("@/hooks/useSavedFactUse", () => ({ useSavedFactUse: () => use }));
vi.mock("../SavedFactAsk", () => ({ SavedFactAsk: ({ uses }: { uses: string[] }) => <p>asks {uses.join()}</p> }));
const { AsylumStepWaits } = await import("../AsylumStepWaits");

const FIGURES: AsylumFigures = { builtOn: "2027-01-04", all: [{ id: "filedToInterview", label: "Filing to interview", weeks: 103, people: 24 }], offices: [], outcomes: null };
const PENDING = { caseBasis: "asylum", i589FilingDate: "2025-03-04", asylumOffice: "newark" };
const answer = (figures: AsylumFigures | null) => dataFetch.mockResolvedValue({ ok: true, json: async () => ({ ok: true, figures }) });

describe("AsylumStepWaits", () => {
  beforeEach(() => {
    dataFetch.mockReset();
    answer(FIGURES);
    use.on = false;
  });

  it("shows the days since the filing only on the person's own page, once they allow it", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2025-12-12T17:00:00Z") });
    try {
      use.on = true;
      const firm = render(<AsylumStepWaits caseData={PENDING} />);
      expect(await firm.findByText(/had their asylum interview/)).toBeInTheDocument();
      expect(firm.container.textContent).not.toMatch(/was filed|asks asylumWait/);
      firm.unmount();

      render(<AsylumStepWaits caseData={PENDING} own />);
      await waitFor(() => expect(document.body.textContent).toContain("283 days since this I-589 was filed, about 40 weeks."));
      expect(screen.queryByText(/^asks/)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows no figure of theirs before the switch is on, only the question", async () => {
    render(<AsylumStepWaits caseData={PENDING} own />);
    expect(await screen.findByText("asks asylumWait")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("was filed");
  });

  it("asks nothing of them while there's nothing to set it beside", async () => {
    answer(null);
    const { container } = render(<AsylumStepWaits caseData={PENDING} own />);
    await waitFor(() => expect(dataFetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("draws the waits while the asylum office has the claim", async () => {
    render(<AsylumStepWaits caseData={PENDING} />);
    expect(await screen.findByText(/had their asylum interview within 103 weeks/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Each asylum office/ })).toHaveAttribute("href", "/uscis-processing-times/i-589#asylum-reports");
    expect(dataFetch.mock.calls).toEqual([["/api/step-estimates?view=asylum"]]);
  });

  it("says nothing while too few people have shared", async () => {
    answer(null);
    const { container } = render(<AsylumStepWaits caseData={PENDING} />);
    await waitFor(() => expect(dataFetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    ["a judge has it", { ...PENDING, asylumDecisionDate: "2026-02-03", asylumOfficeOutcome: "referred" }],
    ["it's granted", { ...PENDING, asylumDecisionDate: "2026-02-03", asylumOfficeOutcome: "granted" }],
    ["it isn't filed", { caseBasis: "asylum" }],
  ])("asks for nothing once %s", (_when, caseData) => {
    const { container } = render(<AsylumStepWaits caseData={caseData} />);
    expect(dataFetch).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });
});
