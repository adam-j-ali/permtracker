// @vitest-environment jsdom
/** The worked example each of four calculators shows before anything is typed: the days its own rules give, gone once a day is typed. */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { annualFeeDue, asylumClock } from "@/lib/asylumClock";
import { clockMarks, datedDay } from "@/lib/asylumClockWords";
import { n400TripsCheck } from "@/lib/perm";
import { presenceAnswer, unlawfulPresence } from "@/lib/unlawfulPresence";
import { lowerFirst } from "@convex/lib/format";
import { longDate, weekdayName } from "@convex/lib/months";

import { AnnualAsylumFeeCheck } from "../AnnualAsylumFeeCheck";
import { AsylumClockCalculator } from "../AsylumClockCalculator";
import { N400PresenceCalculator } from "../N400PresenceCalculator";
import { UnlawfulPresenceCalculator } from "../UnlawfulPresenceCalculator";

const shown = () => document.body.textContent!.replace(/\s+/g, " ");
const set = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("a calculator's worked example", () => {
  it("is the asylum clock's day 150 and day 180, until a filing day is typed", () => {
    render(<AsylumClockCalculator />);
    const marks = clockMarks("2026-03-02", asylumClock({ filedOn: "2026-03-02", today: "2026-04-01" }), "2026-04-01");
    expect(shown()).toContain(`file Form I-765 from ${datedDay(marks.applyOn!)}`);
    expect(shown()).toContain(`issue the card from ${datedDay(marks.cardOn!)}`);
    set("Filing date", "2026-01-10");
    expect(shown()).not.toContain("For example");
  });

  it("is the annual fee's next due day, until a filing day is typed", () => {
    render(<AnnualAsylumFeeCheck />);
    const next = annualFeeDue("2025-03-14", "2026-10-15");
    expect(shown()).toContain(`In this example, the next fee falls due on ${weekdayName(next)}, ${longDate(next)}.`);
    set("Day you filed for asylum", "2025-06-02");
    expect(shown()).not.toContain("For example");
  });

  it("is two trips counted by the naturalization rule, never mixed with the reader's own", () => {
    render(<N400PresenceCalculator />);
    const trips = [
      { left: "2024-06-01", returned: "2024-07-15" },
      { left: "2025-01-10", returned: "2025-02-20" },
    ];
    const check = n400TripsCheck({ path: "five", filingOn: "2026-10-01", trips });
    expect(check.presenceMet).toBe(true);
    expect(shown()).toContain(`${check.presentDays.toLocaleString("en-US")} days in the US of the ${check.needDays} you need`);
    fireEvent.change(screen.getAllByLabelText(/^Left the US/)[0]!, { target: { value: "2025-05-01" } });
    expect(shown()).not.toContain("For example");
    expect(shown()).not.toContain(`${check.presentDays.toLocaleString("en-US")} days in the US`);
  });

  it("is one unlawful presence bar in the calculator's own words, until a date is typed", () => {
    render(<UnlawfulPresenceCalculator />);
    const result = unlawfulPresence({ cameIn: "dated", from: "2025-03-31", left: "2025-12-15", stops: [], today: "2026-10-15" })!;
    const said = presenceAnswer(result, "2025-12-15")!;
    expect(result.kind).toBe("bar");
    expect(shown()).toContain(`In this example, ${lowerFirst(said.verdict)}`);
    expect(shown()).toContain("This holds only if none of the things in the list below is true.");
    set("I-94 end date", "2025-03-01");
    expect(shown()).not.toContain("For example");
    expect(shown()).not.toContain(said.verdict);
  });
});
