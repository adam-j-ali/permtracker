import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { I485ReleaseChange, changeWords, headline } from "../I485ReleaseChange";
import { buildI485Change } from "@/lib/i485/change";

const r = (as_of: string, country: string, category: string, pd_year: string, c: number, s = 0) => ({ as_of, country, category, pd_year, c, s });
// USCIS's own October and November 2026 figures for EB-2 rest of the world, available.
const TABLE = buildI485Change([
  r("2026-10-05", "Rest of the World", "EB2", "2023", 6862),
  r("2026-11-09", "Rest of the World", "EB2", "2023", 6037),
  r("2026-10-05", "Rest of the World", "EB2", "2024", 17620),
  r("2026-11-09", "Rest of the World", "EB2", "2024", 15567),
]);

describe("since USCIS's last I-485 release", () => {
  it("says how the reader's line moved, year by year, in words", () => {
    render(<I485ReleaseChange change={TABLE} country="Rest of the World" category="EB2" categoryLabel="EB-2 advanced degree" />);
    expect(screen.getByText(/EB-2 advanced degree, Rest of the World: 2,878 fewer applications pending on November 9, 2026 than on October 5, 2026/)).toBeTruthy();
    const rows = screen.getAllByRole("row").map((row) => row.textContent?.replace(/\s+/g, " ").trim());
    expect(rows).toContain("2023 6,862 6,037 825 fewer");
    expect(rows).toContain("2024 17,620 15,567 2,053 fewer");
    expect(rows).toContain("All years 24,482 21,604 2,878 fewer");
  });

  it("shows nothing for a line neither release holds", () => {
    const { container } = render(<I485ReleaseChange change={TABLE} country="Mexico" category="EB2" categoryLabel="EB-2 advanced degree" />);
    expect(container.textContent).toBe("");
  });

  it("words every kind of change, withheld counts included", () => {
    expect(changeWords({ counted: 40, approximate: true, onlyWithheld: false })).toBe("about 40 more");
    expect(changeWords({ counted: 0, approximate: true, onlyWithheld: true })).toBe("withheld");
    expect(changeWords({ counted: 0, approximate: false, onlyWithheld: false })).toBe("no change");
    expect(headline({ counted: 0, approximate: false, onlyWithheld: false }, "November 9, 2026", "October 5, 2026")).toBe(
      "the same number of applications pending on November 9, 2026 as on October 5, 2026, by USCIS's own counts.",
    );
    expect(headline({ counted: 0, approximate: true, onlyWithheld: true }, "November 9, 2026", "October 5, 2026")).toMatch(/withheld every count/);
  });
});
