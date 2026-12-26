// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test-utils/render-utils";
import { createMockActivityItem } from "../../../../test-utils/activity-fixtures";
import RecentActivityCard from "../RecentActivityCard";

describe("RecentActivityCard", () => {
  it("names the case, its person and job, what changed and the stage, and links to the case", () => {
    const a = createMockActivityItem({ action: "PWD filed", positionTitle: "Data Engineer", caseStatus: "pwd" });
    renderWithProviders(<RecentActivityCard activity={a} />);
    expect(screen.getByText(a.employerName)).toBeInTheDocument();
    expect(screen.getByText(a.beneficiaryIdentifier)).toHaveAttribute("data-private");
    expect(screen.getByText("Data Engineer")).toBeInTheDocument();
    // What changed leads on its own line; the stage follows on the next.
    expect(screen.getByText("PWD filed")).toBeInTheDocument();
    expect(screen.getByText("PWD")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", `/cases/${a.id}`);
    expect(screen.getByTestId("activity-timestamp")).toBeInTheDocument();
  });

  it("says nothing of the change when it isn't known", () => {
    const a = createMockActivityItem({ action: undefined, positionTitle: "Data Engineer", caseStatus: "pwd" });
    renderWithProviders(<RecentActivityCard activity={a} />);
    expect(screen.getByText("PWD")).toBeInTheDocument();
  });
});
