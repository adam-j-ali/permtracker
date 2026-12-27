// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test-utils/render-utils";
import { createMockActivityItem } from "../../../../test-utils/activity-fixtures";
import RecentActivityCard from "../RecentActivityCard";

describe("RecentActivityCard", () => {
  it("names the case, its person and job, its last step and the stage, and links to the case", () => {
    const a = createMockActivityItem({ action: "Added", lastStep: { label: "Wage request filed", date: "2026-10-02" }, positionTitle: "Data Engineer", caseStatus: "pwd" });
    renderWithProviders(<RecentActivityCard activity={a} />);
    expect(screen.getByText(a.employerName)).toBeInTheDocument();
    expect(screen.getByText(a.beneficiaryIdentifier)).toHaveAttribute("data-private");
    expect(screen.getByText("Data Engineer")).toBeInTheDocument();
    // The last step leads on its own line; the stage follows on the next.
    expect(screen.getByText("Last step: Wage request filed, Oct 2, 2026")).toBeInTheDocument();
    expect(screen.getByText("Added")).toBeInTheDocument();
    expect(screen.getByText("PWD")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", `/cases/${a.id}`);
    expect(screen.getByTestId("activity-timestamp")).toBeInTheDocument();
  });

  it("says nothing of a last step on a case with no date yet", () => {
    const a = createMockActivityItem({ action: undefined, lastStep: undefined, positionTitle: "Data Engineer", caseStatus: "pwd" });
    renderWithProviders(<RecentActivityCard activity={a} />);
    expect(screen.getByText("PWD")).toBeInTheDocument();
    expect(screen.queryByText(/Last step/)).not.toBeInTheDocument();
  });
});
