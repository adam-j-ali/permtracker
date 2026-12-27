import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { EventProps } from "react-big-calendar";

import { createCalendarEvent, type CalendarEvent as CalendarEventType } from "@/lib/calendar/types";
import { RENEWAL_DEADLINE_NOTES } from "@/lib/perm";
import type { Id } from "@convex/_generated/dataModel";
import { eventSentence } from "@/components/cases/case-card.utils";
import { CalendarEvent, urgentWords } from "../CalendarEvent";

/**
 * A deadline on the calendar grid: a link to its case that a keyboard can reach, with a hover and focus summary
 * that names the case's stage once, in words.
 */
const event = createCalendarEvent({
  id: "e1",
  title: "ETA 9089 filing window closes: Acme Corp",
  start: new Date(2026, 10, 20),
  end: new Date(2026, 10, 20),
  allDay: true,
  caseId: "case123" as Id<"cases">,
  deadlineType: "filing_window_closes" as never,
  stage: "eta9089",
  isFilingWindow: true,
  daysUntil: 11,
  employerName: "Acme Corp",
  positionTitle: "Software engineer",
  caseStatus: "eta9089",
});

const props = { event, title: event.title } as unknown as EventProps<CalendarEventType>;

describe("a deadline on the calendar grid", () => {
  it("is a link to its case that a keyboard can reach", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<CalendarEvent {...props} />);
    // Act
    await user.tab();
    // Assert
    const link = screen.getByRole("link", { name: /ETA 9089 filing window closes: Acme Corp/ });
    expect(link).toHaveFocus();
    expect(link).toHaveAttribute("href", "/cases/case123");
  });

  it("names the stage in words, once, and never prints a raw stage code", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<CalendarEvent {...props} />);
    // Act: focus opens the summary, as hover does
    await user.tab();
    // Assert
    const summary = await screen.findAllByText("ETA 9089");
    expect(summary.length).toBeGreaterThan(0);
    expect(screen.queryByText("eta9089")).not.toBeInTheDocument();
    expect(screen.queryByText("Progress")).not.toBeInTheDocument();
  });

  it("lets a key press reach the page's own shortcuts while it has focus", async () => {
    // Arrange: a document-level shortcut, like the app search's Cmd or Ctrl+K
    const user = userEvent.setup();
    const onKey = vi.fn();
    document.addEventListener("keydown", onKey);
    render(<CalendarEvent {...props} />);
    await user.tab();
    // Act
    await user.keyboard("{Control>}k{/Control}");
    // Assert: the k itself reached the page, not only the Control key's own press
    expect(onKey.mock.calls.some(([e]) => (e as KeyboardEvent).key === "k" && (e as KeyboardEvent).ctrlKey)).toBe(true);
    document.removeEventListener("keydown", onKey);
  });
});

describe("an H-1B or H-2 date on the calendar grid", () => {
  const h2b = createCalendarEvent({
    id: "e2",
    title: "H-2B filing closes: Acme Farms",
    start: new Date(2027, 0, 16),
    end: new Date(2027, 0, 16),
    allDay: true,
    caseId: "case456" as Id<"cases">,
    deadlineType: "h2ApplicationCloses",
    stage: "workVisa",
    isFilingWindow: false,
    daysUntil: 32,
    employerName: "Acme Farms",
    positionTitle: "Landscape laborer",
    caseStatus: "pwd",
  });

  it("is drawn in its own colour, never a PERM stage's colour, and its summary names the stage H-1B and H-2", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<CalendarEvent {...({ event: h2b, title: h2b.title } as unknown as EventProps<CalendarEventType>)} />);
    // Act: focus opens the summary, as hover does
    await user.tab();
    // Assert
    const link = screen.getByRole("link", { name: /H-2B filing closes: Acme Farms/ });
    expect(link.style.getPropertyValue("--event-color")).toBe("var(--stage-work-visa)");
    const names = await screen.findAllByText((_, el) => el?.tagName === "DD" && el.textContent === "H-1B and H-2");
    expect(names.length).toBeGreaterThan(0);
    expect(screen.queryByText("workVisa")).not.toBeInTheDocument();
  });
});

describe("the privacy mask on a calendar deadline", () => {
  it("marks the employer for the mask and leaves what's due readable", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<CalendarEvent {...props} />);
    // Act: the summary opens on focus
    await user.tab();
    // Assert: the pill's employer and the summary's case name are marked; the deadline isn't
    const pill = screen.getByRole("link", { name: /ETA 9089 filing window closes: Acme Corp/ });
    expect([...pill.querySelectorAll("[data-private]")].map((el) => el.textContent)).toEqual(["Acme Corp"]);
    expect(pill.textContent).toContain("ETA 9089 filing window closes");
    const names = await screen.findAllByText("Acme Corp");
    expect(names.every((el) => el.closest("[data-private]"))).toBe(true);
  });
});

describe("an urgent deadline on the calendar grid", () => {
  const due = (daysUntil: number) => {
    const e = createCalendarEvent({ ...event, id: `due-${daysUntil}`, daysUntil });
    return { event: e, title: e.title } as unknown as EventProps<CalendarEventType>;
  };

  it.each([
    [-2, "Late"],
    [0, "Today"],
    [1, "1 day"],
    [5, "5 days"],
  ])("says how close it is in words, %i days out: %s", (daysUntil, words) => {
    // Arrange, Act
    render(<CalendarEvent {...due(daysUntil)} />);
    // Assert: the words sit on the pill itself, under what's due, not only in its colour or the hover summary
    const link = screen.getByRole("link", { name: new RegExp(`^ETA 9089 filing window closes, ${words}: Acme Corp, `) });
    expect(link).toHaveTextContent(new RegExp(`^ETA 9089 filing window closes\\s+${words}\\s+Acme Corp$`));
  });

  it("adds no words to a deadline more than a week out", () => {
    // Arrange, Act
    render(<CalendarEvent {...props} />);
    // Assert
    const link = screen.getByRole("link", { name: /ETA 9089 filing window closes: Acme Corp/ });
    expect(link).toHaveTextContent(/^\s*ETA 9089 filing window closes Acme Corp$/);
  });
});

describe("a recorded step on the calendar grid", () => {
  const filed = createCalendarEvent({ ...event, id: "filed", title: "I-130 filed: Acme Corp", deadlineType: "i130Filed", isFilingWindow: false, daysUntil: -22 });

  it("says how long ago it happened, never that it's late, in the summary and to a screen reader", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<CalendarEvent {...({ event: filed, title: filed.title } as unknown as EventProps<CalendarEventType>)} />);
    // Act
    await user.tab();
    // Assert
    expect(screen.getByRole("link", { name: "I-130 filed: Acme Corp, 22 days ago" })).toBeInTheDocument();
    expect((await screen.findAllByText("22 days ago")).length).toBeGreaterThan(0);
    expect(screen.queryByText(/late/i)).not.toBeInTheDocument();
  });

  it("keeps the same words in the grid's own tooltip", () => {
    expect(eventSentence("I-130 filed", filed)).toBe("I-130 filed, 22 days ago.");
    expect(eventSentence("I-130 filed", { urgency: "done", daysUntil: -1 })).toBe("I-130 filed, 1 day ago.");
    expect(eventSentence("RFE due", { urgency: "overdue", daysUntil: -2 })).toBe("RFE due, 2 days late.");
    expect(eventSentence("Biometrics", { urgency: "urgent", daysUntil: 3 })).toBe("Biometrics, in 3 days.");
  });
});

describe("urgentWords", () => {
  it("is short enough for a pill in a month's square", () => {
    expect([urgentWords(-30), urgentWords(0), urgentWords(1), urgentWords(7)]).toEqual(["Late", "Today", "1 day", "7 days"]);
  });
});


describe("why a date falls where it does", () => {
  const noted = (deadlineType: "eadRenewalOpens" | "eadExpires") => ({
    ...props,
    event: { ...event, id: deadlineType, title: "Work permit renewal opens: Acme", deadlineType, stage: "i485" as const, isFilingWindow: false },
  });

  it("is said in the summary for a kind that has a reason", async () => {
    const user = userEvent.setup();
    render(<CalendarEvent {...noted("eadRenewalOpens")} />);
    await user.tab();
    const [note] = await screen.findAllByTestId("deadline-note");
    expect(note.textContent).toBe(RENEWAL_DEADLINE_NOTES.ead_renewal_opens);
  });

  it("is left out for a card's expiry, which has no window", async () => {
    const user = userEvent.setup();
    render(<CalendarEvent {...noted("eadExpires")} />);
    await user.tab();
    await screen.findAllByText("Stage");
    expect(screen.queryByTestId("deadline-note")).not.toBeInTheDocument();
  });
});
