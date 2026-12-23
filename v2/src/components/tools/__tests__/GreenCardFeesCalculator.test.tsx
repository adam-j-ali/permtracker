import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { GreenCardFeesCalculator } from "../GreenCardFeesCalculator";

const text = () => (document.body.textContent ?? "").replace(/\s+/g, " ");

describe("GreenCardFeesCalculator", () => {
  it("prices a relative's case at a consulate, without the job's lines", () => {
    render(<GreenCardFeesCalculator />);
    expect(text()).toContain("Petition stage (I-140)");
    fireEvent.click(screen.getByText("A relative"));
    fireEvent.click(screen.getByLabelText(/At a US consulate abroad/));
    // I-130 $675 + visa $325 + affidavit review $120 + immigrant fee $235.
    expect(text()).toContain("USCIS and State fees, total $1,355");
    expect(text()).toContain("22 CFR 22.1, items 32(a) and 34");
    expect(text()).not.toMatch(/I-140|asylum program/i);
    expect(text()).not.toContain("prevailing wage");
  });
});
