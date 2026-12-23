// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics", () => ({ analytics: { capture } }));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePathname: () => "/",
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn() }),
}));
// Dec 1 2026, so "a month or a day not yet come" stays fixed.
vi.mock("@convex/lib/time", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  easternDay: () => "2026-12-01",
}));

import { SearchPalette } from "../SearchPalette";

/**
 * The header's one box (U1, Dec 1 2026): whatever a person has, read by its shape, with the row that acts on it first;
 * and the search's own event (site_search_submitted), which names the kind of thing typed and the kind of page it
 * opened, never the thing.
 */

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
function quiet() {
  return vi.fn((input: string) => {
    const url = String(input);
    if (url.startsWith("/api/perm-entities/")) return json({ kind: "employer", count: 0, computedAt: null, rows: [] });
    if (url.startsWith("/api/suggest")) return json({ suggestions: [] });
    return json([]);
  });
}

async function typeIn(text: string) {
  const user = userEvent.setup();
  render(<SearchPalette open onOpenChange={() => {}} />);
  await user.type(screen.getByRole("combobox"), text);
  return user;
}

const sent = () => capture.mock.calls.filter(([name]) => name === "site_search_submitted");

beforeEach(() => {
  capture.mockClear();
  push.mockClear();
  vi.stubGlobal("fetch", quiet());
});
afterEach(() => vi.unstubAllGlobals());

describe("the header's one box", () => {
  it("opens a month as written, its filings first and the estimate beside them", async () => {
    const user = await typeIn("April 2026");
    const rows = screen.getAllByRole("option");
    expect(rows[0]).toHaveTextContent("Cases filed in April 2026: where they stand");
    expect(screen.getByRole("option", { name: "Estimate for cases filed in April 2026" })).toBeInTheDocument();
    await waitFor(() => expect(rows[0]).toHaveAttribute("aria-selected", "true"));
    await user.keyboard("{Enter}");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/perm-queue/2026-04"));
    expect(sent()).toEqual([["site_search_submitted", { surface: "header", kind: "month", to: "month" }]]);
  });

  it("opens a day as written on the cases filed that day", async () => {
    const user = await typeIn("4/15/2026");
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("Cases filed on April 15, 2026");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/perm-queue/2026-04/15"));
    expect(sent()).toEqual([["site_search_submitted", { surface: "header", kind: "date", to: "day" }]]);
  });

  it("answers a question about one filing month with that month's page", async () => {
    // Its question is worked out from the line, so it's in no list: the row is the answer's own.
    await typeIn("anyone approved for a perm filed in april 2026");
    const row = screen.getAllByRole("option")[0]!;
    expect(row).toHaveTextContent("Have PERMs filed in April 2026 been approved yet?");
  });

  it("sends a case number to its record, and the event never carries the number", async () => {
    const user = await typeIn("G-100-26254-230507");
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("Check case G-100-26254-230507");
    // Its row answers what was typed, so the list never also says nothing matches.
    expect(screen.queryByText(/Nothing matches/)).toBeNull();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/perm-case-status?case=G-100-26254-230507"));
    expect(sent()).toEqual([["site_search_submitted", { surface: "header", kind: "case", to: "case" }]]);
    expect(JSON.stringify(capture.mock.calls)).not.toContain("26254");
  });

  it("sends a receipt to the receipt lookup, and the event never carries the receipt", async () => {
    const user = await typeIn("IOE0000000012");
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("Look up USCIS receipt IOE0000000012");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/uscis-case-status?receipt=IOE0000000012"));
    expect(sent()).toEqual([["site_search_submitted", { surface: "header", kind: "receipt", to: "receipt" }]]);
    expect(JSON.stringify(capture.mock.calls)).not.toContain("0000000012");
  });

  it("opens the range of a receipt cut short, and the event never carries the digits", async () => {
    const user = await typeIn("IOE0000000");
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("Receipts starting IOE0000000: what the sample checked");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/uscis-receipt-blocks/IOE0000000"));
    expect(JSON.stringify(capture.mock.calls)).not.toContain("0000000");
  });

  it("offers the receipt a usual slip most likely meant, a zero typed for the letter O", async () => {
    const user = await typeIn("I0E0000000012");
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("Did you mean receipt IOE0000000012? Look it up");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/uscis-case-status?receipt=IOE0000000012"));
  });

  it("sends other words to the search of every case, as words", async () => {
    const user = await typeIn("zzqxv quilt");
    const all = await screen.findByRole("option", { name: /All results for/ });
    await user.click(all);
    await waitFor(() => expect(push).toHaveBeenCalledWith(expect.stringMatching(/^\/case-search\?/)));
    expect(sent()).toEqual([["site_search_submitted", { surface: "header", kind: "words", to: "all-results" }]]);
    expect(JSON.stringify(sent())).not.toContain("quilt");
  });

  it("offers only the estimate for a month not yet filed", async () => {
    await typeIn("March 2027");
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("Estimate for cases filed in March 2027");
    expect(screen.queryByRole("option", { name: /Cases filed in March 2027/ })).toBeNull();
  });
});
