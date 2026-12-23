import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EMPTY_QUERY, parseSearch, searchToParams } from "@/lib/search/query";
import { FilterPanel } from "../FilterPanel";
import { ResultsList } from "../ResultsList";

/** The reported cases' filters as they are once the server's table holds the columns (search/reportPlaces.ts). */
vi.mock("@/lib/search/reportPlaces", async (real) => ({ ...(await real<object>()), REPORT_PLACES_ON: true }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/case-search" }));
afterEach(cleanup);

describe("a reported case's filters, switched on", () => {
  it("reads and writes the place, the center and premium in an address", () => {
    const { query, refused } = parseSearch(new URLSearchParams("place=San Jose, California&i140_center=nsc&premium=yes"));
    expect([query.place, query.i140Centers, query.premium, refused]).toEqual(["San Jose, California", ["NSC"], ["yes"], []]);
    expect(parseSearch(searchToParams(query)).query).toEqual(query);
    const bad = parseSearch(new URLSearchParams("place=<b>1</b>"));
    expect([bad.query.place, bad.refused.length]).toEqual([null, 1]);
  });

  it("searches the place typed, and says when it isn't one", () => {
    const onChange = vi.fn();
    render(<FilterPanel query={EMPTY_QUERY} onChange={onChange} facets={{}} onNeed={() => {}} openSection="report" idPrefix="t" />);
    const box = screen.getByLabelText("USCIS office or consulate");
    fireEvent.change(box, { target: { value: "Mumbai 5" } });
    fireEvent.blur(box);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText("A place is letters only.")).toBeTruthy();
    fireEvent.change(box, { target: { value: " Mumbai " } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ place: "Mumbai", page: 1 }));
    fireEvent.click(screen.getByLabelText("Premium processing"));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ premium: ["yes"] }));
  });

  it("names the place on a reported row", () => {
    const row = {
      program: "report", caseNumber: "report:1", status: "PENDING", statusGroup: "waiting" as const, filedOn: "2026-01-01", decidedOn: null, decidedSeen: false,
      employer: null, employerSlug: null, jobTitle: null, state: null, wageYearly: null, firm: null, firmSlug: null, form: "I-485", sources: ["report"],
      place: "San Jose, California", premium: "yes",
    };
    render(<ResultsList rows={[row]} sort="filed-desc" onSort={() => {}} />);
    expect(screen.getAllByText("San Jose, California, premium processing").length).toBeGreaterThan(0);
  });
});
