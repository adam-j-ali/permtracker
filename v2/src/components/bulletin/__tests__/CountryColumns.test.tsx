import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CountryColumns } from "../CountryColumns";

const COUNTRIES = [
  { key: "worldwide", label: "All other countries" },
  { key: "mexico", label: "Mexico" },
] as const;

describe("a bulletin table on a phone", () => {
  it("keeps every column in the page and follows one pick across the page's tables", () => {
    const { container } = render(
      <>
        <CountryColumns countries={COUNTRIES}>
          <p data-col="mexico">May 22, 2026</p>
        </CountryColumns>
        <CountryColumns countries={COUNTRIES}>
          <p data-col="mexico">Current</p>
        </CountryColumns>
      </>,
    );
    const [first, second] = screen.getAllByRole("combobox", { name: "Country of birth" }) as HTMLSelectElement[];
    expect(first!.value).toBe("worldwide");
    fireEvent.change(first!, { target: { value: "mexico" } });
    expect(second!.value).toBe("mexico");
    for (const box of container.querySelectorAll(":scope > div")) expect(box.className).toContain("not([data-col=mexico])");
    expect(screen.getByText("May 22, 2026")).toBeInTheDocument();
  });
});
