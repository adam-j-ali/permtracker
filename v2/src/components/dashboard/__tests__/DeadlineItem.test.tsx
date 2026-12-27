// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test-utils/render-utils";
import { createMockDeadlineItem, createOverdueDeadline } from "../../../../test-utils/deadline-fixtures";
import DeadlineItem from "../DeadlineItem";
import { countdownWords, formatDeadlineDate } from "@/components/cases/case-card.utils";

describe("DeadlineItem", () => {
  it("names the employer, the person and their job, and what's due, and links to the case", () => {
    const d = createMockDeadlineItem({ positionTitle: "Data Engineer" });
    renderWithProviders(<DeadlineItem deadline={d} />);
    expect(screen.getByText(d.employerName)).toBeInTheDocument();
    // Two cases at one employer read alike without the person, who comes before the job so a narrow row never cuts them.
    expect(screen.getByRole("link").textContent).toMatch(new RegExp(`${d.beneficiaryName}, Data Engineer`));
    expect(screen.getByText(d.label)).toBeInTheDocument();
    expect(screen.getByText("Data Engineer")).toBeInTheDocument();
    expect(screen.getByText(countdownWords(d.daysUntil))).toBeInTheDocument();
    expect(screen.getByText(formatDeadlineDate(d.dueDate))).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", `/cases/${d.caseId}`);
  });

  it("keeps a program name in what's due whole, so an H-2B date never breaks at its hyphen", () => {
    const d = createMockDeadlineItem({ type: "h2_application_closes", label: "H-2B application window closes", positionTitle: "Landscape laborer" });
    renderWithProviders(<DeadlineItem deadline={d} />);
    const name = screen.getByText("H-2B");
    expect(name.className).toMatch(/whitespace-nowrap/);
    expect(name.parentElement?.textContent).toBe("H-2B application window closes");
  });

  it("says how late an overdue deadline is, in red", () => {
    renderWithProviders(<DeadlineItem deadline={createOverdueDeadline({ daysUntil: -5 })} />);
    const late = screen.getByText("5 days late");
    expect(late.className).toMatch(/text-destructive/);
  });

  // The privacy mask (src/lib/privacyMask.ts) blurs what carries data-private.
  it("marks the employer and the person for the privacy mask", () => {
    const d = createMockDeadlineItem({ beneficiaryName: "Maria Gonzalez" });
    renderWithProviders(<DeadlineItem deadline={d} />);
    // Assert
    expect(screen.getByText(d.employerName).closest("[data-private]")).not.toBeNull();
    expect(screen.getByText("Maria Gonzalez").closest("[data-private]")).not.toBeNull();
    expect(screen.getByText(countdownWords(d.daysUntil)).closest("[data-private]")).toBeNull();
  });

  it("leaves a job title readable under the mask", () => {
    renderWithProviders(<DeadlineItem deadline={createMockDeadlineItem({ positionTitle: "Data Engineer" })} />);
    expect(screen.getByText(/Data Engineer/).closest("[data-private]")).toBeNull();
  });
});

describe("countdownWords", () => {
  it("reads today, one day and several days, ahead and behind", () => {
    expect(countdownWords(0)).toBe("Today");
    expect(countdownWords(1)).toBe("In 1 day");
    expect(countdownWords(7)).toBe("In 7 days");
    expect(countdownWords(-1)).toBe("1 day late");
    expect(countdownWords(-3)).toBe("3 days late");
  });
});
