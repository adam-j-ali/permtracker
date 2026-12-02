import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { UscisMonthsPicture, type FormStrip } from "../UscisMonthsPicture";

const strip = (months: string[], reached: string | null): FormStrip => ({
  form: "I-485",
  name: "I-485, green card",
  reached,
  href: "/uscis-processing-times/i-485",
  months: months.map((month, i) => ({ month, approved: 0.5 - i * 0.05, closed: 0.02, withdrawn: 0.01, open: 0.47 + i * 0.05, counted: 50000 })),
});

describe("where USCIS is, as a picture", () => {
  it("draws a bar a month, says its figures in words, and marks the month USCIS has reached", () => {
    const { container } = render(<UscisMonthsPicture strips={[strip(["2026-02", "2026-03", "2026-04"], "2026-03")]} />);
    const bars = screen.getAllByRole("img");
    expect(bars).toHaveLength(3);
    expect(bars[1]).toHaveAccessibleName(
      "I-485, filed March 2026: 45% approved, 2% denied or closed, 1% withdrawn, 52% still waiting, of 50,000 cases. USCIS has reached this month",
    );
    expect(bars[1]!.className).toContain("outline-primary");
    expect(bars[0]!.className).not.toContain("outline-primary");
    expect(screen.getByText("March 2026")).toBeTruthy();
    expect(container.querySelector('a[href="/uscis-processing-times/i-485"]')?.textContent).toMatch(/^I.485, green card$/);
  });

  it("names every colour in words in its legend", () => {
    render(<UscisMonthsPicture strips={[strip(["2026-03"], null)]} />);
    for (const word of ["Approved", "Denied or closed", "Withdrawn", "Still waiting", "The month USCIS has reached"]) {
      expect(screen.getByText(word)).toBeTruthy();
    }
  });

  it("steps every other month's label aside on a narrow screen when there are many, never the reached month's", () => {
    const months = Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, "0")}`);
    const { container } = render(<UscisMonthsPicture strips={[strip(months, "2025-02")]} />);
    const labels = [...container.querySelectorAll("li > span:last-child")].slice(0, 12);
    const quiet = labels.map((l) => l.className.includes("max-sm:invisible"));
    expect(quiet.filter(Boolean).length).toBeGreaterThanOrEqual(5);
    expect(quiet[1]).toBe(false);
    expect(quiet[11]).toBe(false);
  });

  it("draws nothing without a form", () => {
    const { container } = render(<UscisMonthsPicture strips={[]} />);
    expect(container.textContent).toBe("");
  });
});
