import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

import { tabsHiddenFor } from "../CaseDetailTabs";
import { WorkVisaOverview, whenInWords } from "../WorkVisaOverview";

// Dates worked by hand from calculators/h1b.ts and h2.ts (the same cases as workVisaDeadlines.test.ts).

vi.mock("convex/react", async (original) => ({ ...(await original<typeof import("convex/react")>()), useMutation: () => vi.fn() }));

vi.mock("@/lib/alertChannels", async (original) => ({ ...(await original<object>()), SEASONAL_MATCHES_OPEN: true }));
vi.mock("../SavedFactAsk", () => ({ SavedFactAsk: ({ uses }: { uses: string[] }) => <p>asks {uses.join()}</p> }));

describe("the application that may follow a saved wage request or job order", () => {
  it("is asked about on a case that keeps one, and on no other", () => {
    for (const [caseData, asks] of [[{ h2CaseNumber: "P-400-26240-000101" }, true], [{ h2CaseNumber: "JO-A-300-26300-000301" }, true], [{ h2CaseNumber: "H-400-26240-000101" }, false], [{}, false]] as const) {
      const { unmount } = render(<WorkVisaOverview caseId="c1" kind="h2b" today="2027-01-15" caseData={caseData} />);
      expect(screen.queryAllByText("asks seasonalNext"), JSON.stringify(caseData)).toHaveLength(asks ? 1 : 0);
      unmount();
    }
  });
});

describe("an H-1B case's overview", () => {
  it("puts what's ahead first, soonest first, with the day and how far off it is", () => {
    render(
      <WorkVisaOverview
        caseId="c1"
        kind="h1b"
        today="2027-01-15"
        caseData={{ lcaStartDate: "2027-10-01", h1bStartDate: "2027-10-01", h1bEndDate: "2030-09-30" }}
      />,
    );
    const ahead = screen.getByRole("region", { name: "What's ahead on this H-1B case" });
    const rows = within(within(ahead).getByRole("list", { name: "The days ahead" })).getAllByRole("listitem").map((li) => li.textContent);
    expect(rows[0]).toBe("Apr 1 2027 LCA filing opens in 76 days");
    expect(rows).toHaveLength(4);
    expect(rows[3]).toContain("Sep 30 2030 H-1B stay ends");
  });

  it("shows what the case holds, each line changed in place", async () => {
    render(<WorkVisaOverview caseId="c1" kind="h1b" today="2027-01-15" caseData={{ lcaCaseNumber: "I-200-26001-123456" }} />);
    expect(screen.getByRole("button", { name: /^Change LCA case number\s+I-200-26001-123456$/ })).toBeInTheDocument();
    // A step still ahead offers its facts once asked.
    fireEvent.click(screen.getByRole("button", { name: /^Add this step\s*: In H-1B status$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add H-1B start" }));
    expect(await screen.findByLabelText("H-1B start")).toHaveFocus();
  });

  it("draws the LCA's days from filed to certified, and links each number to its agency's record", () => {
    render(
      <WorkVisaOverview
        caseId="c1"
        kind="h1b"
        today="2027-01-15"
        caseData={{ lcaCaseNumber: "I-200-26001-123456", lcaFilingDate: "2026-11-02", lcaCertificationDate: "2026-11-09", h1bReceiptNumber: "IOE0000000012", h1bFilingDate: "2026-12-01" }}
      />,
    );
    const steps = within(screen.getByRole("region", { name: "The case, step by step" })).getAllByRole("listitem");
    expect(within(steps[0]!).getByRole("button", { name: /Change Nov 9, 2026\s+LCA certified/ })).toBeInTheDocument();
    expect(within(steps[0]!).getByText("7 days")).toBeInTheDocument();
    expect(within(steps[0]!).getByRole("link", { name: /DOL's record of this LCA/ })).toHaveAttribute("href", "/perm-case-status?case=I-200-26001-123456");
    expect(within(steps[1]!).getByText("45 days so far")).toBeInTheDocument();
    expect(within(steps[1]!).getByRole("link", { name: /This receipt's status with USCIS/ })).toHaveAttribute("href", "/uscis-case-status?receipt=IOE0000000012");
  });

  it("shows a request for evidence on the petition", () => {
    render(
      <WorkVisaOverview
        caseId="c1"
        kind="h1b"
        today="2027-01-15"
        caseData={{ h1bFilingDate: "2026-12-01", rfeEntries: [{ id: "r1", form: "I-129", receivedDate: "2027-01-04", responseDueDate: "2027-03-29", createdAt: 0 }] }}
      />,
    );
    expect(screen.getByRole("link", { name: /Edit the I-129 requests for evidence/ })).toHaveAttribute("href", "/cases/c1/edit?field=h1bFilingDate");
  });

  it("says how to start when nothing is ahead yet", () => {
    render(<WorkVisaOverview caseId="c1" kind="h2b" today="2027-01-15" caseData={{}} />);
    expect(screen.getByText(/Nothing ahead yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add the dates" })).toHaveAttribute("href", "/cases/c1/edit?field=h2DateOfNeed");
  });
});

describe("how far off a date is", () => {
  it("reads a passed opening as open now, and other passed days as days ago", () => {
    expect(whenInWords({ type: "h1b_petition_filing_opens", daysUntil: -30 })).toBe("open now");
    expect(whenInWords({ type: "h1b_stay_ends", daysUntil: -2 })).toBe("2 days ago");
    expect(whenInWords({ type: "h1b_stay_ends", daysUntil: 0 })).toBe("today");
    expect(whenInWords({ type: "h1b_stay_ends", daysUntil: 1 })).toBe("tomorrow");
    expect(whenInWords({ type: "h1b_stay_ends", daysUntil: 99 })).toBe("in 99 days");
    expect(whenInWords({ type: "h1b_stay_ends", daysUntil: 200 })).toBe("in about 7 months");
    expect(whenInWords({ type: "h1b_stay_ends", daysUntil: 1290 })).toBe("in about 3.5 years");
  });
});

describe("the case page's tabs", () => {
  it("leave out every green card tab for an H-1B or H-2 case, and keep a green card case's as they were", () => {
    expect(tabsHiddenFor("perm", "h1b")).toEqual(["recruitment", "eta9089", "i140", "greenCard"]);
    expect(tabsHiddenFor("perm", "h2a")).toEqual(["recruitment", "eta9089", "i140", "greenCard"]);
    expect(tabsHiddenFor("perm")).toBeUndefined();
    expect(tabsHiddenFor("perm", "green-card")).toBeUndefined();
  });
});

it("says what can follow a denied H-2 petition and a revoked H-1B approval", () => {
  const { unmount } = render(<WorkVisaOverview caseId="c1" kind="h2b" today="2026-12-24" caseData={{ h2PetitionFilingDate: "2026-07-01", h2PetitionDenialDate: "2026-12-01" }} />);
  expect(screen.getByRole("button", { name: /Change Dec 1, 2026\s+Denied/ })).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "What can come after a denied I-129" })).toBeInTheDocument();
  unmount();
  render(<WorkVisaOverview caseId="c1" kind="h1b" today="2026-12-24" caseData={{ h1bApprovalDate: "2026-06-01", petitionRevokedDate: "2026-12-01" }} />);
  expect(within(screen.getByRole("region", { name: "The case, step by step" })).getAllByText("Approval revoked").length).toBeGreaterThan(0);
  expect(screen.getByRole("region", { name: "What can come after a revoked I-129" })).toBeInTheDocument();
});
