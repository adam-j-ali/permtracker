import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";

/**
 * "Ways past six years" on an H-1B case: AC21's two routes from the same person's green card case. Every day below is
 * worked by hand: 365 days after May 1, 2019 is Apr 30, 2020 (Feb 2020 has 29 days), and the line's newest Final
 * Action cutoff is Jan 15, 2013, so a priority date of May 1, 2019 isn't current and Jan 10, 2013 is.
 */
const source = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),
 useQuery: vi.fn(() => source.value) }));

import { Ac21Card } from "../Ac21Card";

const GREEN_CARD = {
  _id: "gc1",
  employerName: "Acme Robotics",
  beneficiaryIdentifier: "Jane D.",
  caseStatus: "i140",
  ebCategory: "EB-2",
  countryOfBirth: "IN",
  eta9089FilingDate: "2019-05-01",
  i140FilingDate: "2023-02-01",
  i140ApprovalDate: "2023-06-15",
};

const LINE = {
  ok: true,
  line: {
    set: "employment",
    category: "EB2",
    country: "india",
    months: [
      { month: "2026-10", finalAction: "01JAN13", datesForFiling: "01JAN14" },
      { month: "2026-11", finalAction: "15JAN13", datesForFiling: "01FEB14" },
    ],
  },
};

const fetchLine = vi.fn(async () => new Response(JSON.stringify(LINE), { status: 200 }));
beforeEach(() => {
  fetchLine.mockClear();
  vi.stubGlobal("fetch", fetchLine);
});
afterEach(() => vi.unstubAllGlobals());

const route = (name: string) => screen.getByRole("listitem", { name });

describe("Ways past six years", () => {
  it("shows nothing until the account holds the same person's green card case", () => {
    source.value = undefined;
    const loading = render(<Ac21Card caseId="h1" today="2026-12-09" />);
    expect(loading.container).toBeEmptyDOMElement();
    loading.unmount();
    source.value = null;
    const none = render(<Ac21Card caseId="h1" today="2026-12-09" />);
    expect(none.container).toBeEmptyDOMElement();
  });

  it("opens both routes for an approved I-140 whose priority date isn't current, and links the green card case", async () => {
    source.value = GREEN_CARD;
    render(<Ac21Card caseId="h1" today="2026-12-09" />);
    expect(screen.getByRole("heading", { name: "Ways past six years" })).toBeInTheDocument();
    // The person and employer sit apart in the sentence, for the privacy mask to blur.
    const who = screen.getByText("Jane D. at Acme Robotics");
    expect(who).toHaveAttribute("data-private");
    expect(who.closest("p")).toHaveTextContent(/From the green card case for Jane D\. at Acme Robotics\./);
    expect(screen.getByRole("link", { name: "Open the green card case" })).toHaveAttribute("href", "/cases/gc1");
    const oneYear = route("One year at a time");
    expect(within(oneYear).getByText("Open")).toBeInTheDocument();
    expect(oneYear).toHaveTextContent("Open since Apr 30, 2020, 365 days after the PERM was filed on May 1, 2019.");
    await waitFor(() => expect(within(route("Three years at a time")).getByText("Open")).toBeInTheDocument());
    expect(route("Three years at a time")).toHaveTextContent(
      "The I-140 was approved on Jun 15, 2023, and the priority date isn't current on the newest bulletin's Final Action chart",
    );
    expect(String(fetchLine.mock.calls[0]![0])).toBe("/api/bulletin-line?set=employment&category=EB2&country=india");
  });

  it("says the three-year route isn't for a priority date that's current", async () => {
    source.value = { ...GREEN_CARD, eta9089FilingDate: "2013-01-10" };
    render(<Ac21Card caseId="h1" today="2026-12-09" />);
    await waitFor(() => expect(within(route("Three years at a time")).getByText("Not now")).toBeInTheDocument());
    expect(route("Three years at a time")).toHaveTextContent("the priority date is current on the newest bulletin's Final Action chart");
  });

  it("names the three-year route with its condition when the bulletin can't be read, never guessing", async () => {
    fetchLine.mockImplementation(async () => new Response("busy", { status: 503 }));
    source.value = GREEN_CARD;
    render(<Ac21Card caseId="h1" today="2026-12-09" />);
    await waitFor(() => expect(within(route("Three years at a time")).getByText("If not current")).toBeInTheDocument());
    expect(route("Three years at a time")).toHaveTextContent("The visa bulletin couldn't be read just now.");
    fetchLine.mockImplementation(async () => new Response(JSON.stringify(LINE), { status: 200 }));
  });

  it("asks for the line when the green card case can't name it", () => {
    source.value = { ...GREEN_CARD, countryOfBirth: undefined };
    render(<Ac21Card caseId="h1" today="2026-12-09" />);
    expect(within(route("Three years at a time")).getByText("If not current")).toBeInTheDocument();
    expect(route("Three years at a time")).toHaveTextContent("Add the category and the country of birth on the green card case to read that line.");
    expect(fetchLine).not.toHaveBeenCalled();
  });

  it("counts the days until the one-year route opens, and waits for the I-140 before the three-year one", () => {
    // Jan 15 to Mar 10, 2026: 16 + 28 + 10 days.
    source.value = { ...GREEN_CARD, eta9089FilingDate: "2025-03-10", i140FilingDate: undefined, i140ApprovalDate: undefined };
    render(<Ac21Card caseId="h1" today="2026-01-15" />);
    expect(within(route("One year at a time")).getByText("Opens in 54 days")).toBeInTheDocument();
    expect(route("One year at a time")).toHaveTextContent("The window opens on Mar 10, 2026, 365 days after the PERM was filed on Mar 10, 2025.");
    expect(within(route("Three years at a time")).getByText("Not yet")).toBeInTheDocument();
    expect(route("Three years at a time")).toHaveTextContent("Once the I-140 is approved");
    // No approval, no need for the bulletin.
    expect(fetchLine).not.toHaveBeenCalled();
  });

  it("links to the filing date the green card case is missing: the I-140's when it needs no PERM", () => {
    source.value = { ...GREEN_CARD, ebCategory: "EB-1A", eta9089FilingDate: undefined, i140FilingDate: undefined, i140ApprovalDate: undefined };
    render(<Ac21Card caseId="h1" today="2026-12-09" />);
    expect(within(route("One year at a time")).getByText("Not yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add the I-140 filing date" })).toHaveAttribute("href", "/cases/gc1/edit?field=i140FilingDate");
  });

  it("says an H-1B about to end isn't extended by the pending I-140, and links the guide's part on it", () => {
    source.value = { ...GREEN_CARD, i140ApprovalDate: undefined };
    const { unmount } = render(<Ac21Card caseId="h1" today="2026-12-22" h1b={{ h1bEndDate: "2027-03-31" }} />);
    const line = screen.getByTestId("h1b-ends-i140-waits");
    expect(line).toHaveTextContent(/The H-1B ends on .*2027 and the I-140 is still pending\. A pending I-140 doesn't extend an H-1B/);
    expect(within(line).getByRole("link")).toHaveAttribute("href", expect.stringContaining("#if-your-h-1b-ends-while-the-i-140-is-pending"));
    unmount();
    source.value = GREEN_CARD;
    render(<Ac21Card caseId="h1" today="2026-12-22" h1b={{ h1bEndDate: "2027-03-31" }} />);
    expect(screen.queryByTestId("h1b-ends-i140-waits")).not.toBeInTheDocument();
  });
});
