import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FamilyDateCheck } from "../FamilyDateCheck";

/** A family date against the printed cutoffs: earlier is current, the cutoff day itself isn't, and a U line is shut. */
const newest = {
  bulletinMonth: "2026-12",
  finalAction: { F2A: { worldwide: "01JAN24", mexico: "U" } },
  datesForFiling: { F2A: { worldwide: "01JAN26", mexico: "01JAN26" } },
};
const show = () =>
  render(
    <FamilyDateCheck newest={newest} categories={[{ code: "F2A", label: "F2A", who: "spouses and children of permanent residents" }]} today="2026-12-22" uscisMonth="2026-12" uscisChart="Dates for Filing" />,
  );
const type = (v: string) => fireEvent.change(screen.getByLabelText("Your priority date"), { target: { value: v } });

describe("the family priority date check", () => {
  it("reads the date against both charts, and says which one USCIS files by", () => {
    const { container } = show();
    type("2025-01-01");
    expect(container.textContent).toContain("after the cutoff, Jan 1, 2024");
    expect(container.textContent).toContain("the date lets you file an I-485 in December 2026");
    type("2023-12-31");
    expect(container.textContent).toContain("1 day earlier than the cutoff");
  });
  it("says the cutoff day itself isn't current, and a closed line is closed", () => {
    const { container } = show();
    type("2024-01-01");
    expect(container.textContent).toContain("Your date is the cutoff day itself");
    fireEvent.change(screen.getByLabelText("Country of birth"), { target: { value: "mexico" } });
    expect(container.textContent).toContain("Closed this month");
  });
  it("says so when there's no estimate, and only for a date the cutoff hasn't passed", () => {
    const { container } = show();
    type("2025-01-01");
    expect(container.textContent).toContain("We don't have an estimate");
    type("2023-12-31");
    expect(container.textContent).not.toMatch(/estimate/);
  });
  it("compares nothing for a date still ahead", () => {
    const { container } = show();
    type("2027-01-01");
    expect(container.textContent).toContain("Check the year");
    expect(container.textContent).not.toContain("the cutoff");
  });
});
