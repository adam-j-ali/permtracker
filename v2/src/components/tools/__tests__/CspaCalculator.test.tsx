import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ path: "/tools/cspa-age-calculator" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));

const { CspaCalculator } = await import("../CspaCalculator");

/** The age-out calculator asks for one bulletin line and draws the rule's answer; a line that didn't load says why. */

const realFetch = global.fetch;
afterEach(() => {
  nav.path = "/tools/cspa-age-calculator";
  global.fetch = realFetch;
});

function line(cells: Record<string, string>) {
  return {
    ok: true,
    line: {
      set: "employment",
      category: "EB2",
      country: "india",
      months: Object.entries(cells).map(([month, fa]) => ({ month, finalAction: fa, datesForFiling: null })),
    },
  };
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("the CSPA calculator", () => {
  it("asks for the chosen line and says when the visa has to come", async () => {
    // Arrange: the Final Action chart never reached a 2016 date.
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(line({ "2026-10": "15DEC13", "2026-11": "01JAN14" }))));
    global.fetch = fetchMock as unknown as typeof fetch;
    render(<CspaCalculator employmentCategories={["EB1", "EB2", "EB3"]} familyCategories={["F2A"]} />);
    // Act
    fill("The child's date of birth", "04/12/2008");
    fill("Priority date", "2016-05-20");
    fill("The parent's I-140 receipt date", "2017-01-10");
    fill("Its approval date", "2017-06-30");
    // Assert: 21 on April 12 2029, plus 171 days pending.
    await screen.findByText("Under 21 if a visa is available by September 29, 2029");
    expect(String(fetchMock.mock.calls[0]![0])).toBe("/api/bulletin-line?set=employment&category=EB2&country=india");
    expect(screen.getByText("171 days")).toBeTruthy();
    expect(screen.getByText("January 1, 2014")).toBeTruthy();
  });

  it("in a frame takes the month from the reader and asks for nothing", () => {
    nav.path = "/embed/cspa-age";
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    render(<CspaCalculator employmentCategories={["EB2"]} familyCategories={[]} />);
    expect(screen.queryByLabelText("Category")).toBeNull();
    fill("The child's date of birth", "04/12/2008");
    fill("Priority date", "2016-05-20");
    fill("The parent's I-140 receipt date", "2017-01-10");
    fill("Its approval date", "2017-06-30");
    expect(screen.getByText("Under 21 if a visa is available by September 29, 2029")).toBeTruthy();
    expect(screen.queryByText(/Reading every bulletin/)).toBeNull();
    fill("Month a visa became available", "2026-03");
    // Available March 1 2026, less 171 days pending: under 21, with a year from that day to file.
    expect(screen.getByText("Under 21 if the child files by February 28, 2027")).toBeTruthy();
    // The ruler counts down to that last day to file, never to the day a visa had to come by.
    const ruler = (screen.getByRole("figure").textContent ?? "").replace(/\s+/g, " ");
    expect(ruler).toContain("Visa available Mar 1, 2026 File by Feb 28, 2027");
    expect(ruler).toContain("of 364 in all");
    expect(ruler).not.toContain("Under 21 if a visa is available by");
    // A year and more ago with nothing filed: the year has passed.
    fill("Month a visa became available", "2024-03");
    expect(screen.getByText("The year to file passed")).toBeTruthy();
    // Nothing is left to count down to.
    expect(screen.getByRole("figure").textContent).not.toMatch(/days? left/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("offers the chart choice only for an I-485 filed before August 15, 2025", async () => {
    global.fetch = vi.fn(async () => new Response(JSON.stringify(line({ "2025-07": "C" })))) as unknown as typeof fetch;
    render(<CspaCalculator employmentCategories={["EB2"]} familyCategories={[]} />);
    expect(screen.queryByLabelText("Chart USCIS named for filing")).toBeNull();
    fill("When the child filed (optional)", "2025-08-14");
    expect(screen.getByLabelText("Chart USCIS named for filing")).toBeTruthy();
    fill("When the child filed (optional)", "2025-08-15");
    expect(screen.queryByLabelText("Chart USCIS named for filing")).toBeNull();
  });

  it("says a filing entered after the year came too late, never to enter it again", async () => {
    // Arrange: the line current every month of 2025 and 2026, and the child filed in June 2026
    const months: Record<string, string> = {};
    for (let i = 0; i < 24; i++) months[`${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`] = "C";
    global.fetch = vi.fn(async () => new Response(JSON.stringify(line(months)))) as unknown as typeof fetch;
    render(<CspaCalculator employmentCategories={["EB2"]} familyCategories={[]} />);
    // Act
    fill("The child's date of birth", "04/12/2008");
    fill("Priority date", "2016-05-20");
    fill("The parent's I-140 receipt date", "2017-01-10");
    fill("Its approval date", "2017-06-30");
    fill("When the child filed (optional)", "2026-06-01");
    // Assert
    await screen.findByText("The year to file passed");
    expect(screen.getByText(/filed on June 1, 2026, after that year ended/)).toBeTruthy();
    expect(screen.queryByText(/If the child did file, enter the date above/)).toBeNull();
  });

  it("says why when the line didn't load", async () => {
    global.fetch = vi.fn(async () => new Response(JSON.stringify({ ok: false, message: "The bulletin archive couldn't be read just now." }), { status: 503 })) as unknown as typeof fetch;
    render(<CspaCalculator employmentCategories={["EB2"]} familyCategories={[]} />);
    fill("The child's date of birth", "04/12/2008");
    fill("Priority date", "2016-05-20");
    fill("The parent's I-140 receipt date", "2017-01-10");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/didn.t load/));
    expect(screen.getByRole("button", { name: /try again/i })).toBeTruthy();
  });
});
