import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { CaseKindChoice } from "../CaseKindChoice";
import { WorkVisaSection } from "../WorkVisaSection";

// Each date below is worked by hand from the rule cited in convex/lib/perm/calculators/h1b.ts and h2.ts.

describe("the H-1B section", () => {
  it("says what each date sets, from the regulations' rules", () => {
    render(
      <WorkVisaSection
        kind="h1b"
        values={{ lcaStartDate: "2027-10-01", lcaEndDate: "2031-01-01", h1bStartDate: "2027-10-01", h1bFirstStatusDate: "2024-10-01", h1bRecapturedDays: 45 }}
      />,
    );
    expect(screen.getAllByText("The LCA can be filed from April 1, 2027.")).toHaveLength(1);
    expect(screen.getByText("The certification covers work through October 1, 2030.")).toBeInTheDocument();
    expect(screen.getByText("The petition can be filed from April 1, 2027.")).toBeInTheDocument();
    expect(screen.getByText(/The period can run through September 30, 2030 at most\./)).toBeInTheDocument();
    expect(screen.getByText("The six years end November 14, 2030.")).toBeInTheDocument();
  });

  it("keeps a box's own hint while a date is half typed or not a real day", () => {
    render(<WorkVisaSection kind="h1b" values={{ h1bStartDate: "2027-02-30" }} />);
    expect(screen.getByText("The first day of the stay the petition asks for")).toBeInTheDocument();
  });

  it("takes the days abroad as a whole number, and a cleared box as none", () => {
    const onChange = vi.fn();
    render(<WorkVisaSection kind="h1b" values={{ h1bRecapturedDays: 3 }} onChange={onChange} />);
    const box = screen.getByLabelText(/Days recaptured abroad/);
    fireEvent.change(box, { target: { value: "12" } });
    expect(onChange).toHaveBeenLastCalledWith("h1bRecapturedDays", 12);
    fireEvent.change(box, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith("h1bRecapturedDays", undefined);
  });
});

describe("the H-2 section", () => {
  it("gives an H-2B case its application window from the date of need", () => {
    render(<WorkVisaSection kind="h2b" values={{ h2DateOfNeed: "2027-04-01" }} />);
    expect(screen.getByText("The application goes to DOL from January 1, 2027 to January 16, 2027.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e.g., H-400-26001-123456")).toBeInTheDocument();
  });

  it("gives an H-2A case its job order window and application day", () => {
    render(<WorkVisaSection kind="h2a" values={{ h2DateOfNeed: "2027-04-01", h2FirstStatusDate: "2027-04-01" }} />);
    expect(
      screen.getByText("The job order goes to the state from January 16, 2027 to January 31, 2027, and the application to DOL by February 15, 2027."),
    ).toBeInTheDocument();
    expect(screen.getByText("Three years in H-2 status end March 31, 2030.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e.g., H-300-26001-123456")).toBeInTheDocument();
  });
});

describe("the kind picker", () => {
  it("offers the four kinds on a new case and reports the pick", () => {
    const onPick = vi.fn();
    render(<CaseKindChoice mode="add" kind="green-card" onPick={onPick} />);
    expect(screen.getAllByRole("radio")).toHaveLength(4);
    expect(screen.getByRole("radio", { name: "Green card" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "H-2B" }));
    expect(onPick).toHaveBeenCalledWith("h2b");
  });

  it("names a saved case's kind without a control", () => {
    render(<CaseKindChoice mode="edit" kind="h1b" onPick={() => {}} />);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByTestId("case-kind")).toHaveTextContent("H-1B case. Chosen when the case was made.");
  });
});
