// @vitest-environment jsdom
/** The calculator's court count: the rule is tested in src/lib/__tests__/asylumCourtClock.test.ts, the wiring here. */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/readerToday", () => ({ readerToday: () => "2026-12-22" }));

import { AsylumClockCalculator } from "../AsylumClockCalculator";

const set = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const pick = (name: string) => fireEvent.click(screen.getByText(name));

function inCourt() {
  const { container } = render(<AsylumClockCalculator />);
  pick("In immigration court");
  set("Filing date", "2026-01-10");
  pick("Count from my court hearings");
  return () => container.textContent!.replace(/\s+/g, " ");
}

describe("counting a court case from its hearings", () => {
  it("is offered for a case first filed with USCIS too, which may have been sent to court", () => {
    render(<AsylumClockCalculator />);
    expect(screen.getByText("Did USCIS send a recommended approval?")).toBeInTheDocument();
    pick("Count from my court hearings");
    expect(screen.getByLabelText("Day of the hearing")).toBeInTheDocument();
    expect(screen.queryByText("Did USCIS send a recommended approval?")).toBeNull();
  });

  it("counts nothing until a hearing or a decision is typed", () => {
    // A filing date alone would read as a clock nothing has stopped.
    expect(inCourt()()).not.toMatch(/clock is at \d/i);
  });

  it("asks for a held hearing's code before it counts, then counts by it", () => {
    const text = inCourt();
    set("Day of the hearing", "2026-03-01");
    expect(text()).toContain("We can't count your work permit days yet. Add the adjournment code for the hearing on March 1, 2026.");
    set("Adjournment code", "01");
    // January 10 to March 1 2026 is 50 days.
    expect(text()).toContain("your clock stopped at 50 days, at the hearing on March 1, 2026");
    expect(text()).toContain("No day while the clock is stopped");
    expect(text()).not.toContain("Enter the day your application was filed");
    pick("Add a hearing");
    fireEvent.change(screen.getAllByLabelText("Day of the hearing")[1]!, { target: { value: "2026-06-01" } });
    fireEvent.change(screen.getAllByLabelText("Adjournment code")[1]!, { target: { value: "13" } });
    // June 1 to December 22 is 204 more.
    expect(text()).toContain("your clock is at 254 days");
  });

  it("stops at the judge's decision, adds the days on appeal after a remand, and refuses a decision before the filing", () => {
    const text = inCourt();
    set(/^Judge decided the case/, "2026-05-10");
    // January 10 to May 10 is 120 days.
    expect(text()).toContain("Your work permit clock stopped at 120 days");
    set(/^Sent back by a higher court/, "2026-06-09");
    // 30 on appeal, and June 9 to December 22 is 196: 346 in all.
    expect(text()).toContain("your clock is at 346 days");
    expect(text()).toContain("That includes 30 days on appeal");
    set(/^Judge decided the case/, "2026-01-01");
    expect(text()).toContain("The judge can't decide the case before the I-589 was filed");
    expect(text()).not.toContain("your clock is at");
  });
});

describe("8A and 8B, whose effect turns on a change of venue", () => {
  it("asks whether the judge moved the case, and counts by the answer", () => {
    const text = inCourt();
    set("Day of the hearing", "2026-03-01");
    expect(screen.queryByText("Did the judge move the case to another court?")).toBeNull();
    set("Adjournment code", "8A");
    expect(screen.getByRole("group", { name: "Did the judge move the case to another court?" })).toBeInTheDocument();
    expect(text()).toContain("your clock stopped at 50 days");
    pick("Yes");
    // January 10 to December 22 2026 is 346 days.
    expect(text()).toContain("your clock is at 346 days");
    expect(screen.getByLabelText("Adjournment code")).toHaveValue("8A");
    pick("No");
    expect(text()).toContain("your clock stopped at 50 days");
  });
});

describe("a person with no court case", () => {
  it("sees no court box, no court question and no word on the court's count", () => {
    const { container } = render(<AsylumClockCalculator />);
    set("Filing date", "2026-06-01");
    expect(screen.queryByLabelText("Day of the hearing")).toBeNull();
    expect(screen.queryByLabelText("Adjournment code")).toBeNull();
    expect(container.textContent).not.toContain("800-898-7180");
  });
});

describe("whose count matters", () => {
  it("is said once for a case in court, with the way to have it corrected", () => {
    const text = inCourt();
    set("Day of the hearing", "2026-03-01");
    set("Adjournment code", "13");
    expect(text().split("The count here is ours.")).toHaveLength(2);
    expect(text().split("800-898-7180")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "ask in writing to have it corrected" })).toHaveAttribute("href", "https://www.justice.gov/eoir/asylum-ead-clock-requests");
  });
});

describe("what's typed", () => {
  it("never leaves the browser: no request, no beacon, nothing kept and no change of address", () => {
    const fetched = vi.fn();
    const beacon = vi.fn();
    vi.stubGlobal("fetch", fetched);
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { sendBeacon: beacon }));
    const opened = vi.spyOn(XMLHttpRequest.prototype, "open");
    const kept = vi.spyOn(Storage.prototype, "setItem");
    const address = location.href;
    try {
      const text = inCourt();
      set("Day of the hearing", "2026-03-01");
      set("Adjournment code", "8B");
      pick("Yes");
      set(/^Judge decided the case/, "2026-05-10");
      set(/^Sent back by a higher court/, "2026-06-09");
      set(/^Work permit's end date/, "2027-09-01");
      expect(text()).toContain("your clock is at 346 days");
      for (const spy of [fetched, beacon, opened, kept]) expect(spy).not.toHaveBeenCalled();
      expect(location.href).toBe(address);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });
});

describe("a card's end date", () => {
  const ends = (day: string) => {
    const { container } = render(<AsylumClockCalculator />);
    set(/^Work permit's end date/, day);
    return container.textContent!.replace(/\s+/g, " ");
  };
  it("gives the first day to renew, 180 days before, and never an extension", () => {
    // September 1 2027 less 180 days is March 5 2027.
    expect(ends("2027-09-01")).toContain("USCIS suggests filing the renewal from Friday, March 5, 2027.");
  });
  it("says now inside the 180 days", () => {
    expect(ends("2027-03-01")).toContain("You can file the renewal now.");
  });
  it("says a past card has ended", () => {
    expect(ends("2026-12-01")).toContain("This card ended on Tuesday, December 1, 2026.");
  });
});

describe("a day that has passed", () => {
  // Today is December 22, 2026.
  it("is the real day 180 when nothing stopped the clock, never today", () => {
    const { container } = render(<AsylumClockCalculator />);
    set("Filing date", "2026-01-10");
    const text = container.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("A card can be issued from Jul 9, 2026");
    expect(text).toContain("File the I-765 from Jun 9, 2026");
    expect(text).toContain("166 days past");
    expect(text).not.toContain("Dec 22, 2026");
  });

  it("isn't guessed once hearings stopped the clock along the way", () => {
    const text = inCourt();
    set("Day of the hearing", "2026-03-01");
    set("Adjournment code", "01");
    pick("Add a hearing");
    fireEvent.change(screen.getAllByLabelText("Day of the hearing")[1]!, { target: { value: "2026-06-01" } });
    fireEvent.change(screen.getAllByLabelText("Adjournment code")[1]!, { target: { value: "13" } });
    expect(text()).toContain("your clock is at 254 days");
    expect(text()).toContain("The 180 days have run");
    expect(text()).not.toMatch(/issued from (Jul|Dec)/);
  });
});
