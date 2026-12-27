// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { shortDate } from "@convex/lib/months";
import { getAllDateConstraints } from "@/lib/forms/date-constraints";

import { DateInput } from "../DateInput";
import { askForAValue } from "../notYetAValue";

const FILED = "2026-01-21";
const { min: FIRST, max: LAST } = getAllDateConstraints({ eta9089FilingDate: FILED }).eta9089AuditDate!;

/** The audit letter's box in a form that checks itself, as the recruitment guide's does. */
const show = (held = "") =>
  render(
    <form aria-label="case" noValidate>
      <DateInput aria-label="Audit letter" value={held} minDate={FIRST} maxDate={LAST} />
    </form>,
  );
const type = (day: string) => fireEvent.change(screen.getByLabelText("Audit letter"), { target: { value: day } });
const stopped = () => {
  let held = false;
  act(() => void (held = askForAValue(screen.getByRole<HTMLFormElement>("form", { name: "case" }))));
  return held;
};

describe("a save of a day its rule doesn't allow", () => {
  it("is stopped, with the reason under the box and what was typed kept", () => {
    show();
    type(FILED);
    expect(stopped()).toBe(true);
    expect(screen.getByRole("alert")).toHaveTextContent(`Date must be on or after ${shortDate(FIRST!)}.`);
    expect(screen.getByLabelText("Audit letter")).toHaveValue(FILED);
  });

  it("goes through once the day is the rule's first one", () => {
    show();
    type(FILED);
    stopped();
    type(FIRST!);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(stopped()).toBe(false);
  });

  it("goes through with a day the case already held, so the rest of the page can be saved", () => {
    show(FILED);
    expect(stopped()).toBe(false);
  });
});
