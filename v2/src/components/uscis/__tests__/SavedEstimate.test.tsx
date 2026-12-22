import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SavedEstimate } from "../SavedEstimate";

const TODAY = "2026-12-22";
const estimate = { on: "2026-12-20", days: 77, stepDays: 6, step: "Interview scheduled", decisionOn: "2027-03-07", moved: { days: 25, since: "2026-11-20" } };
const text = (saved: Parameters<typeof SavedEstimate>[0]["saved"], whose?: "your" | "the") =>
  render(<SavedEstimate thing="I-485" saved={saved} today={TODAY} whose={whose} />).container.textContent!.replace(/\s+/g, " ");

describe("what a save kept of a USCIS account, on the case page", () => {
  it("the day the estimate comes to, counted from today, how it moved, the next step and the day it was read", () => {
    const t = text({ estimate });
    expect(t).toContain("USCIS's own estimate for your I-485: a decision around Mar 7, 2027");
    expect(t).toContain("About 75 days from today.");
    expect(t).toContain("25 days later than its estimate on Nov 20, 2026.");
    expect(t).toContain("Interview scheduled, about 6 days from Dec 20, 2026.");
    expect(t).toContain("Read from your USCIS account Dec 20, 2026.");
  });

  it("an estimate that ran out says so and counts nothing ahead", () => {
    const t = text({ estimate: { ...estimate, days: 1, decisionOn: "2026-12-21", moved: null } }, "the");
    expect(t).toContain("USCIS's own estimate for the I-485 ran out on Dec 21, 2026");
    expect(t).not.toMatch(/from today|later than/);
  });

  it("an open request leads with the date to answer by, and one past its date never reads as time left", () => {
    expect(text({ evidence: { on: TODAY, dueOn: "2027-01-11" } })).toContain("USCIS asked for evidence on your I-485: answer by Jan 11, 2027 20 days from today.");
    const past = text({ evidence: { on: "2026-11-01", dueOn: "2026-12-01" } });
    expect(past).toContain("the date it gave has passed");
    expect(past).not.toContain("answer by");
    expect(text({ evidence: { on: TODAY, dueOn: null } })).toContain("The date printed on the letter is the one that counts.");
  });

  it("nothing saved, nothing shown", () => {
    render(<SavedEstimate thing="I-485" saved={{}} today={TODAY} />);
    expect(screen.queryByText(/USCIS/)).toBeNull();
  });
});
