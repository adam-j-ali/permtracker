import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const usePublicQuery = vi.fn();
vi.mock("@/hooks/usePublicQuery", () => ({ usePublicQuery }));
const account = vi.hoisted(() => ({ mine: [] as { use: string; on: boolean; ask: boolean }[] }));
vi.mock("convex/react", () => ({ useQuery: () => account.mine, useMutation: () => vi.fn() }));

const { PlaceStepsForCase, placeLine, placeOfCase } = await import("../PlaceStepsForCase");

const at = { id: "i485-gc", label: "I-485 filed to green card", n: 47, median: 202, p90: 350, windowDays: 183 };
const CASE = { caseBasis: "employment", greenCardPath: "adjustment", i485FieldOffice: "SFR", i485FilingDate: "2026-05-04", i485ReceiptNumber: "IOE0000000001", beneficiaryIdentifier: "A Person" };
const asked = () => usePublicQuery.mock.calls.map((c) => String(c[0]));

describe("people's times at a case's own place", () => {
  beforeEach(() => {
    account.mine = [];
    usePublicQuery.mockReset().mockReturnValue({ data: { today: "2026-12-23", steps: [at] }, failed: false });
  });

  it("answers in one line and opens into every step, asking for the office's code alone", () => {
    render(<PlaceStepsForCase caseData={CASE} />);
    expect(asked()).toContain("/api/place-steps?place=office%3ASFR&basis=employment");
    for (const url of asked()) expect(url).not.toMatch(/2026|IOE|Person/);
    const line = screen.getByText(/202 days for half of people/);
    expect(line).toHaveTextContent("I-485 filed to green card: 202 days for half of people, and 9 in 10 took 350 days or less. 47 people reported this step in the last 6 months.");
    expect(line.closest("details")).not.toHaveAttribute("open");
  });

  it("reads a family case beside family-based reports", () => {
    render(<PlaceStepsForCase caseData={{ ...CASE, caseBasis: "family" }} />);
    expect(asked()).toContain("/api/place-steps?place=office%3ASFR&basis=family");
  });

  it("shows nothing with no office, after the card, or on a road nobody reports", () => {
    expect(placeOfCase({ ...CASE, i485FieldOffice: undefined }, false)).toBeNull();
    expect(placeOfCase({ ...CASE, cardReceivedDate: "2026-12-01" }, false)).toBeNull();
    expect(placeOfCase({ ...CASE, caseBasis: "n400" }, true)).toBeNull();
  });

  it("reads the case's consulate only for an account that allows it, and asks one from before", () => {
    const abroad = { caseBasis: "employment", greenCardPath: "consular", consularPost: "montreal" };
    expect(placeOfCase(abroad, false)).toBeNull();
    expect(placeOfCase(abroad, true)).toMatchObject({ key: "post:montreal", lead: "nvc-interview" });
    const read = () => asked().some((url) => url.includes("montreal"));
    // Off, then a no: nothing is read and nothing is asked.
    for (const mine of [[], [{ use: "consulateTimes", on: false, ask: false }]]) {
      account.mine = mine;
      const { container, unmount } = render(<PlaceStepsForCase caseData={abroad} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
    account.mine = [{ use: "consulateTimes", on: false, ask: true }];
    const { unmount } = render(<PlaceStepsForCase caseData={abroad} />);
    expect(screen.getByRole("group", { name: "Show how long people waited at your consulate?" })).toBeInTheDocument();
    expect(read()).toBe(false);
    unmount();
    account.mine = [{ use: "consulateTimes", on: true, ask: false }];
    render(<PlaceStepsForCase caseData={abroad} />);
    expect(read()).toBe(true);
  });

  it("says a thin step's count, an empty place and a failed read apart", () => {
    expect(placeLine([{ ...at, n: 1, median: null, p90: null, windowDays: null }], "i485-gc")).toContain("only 1 person reported this step there, too few to time");
    expect(placeLine([], "i485-gc")).toBe("Nobody has reported a case there yet.");
    usePublicQuery.mockReturnValue({ data: undefined, failed: true });
    render(<PlaceStepsForCase caseData={CASE} />);
    expect(screen.getByText(/couldn't be read just now/)).toBeInTheDocument();
  });
});
