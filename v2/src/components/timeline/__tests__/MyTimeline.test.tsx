import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

const windows = vi.hoisted(() => ({ value: null as null | { step: string; from: string; to: string; source: string } }));
vi.mock("@/components/cases/useRoadWindow", () => ({ useRoadWindow: (_c: unknown, enabled = true) => (enabled ? windows.value : null) }));

import { MyTimeline } from "../MyTimeline";

describe("the waiting side's timeline", () => {
  it("answers first, then lays each step down the path with its days, its dates and the wait before it", () => {
    render(
      <MyTimeline
        today="2026-12-09"
        caseData={{ caseBasis: "employment", ebCategory: "EB-2", pwdFilingDate: "2025-10-01", pwdDeterminationDate: "2026-01-15", eta9089FilingDate: "2026-06-15" }}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Your timeline" })).toBeInTheDocument();
    // The answer: the step they're at and how long it's run.
    const answer = screen.getByRole("region", { name: "Where you are" });
    expect(answer.textContent).toMatch(/PERM\s*177 days so far\. Filed\s*Jun 15, 2026\./);
    // Where the days went: each step's, and the days between the two, adding up to the whole.
    expect(answer.textContent).toMatch(/434\s*days so far/);
    expect(answer.textContent).toMatch(/Wage request\s*106 days\s*PERM\s*177 days\s*Between steps\s*151 days/);
    // The path: each step a heading, with its span in days and the wait between steps.
    const wage = screen.getByRole("heading", { level: 2, name: "Wage request" }).closest("li")!;
    expect(wage.textContent).toMatch(/106 days/);
    expect(wage.textContent).toMatch(/Oct 1, 2025\s*Filed/);
    const perm = screen.getByRole("heading", { level: 2, name: "PERM" }).closest("li")!;
    expect(perm).toHaveAttribute("aria-current", "step");
    expect(perm.textContent).toMatch(/151 days later/);
    expect(perm.textContent).toMatch(/177 days so far/);
    expect(within(perm).getByText("Today")).toBeInTheDocument();
  });

  it("draws the likely decision window on the step it belongs to, and says it in the answer", () => {
    windows.value = { step: "perm", from: "2027-01-11", to: "2027-04-19", source: "estimate" };
    render(
      <MyTimeline today="2026-12-13" caseData={{ caseBasis: "employment", ebCategory: "EB-2", pwdDeterminationDate: "2026-01-20", eta9089FilingDate: "2026-03-04" }} />,
    );
    windows.value = null;
    expect(screen.getByRole("region", { name: "Where you are" }).textContent).toMatch(/Likely decided\s*Jan 11 to Apr 19, 2027/);
    const perm = screen.getByRole("heading", { level: 2, name: "PERM" }).closest("li")!;
    expect(perm.textContent).toMatch(/Jan 11 to Apr 19, 2027\s*Likely decided/);
    expect(perm.querySelector('[style*="--chart-waiting"]')).not.toBeNull();
    const wage = screen.getByRole("heading", { level: 2, name: "Wage request" }).closest("li")!;
    expect(wage.querySelector('[style*="--chart-waiting"]')).toBeNull();
  });

  it("says how near the likely days are, in the answer and on the step's own line, and once they're over that they were likely by then", () => {
    const caseData = { caseBasis: "employment", ebCategory: "EB-2", eta9089FilingDate: "2026-03-04" };
    const said = (today: string) => {
      const { unmount } = render(<MyTimeline today={today} caseData={caseData} />);
      const perm = screen.getByRole("heading", { level: 2, name: "PERM" }).closest("li")!;
      const out = { answer: screen.getByRole("region", { name: "Where you are" }).textContent, step: perm.textContent };
      unmount();
      return out;
    };
    windows.value = { step: "perm", from: "2027-01-11", to: "2027-02-19", opens: "2027-01-11", source: "estimate" };
    expect(said("2027-01-04").answer).toMatch(/Expected soon\s*First likely day in 7 days/);
    expect(said("2027-01-04").step).toMatch(/Jan 11 to Feb 19, 2027\s*Expected soon/);
    expect(said("2027-01-20").step).toMatch(/Likely by Feb 19, 2027\s*Could come any day now/);
    expect(said("2027-02-23").answer).toMatch(/Was likely by\s*Feb 19, 2027\s*Later than expected\s*4 days past the last likely day/);
    expect(said("2027-02-23").step).toMatch(/Later than expected\s*It was likely by Feb 19, 2027\./);
    windows.value = null;
  });

  it("marks what DOL asked on the way, and gives no days to two dates in the wrong order", () => {
    render(
      <MyTimeline
        today="2026-12-13"
        caseData={{
          caseBasis: "employment", ebCategory: "EB-2", pwdFilingDate: "2025-08-01", pwdDeterminationDate: "2025-03-01",
          eta9089FilingDate: "2025-09-01", eta9089CertificationDate: "2026-09-01", rfiEntries: [{ receivedDate: "2026-06-01", responseSubmittedDate: "2026-06-20" }],
        }}
      />,
    );
    const perm = screen.getByRole("heading", { level: 2, name: "PERM" }).closest("li")!;
    expect(perm.textContent).toMatch(/365 days/);
    expect(perm.textContent).toMatch(/RFI received\s*Jun 1, 2026, day 273/);
    expect(perm.textContent).toMatch(/RFI answered\s*Jun 20, 2026, day 292/);
    expect(document.body.textContent).not.toMatch(/-\d+ days/);
  });

  it("reads the wait in line from the dates around it, never an empty row", () => {
    render(
      <MyTimeline
        today="2026-12-13"
        caseData={{ caseBasis: "employment", ebCategory: "EB-2", eta9089CertificationDate: "2026-08-19", i140FilingDate: "2026-08-28", i140ApprovalDate: "2026-09-11" }}
      />,
    );
    const line = screen.getByRole("heading", { level: 2, name: "Visa availability" }).closest("li")!;
    expect(line).toHaveAttribute("aria-current", "step");
    expect(line.textContent).toMatch(/93 days so far/);
    expect(screen.getByRole("region", { name: "Where you are" }).textContent).toMatch(/93 days so far\. I-140: approved\s*Sep 11, 2026\./);
  });

  it("names a date ahead on the step they're at in its own words, with the days until it", () => {
    render(
      <MyTimeline
        today="2026-12-13"
        caseData={{ caseBasis: "employment", ebCategory: "EB-2", greenCardPath: "adjustment", i140ApprovalDate: "2026-01-14", i485FilingDate: "2026-06-03", i485InterviewDate: "2027-01-21" }}
      />,
    );
    expect(screen.getByRole("region", { name: "Where you are" }).textContent).toMatch(/Interview\s*Jan 21, 2027, in 39 days/);
    const i485 = screen.getByRole("heading", { level: 2, name: "I-485" }).closest("li")!;
    expect(i485.textContent).toMatch(/Interview\s*Jan 21, 2027, in 39 days/);
  });

  it("says how to start it when there are no dates, with the way to the case", () => {
    render(<MyTimeline today="2026-12-09" caseData={{ _id: "abc", caseBasis: "employment", ebCategory: "EB-2" }} />);
    expect(screen.getByText(/No dates yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open your case/ })).toHaveAttribute("href", "/cases/abc");
  });

  it("draws the H-1B the same way, a step down a level under its own heading", () => {
    render(
      <MyTimeline
        today="2026-12-13"
        heading="h2"
        title="Your H-1B"
        caseData={{}}
        timeline={{
          from: "2026-01-01",
          to: "2027-02-28",
          months: [],
          rows: [{ key: "lca" as never, title: "LCA", state: "done", bar: { start: "2026-01-02", end: "2026-01-09", open: false }, marks: [] }],
          events: [
            { label: "LCA filed", step: "LCA", date: "2026-01-02", ahead: false, phrase: "LCA filed" },
            { label: "LCA certified", step: "LCA", date: "2026-01-09", ahead: false, phrase: "LCA certified" },
          ],
        }}
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Your H-1B" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "LCA" }).closest("li")!.textContent).toMatch(/7 days/);
  });
});
