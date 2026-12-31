import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CALCULATOR_PAGES, DATA_MENU_FOOTER } from "@/lib/siteMap";

import CalculatorsPage from "../page";

/**
 * The Data menu and the Data hub said "All 25 calculators" while this page opened with "22 calculators about your
 * case, 4 explorers" (Nov 10 2026): its explorers list held a data page (H-1B salaries) the site map doesn't count
 * as a calculator. One count, the site map's, wherever a reader sees one.
 */
describe("the calculators page's count", () => {
  it("opens with the site map's number of calculators", () => {
    render(<CalculatorsPage />);
    const lede = screen.getByText(/calculators on the government/);
    expect((lede.textContent ?? "").match(/\d+/g)!.map(Number)).toEqual([CALCULATOR_PAGES.length]);
  });

  it("agrees with the Data menu's own line", () => {
    const menu = DATA_MENU_FOOTER.find((p) => p.href === "/calculators");
    expect(menu?.name).toBe(`All ${CALCULATOR_PAGES.length} calculators`);
  });

  it("counts a row that isn't a calculator as a page, under its own question", () => {
    render(<CalculatorsPage />);
    const card = screen.getByRole("link", { name: /H-1B salary lookup/ }).closest("details")!;
    expect(card.querySelector("summary")!.textContent).toMatch(/What's usual in my field\?.*\d+ pages/);
  });
});
