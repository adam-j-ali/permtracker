import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FormFacts } from "../FormFacts";

describe("FormFacts", () => {
  it("links USCIS's checklist where the form has one", () => {
    render(<FormFacts form="I-539" editions={null} today="2026-12-25" />);
    expect(screen.getByText("What to send")).toBeTruthy();
    expect(screen.getByRole("link", { name: /checklist for the I-539/ }).getAttribute("href")).toBe("https://www.uscis.gov/i-539Checklist");
  });

  it("says nothing about a checklist where there's none", () => {
    const { container } = render(<FormFacts form="I-130" editions={null} today="2026-12-25" />);
    expect(container.textContent).not.toMatch(/checklist|What to send/i);
  });
});
