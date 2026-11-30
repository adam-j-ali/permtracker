import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { I130Section } from "../I130Section";
import { CaseBasisChoice } from "../CaseBasisChoice";

describe("I130Section", () => {
  it("offers every family category and the I-130's dates and receipt number", () => {
    render(<I130Section values={{ caseBasis: "family" }} onChange={vi.fn()} />);
    const select = screen.getByLabelText("Family category") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["", "IR", "F1", "F2A", "F2B", "F3", "F4"]);
    for (const label of ["I-130 filed", "I-130 receipt date", "I-130 receipt number", "I-130 approved", "I-130 denied"]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
  });

  it("says what the category means for the wait", () => {
    const { rerender } = render(<I130Section values={{ caseBasis: "family", familyCategory: "IR" }} onChange={vi.fn()} />);
    expect(screen.getByText(/doesn't wait in the visa bulletin/)).toBeInTheDocument();
    rerender(<I130Section values={{ caseBasis: "family", familyCategory: "F4" }} onChange={vi.fn()} />);
    expect(screen.getByText(/waits in the F4 line of the family visa bulletin/)).toBeInTheDocument();
  });

  it("sends the category picked", () => {
    const onChange = vi.fn();
    render(<I130Section values={{ caseBasis: "family" }} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Family category"), { target: { value: "F2B" } });
    expect(onChange).toHaveBeenCalledWith("familyCategory", "F2B");
  });
});

describe("CaseBasisChoice", () => {
  it("offers both bases on a new case, employment picked by default, and sends the one picked", () => {
    const onPick = vi.fn();
    render(<CaseBasisChoice mode="add" basis={undefined} onPick={onPick} />);
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios.map((r) => r.value)).toEqual(["employment", "family"]);
    expect(radios[0]!.checked).toBe(true);
    fireEvent.click(radios[1]!);
    expect(onPick).toHaveBeenCalledWith("family");
  });

  it("shows a saved case's basis without a control", () => {
    render(<CaseBasisChoice mode="edit" basis="family" onPick={vi.fn()} />);
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.getByTestId("case-basis").textContent).toContain("Family-based case.");
  });
});
