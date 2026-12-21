// @vitest-environment jsdom
/**
 * The consulate page's "When will my interview be scheduled?": a month in, the answer out, from State's updates for
 * the kind of case picked, with what the estimate can't say beside it.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { InterviewEstimate } from "../InterviewEstimate";
import type { SchedulingReading } from "@/lib/consular/interviewEstimate";

afterEach(cleanup);

const monthly = (pairs: [string, string | null][]): SchedulingReading[] => pairs.map(([asOf, month]) => ({ asOf, month }));
const READINGS = {
  // Twelve months back one month of cases a month: a steady pace of 1.
  employment: monthly([
    ["2025-11-06", "2025-04"],
    ["2026-05-06", "2025-10"],
    ["2026-11-06", "2026-04"],
  ]),
  family: monthly([
    ["2025-11-06", "2024-03"],
    ["2026-05-06", "2024-03"],
    ["2026-11-06", "2024-03"],
  ]),
  immediate: monthly([["2026-11-06", null]]),
};

function ask(month: string, kind?: string) {
  render(<InterviewEstimate post="Mumbai" readings={READINGS} />);
  if (kind) fireEvent.change(screen.getByRole("combobox", { name: "Kind of case" }), { target: { value: kind } });
  fireEvent.change(screen.getByLabelText("Month your case was documentarily complete"), { target: { value: month } });
  return screen.getByRole("region", { name: "When will my interview be scheduled?" });
}

describe("InterviewEstimate", () => {
  it("says nothing until a month is put in", () => {
    const box = ask("");
    expect(within(box).queryByText(/NVC should schedule your interview/)).toBeNull();
  });

  it("a later case gets its months, the month being scheduled and a bar to its own", () => {
    const box = ask("2026-08");
    expect(within(box).getByText("March 2027")).toBeTruthy();
    expect(box.textContent).toMatch(/is scheduling employment immigrant visa interviews for cases documentarily qualified in April 2026/);
    expect(box.textContent).toMatch(/Your case is predicted to be scheduled around March 2027\./);
    expect(box.textContent).not.toMatch(/\b0 months\b/);
    expect(within(box).getByRole("figure", { name: "From April 2026, being scheduled, to August 2026, yours" })).toBeTruthy();
  });

  it("an earlier case is being scheduled now", () => {
    const box = ask("2026-02");
    expect(within(box).getByText("Being scheduled now")).toBeTruthy();
  });

  it("a queue that hasn't moved gets no month", () => {
    const box = ask("2025-01", "family");
    expect(within(box).getByText("No estimate: the queue hasn't moved")).toBeTruthy();
    expect(box.textContent).toMatch(/family preference cases complete in March 2024 at Mumbai for 12 months/);
  });

  it("a kind of case State shows no month for says so", () => {
    const box = ask("2026-08", "immediate");
    expect(within(box).getByText("No month shown")).toBeTruthy();
  });

  it("always says what it can't: the consulate sets the day, and the priority date must be current", () => {
    const box = ask("2026-08");
    expect(box.textContent).toMatch(/The consulate sets its day/);
    expect(within(box).getByRole("link", { name: "visa bulletin" }).getAttribute("href")).toBe("/visa-bulletin");
  });
});

describe("InterviewEstimate during State's interview pause", () => {
  it("says above the answer that interviews are paused and the month is for once they resume", () => {
    render(<InterviewEstimate post="Mumbai" readings={READINGS} pausedSince="about August 25, 2026" />);
    fireEvent.change(screen.getByLabelText("Month your case was documentarily complete"), { target: { value: "2026-02" } });
    const box = screen.getByRole("region", { name: "When will my interview be scheduled?" });
    expect(box.textContent).toMatch(/paused at most consulates since about August 25, 2026, with no end date named/);
    expect(box.textContent).toMatch(/once they resume/);
  });

  it("says nothing of a pause when there's none", () => {
    const box = ask("2026-02");
    expect(box.textContent).not.toMatch(/paused/);
  });
});
