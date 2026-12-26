import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AsylumByOffice } from "@/components/uscis/AsylumByOffice";
import history from "@/lib/asylumOfficeHistory.json";
import { ASYLUM_OFFICES } from "@/lib/asylumOffices";

describe("I-589s at each asylum office", () => {
  it("says the day the figures end, and names every office from our own list", () => {
    const { container } = render(<AsylumByOffice />);
    expect(container.querySelector("[data-answer]")?.textContent).toMatch(/^On December 31, 2024, 1,446,908 I-589s.*last day USCIS has published by office/);
    const known = new Set<string>(ASYLUM_OFFICES.map((o) => o.id));
    expect(history.offices.filter((o) => !known.has(o.id))).toEqual([]);
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows).toHaveLength(history.offices.length + 2);
    expect(rows[1]!.textContent).toContain("Miami");
    expect(rows.at(-1)!.textContent).toMatch(/All offices.*22,744/);
  });
});
