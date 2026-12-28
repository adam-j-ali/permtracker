import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PremiumClock } from "../PremiumClock";

/** The premium I-140 clock: a receipt day and a classification give the day USCIS must act by (premiumActionDeadline). */

const fill = (value: string) => fireEvent.change(screen.getByLabelText("The day USCIS received it"), { target: { value } });

describe("the premium processing clock", () => {
  it("says nothing until a day is entered", () => {
    render(<PremiumClock />);
    expect(screen.queryByText(/by then USCIS approves/)).toBeNull();
  });

  it("names the day for most classifications: 15 business days, Thanksgiving skipped", () => {
    render(<PremiumClock />);
    fill("2026-11-23");
    expect(screen.getByText(/Tuesday, December 15, 2026/)).toBeTruthy();
    expect(screen.getByText(/refunds the premium fee/)).toBeTruthy();
  });

  it("starts the 45-day count when USCIS has everything it needs, per 8 CFR 106.4(f)(2)(ii)", () => {
    render(<PremiumClock />);
    expect(screen.getByText(/your answer to its request for evidence/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /national interest waiver/ }));
    expect(screen.getByText(/everything it needs to decide/)).toBeTruthy();
    expect(screen.getByText(/106\.4\(f\)\(2\)/)).toBeTruthy();
  });

  it("counts 45 for EB-1C and national interest waivers", () => {
    render(<PremiumClock />);
    fill("2026-11-23");
    fireEvent.click(screen.getByRole("button", { name: /national interest waiver/ }));
    expect(screen.getByText(/Monday, February 1, 2027/)).toBeTruthy();
  });

  it("leads with the likely days for a 15-day I-140, and only that", () => {
    render(<PremiumClock everyForm usual={[7, 13]} />);
    fill("2026-12-28");
    expect(screen.getByText(/January 7, 2027 to January 15, 2027/)).toBeTruthy();
    expect(screen.getByText(/Wednesday, January 20, 2027/)).toBeTruthy();
    for (const name of [/an I-129/, /student's I-765/, /EB-1C or NIW/]) {
      fireEvent.click(screen.getByRole("button", { name }));
      expect(screen.queryByText(/approved then/)).toBeNull();
    }
  });

  it("opens on the day and form in the address, and keeps both there", () => {
    window.history.replaceState(null, "", "/premium-processing?received=2026-12-28&form=e13OrNiw&quarter=2026Q3#clock");
    render(<PremiumClock everyForm inAddress usual={[7, 13]} />);
    expect(screen.getAllByText(/March 4, 2027/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /most I-140s/ }));
    expect(window.location.search + window.location.hash).toBe("?received=2026-12-28&quarter=2026Q3#clock");
    window.history.replaceState(null, "", "/");
  });

  it("cites USCIS's page and says the count restarts after a request for evidence", () => {
    render(<PremiumClock />);
    expect(screen.getByText(/last reviewed November 10, 2026/)).toBeTruthy();
    expect(screen.getAllByText(/request for evidence/).length).toBeGreaterThan(0);
  });
});
