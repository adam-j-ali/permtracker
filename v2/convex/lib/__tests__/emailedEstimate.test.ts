import { describe, expect, it } from "vitest";

import { estimateMovedLine, type EmailedEstimate } from "../emailedEstimate";

const was: EmailedEstimate = { step: "i485", basis: "reported", from: "2027-02-01", to: "2027-04-03", on: "2026-12-14" };
const line = (now: Partial<EmailedEstimate>, before: Partial<EmailedEstimate> = {}) => {
  const { on: _on, ...rest } = { ...was, ...now };
  return estimateMovedLine({ ...was, ...before }, rest);
};

describe("the Monday email's 'estimate moved' line", () => {
  it("puts the new range beside the old one, with the day of the email that gave it", () => {
    expect(line({ from: "2027-03-08", to: "2027-05-10" })).toBe(
      "This estimate moved later. Now: Mar 8, 2027 to May 10, 2027. In our Monday, December 14 email: Feb 1, 2027 to Apr 3, 2027.",
    );
    expect(line({ from: "2027-01-04", to: "2027-04-03" })).toMatch(/^This estimate moved earlier\. /);
    expect(line({ from: "2027-01-04", to: "2027-05-10" })).toMatch(/^This estimate changed\. /);
    expect(line({ from: "2027-05-10", to: "2027-05-10" })).toContain("Now: around May 10, 2027.");
  });

  it("says nothing for a move within the figures' own rounding", () => {
    expect(line({})).toBeNull();
    expect(line({ from: "2027-02-08", to: "2027-04-10" })).toBeNull();
    expect(line({ from: "2027-02-08", to: "2027-04-11" })).not.toBeNull();
    // USCIS posts in half months: either range read from its posting moves by 15 days on rounding alone.
    expect(line({ basis: "posted", to: "2027-04-18" })).toBeNull();
    expect(line({ to: "2027-04-18" }, { basis: "posted" })).toBeNull();
    expect(line({ basis: "posted", to: "2027-04-19" })).not.toBeNull();
    // Premium's clock is a day in the regulations.
    expect(line({ basis: "premium", to: "2027-04-04" }, { basis: "premium" })).not.toBeNull();
  });

  it("says nothing the first time, or about another step", () => {
    const { on: _on, ...now } = { ...was, to: "2028-01-01" };
    expect(estimateMovedLine(null, now)).toBeNull();
    expect(line({ step: "i140", to: "2028-01-01" })).toBeNull();
  });
});
