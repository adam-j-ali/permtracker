import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { OutcomeMix } from "../OutcomeMix";

afterEach(() => vi.unstubAllGlobals());

const quarters = Array.from({ length: 40 }, (_, i) => ({
  quarter: `${2016 + Math.floor(i / 4)}-Q${(i % 4) + 1}`,
  total: 20_000 + i,
  certifiedPct: 90,
  deniedPct: 4,
  withdrawnPct: 6,
}));

describe("every quarter's figures, a page at a time", () => {
  it("keeps all 40 quarters in the page, shows 25, and offers the pager", () => {
    // Arrange
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
    // Act
    const { container } = render(<OutcomeMix quarters={quarters} />);
    // Assert
    const body = container.querySelector("details tbody") as HTMLElement;
    expect(body.querySelectorAll("tr")).toHaveLength(40);
    expect(container.querySelector("details style")?.textContent).toContain(`#${body.id} > :nth-child(n+26)`);
    expect(screen.getByRole("navigation", { name: "Pages of quarters" })).toHaveTextContent("1 to 25 of 40 quarters");
  });
});
