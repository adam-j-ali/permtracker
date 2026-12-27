import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { YourTimeline } from "../YourTimeline";

const TODAY = "2026-12-22";
const DONE = { pwdFilingDate: "2025-01-10", pwdDeterminationDate: "2025-07-09", eta9089FilingDate: "2025-09-01", eta9089CertificationDate: "2026-11-01" };
const fold = () => screen.getByRole("heading", { level: 3 }).closest("details")!;
const rows = () => screen.getAllByRole("listitem").map((li) => li.textContent?.replace(/\s+/g, " ").trim());

describe("how long each step of a person's own case took", () => {
  it("counts decided steps whole, the pending one so far, and says how long it's been in all", () => {
    render(<YourTimeline caseData={{ ...DONE, i140FilingDate: "2026-12-01" }} today={TODAY} />);
    expect(rows()).toEqual([
      "Wage request 180 days Jan 10, 2025 to Jul 9, 2025",
      "PERM 426 days Sep 1, 2025 to Nov 1, 2026",
      "I-140 21 days so far Since Dec 1, 2026",
    ]);
    expect(fold()).toHaveTextContent("It's been 1 year, 11 months since your wage request was filed on January 10, 2025.");
  });

  it("names a denial, and counts nothing on from today once no step is pending", () => {
    render(<YourTimeline caseData={{ ...DONE, eta9089CertificationDate: undefined, eta9089DenialDate: "2026-11-01" }} today={TODAY} />);
    expect(rows()[1]).toBe("PERM 426 days Sep 1, 2025 to Nov 1, 2026, denied");
    expect(fold()).not.toHaveTextContent(/It's been|so far/);
  });

  it("leaves a single filed step to the months alone, drawn once they're opened, with only the rows that hold a date", () => {
    const one = { eta9089FilingDate: "2026-06-15" };
    render(<YourTimeline caseData={one} today={TODAY} />);
    expect(rows).toThrow();
    expect(screen.queryByRole("region")).toBeNull();
    const months = fold();
    expect(months).toHaveTextContent("Your timeline, month by month");
    months.open = true;
    fireEvent(months, new Event("toggle"));
    expect(within(months).getByRole("region", { name: /^Case timeline by month/ })).toBeInTheDocument();
    expect([...months.querySelectorAll("[data-stage-lane]")].map((l) => l.getAttribute("data-stage-lane"))).toEqual(["eta9089"]);
  });

  it("draws nothing before a step is filed", () => {
    expect(render(<YourTimeline caseData={{}} today={TODAY} />).container).toBeEmptyDOMElement();
  });
});
