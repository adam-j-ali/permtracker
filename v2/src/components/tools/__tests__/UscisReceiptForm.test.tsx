// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { UscisReceiptForm } from "../UscisReceiptForm";

/**
 * The receipt box. USCIS's Case Status API page bars a vendor from submitting a receipt number for anyone who isn't
 * its user without their express consent, so the box says whose number to enter, and the field reads that out.
 */
const CONSENT = "Enter only your own receipt number, or one its owner has asked you to check. By looking it up, you confirm that.";

describe("the USCIS receipt box", () => {
  for (const live of [true, false]) {
    it(`says whose receipt number to enter, tied to the field (${live ? "live" : "decode only"})`, () => {
      render(<UscisReceiptForm live={live} />);
      const line = screen.getByText(CONSENT);
      const field = screen.getByLabelText("Your USCIS receipt number");
      expect(field.getAttribute("aria-describedby")?.split(" ")).toContain(line.id);
    });
  }
});

describe("the USCIS receipt box reads the number as it's typed (RT1, Nov 25 2026)", () => {
  const field = () => screen.getByLabelText("Your USCIS receipt number") as HTMLInputElement;
  const hint = () => document.getElementById(field().getAttribute("aria-describedby")!.split(" ")[0]!)!.textContent ?? "";

  it("names the office from three letters and counts what's left", () => {
    render(<UscisReceiptForm />);
    fireEvent.change(field(), { target: { value: "lin26" } });
    expect(hint()).toMatch(/Nebraska Service Center/);
    expect(hint()).toMatch(/fiscal year 2026/);
    expect(hint()).toMatch(/8 more digits/);
  });

  it("names the first character that can't belong, and offers the one-tap fix for a usual typo", () => {
    render(<UscisReceiptForm />);
    fireEvent.change(field(), { target: { value: "LIN26O4214850" } });
    expect(hint()).toMatch(/Character 6 should be a digit/);
    fireEvent.click(screen.getByRole("button", { name: "Use LIN2604214850" }));
    expect(field().value).toBe("LIN2604214850");
    expect(hint()).not.toMatch(/should be/);
  });

  it("tells an A-number apart from a receipt", () => {
    render(<UscisReceiptForm />);
    fireEvent.change(field(), { target: { value: "A123456789" } });
    expect(hint()).toMatch(/A-number/);
  });

  it("reads an A-number written with dashes as an A-number, never as a DOL number", () => {
    render(<UscisReceiptForm />);
    fireEvent.change(field(), { target: { value: "A-123-456-789" } });
    expect(hint()).toMatch(/A-number/);
    expect(hint()).not.toMatch(/Department of Labor/);
  });

  it("still routes a DOL number to the PERM page", () => {
    render(<UscisReceiptForm />);
    fireEvent.change(field(), { target: { value: "G-100-26125-868956" } });
    expect(hint()).toMatch(/Department of Labor number/);
  });
});

describe("the compact receipt box at the top of an article (Nov 29 2026)", () => {
  it("waits to show the help line until something is typed, and always shows the consent line", () => {
    render(<UscisReceiptForm compact />);
    const field = screen.getByLabelText("Your USCIS receipt number");
    expect(document.body.textContent).not.toContain("It's at the top of every I-797 notice");
    expect(document.body.textContent).toContain("Enter only your own receipt number");
    fireEvent.change(field, { target: { value: "EAC" } });
    expect(document.body.textContent).toContain("Vermont Service Center");
  });
});
