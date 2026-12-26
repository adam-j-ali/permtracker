// @vitest-environment jsdom
/**
 * The immigration courts in the master search (Dec 14 2026): picked alone they ask the court counts and never DOL's
 * list (which would read as every DOL case), each pick goes into the address, and a court or judge a search's words
 * name opens its decisions in the same search.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const usePublicQuery = vi.fn();
vi.mock("@/hooks/usePublicQuery", () => ({ usePublicQuery }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/case-search" }));
vi.mock("@/components/search/DidYouMean", () => ({
  useNameSuggestions: (kind: string) => ({
    suggestions: kind === "employer" ? [{ kind, slug: "garcia-foods", name: "Garcia Foods", href: "/perm-employers/garcia-foods", cases: 3, published: true }] : [],
    loading: false,
    settled: true,
  }),
  DidYouMean: () => null,
}));

const { MasterSearch } = await import("../MasterSearch");

const sums = (decisions: number, sorted: number, removal: number) => ({
  decisions,
  sorted,
  outcomes: { removal, protection: 0, relief: sorted - removal, voluntary_departure: 0, terminated: 0, other: 0 },
  removedInAbsentia: 0,
  representedOf: sorted,
  represented: 0,
});
const row = (key: Record<string, string>, s: ReturnType<typeof sums>, shared: boolean) => ({
  key,
  ...s,
  shares: shared
    ? { removed: s.outcomes.removal / s.sorted, reliefOrProtection: s.outcomes.relief / s.sorted, voluntaryDeparture: 0, terminated: 0, inAbsentia: 0, represented: 0 }
    : { removed: null, reliefOrProtection: null, voluntaryDeparture: null, terminated: null, inAbsentia: null, represented: null },
});

function answerFor(url: string) {
  if (url === "skip") return undefined;
  const u = new URL(url, "http://localhost");
  const view = u.searchParams.get("view");
  if (view === "court-names") {
    return { names: [{ dim: "judge", code: "J1", label: "Maria Garcia", href: "/immigration-judges/maria-garcia" }], asOf: "2026-12-01", fy: 2026 };
  }
  if (view === "courts") {
    return {
      rows: [row({ judge: "J1" }, sums(12, 12, 9), true), row({ judge: "J2" }, sums(16, 9, 4), false)],
      groups: 2,
      total: row({}, sums(28, 21, 13), true),
      page: 1,
      per: 25,
      names: [
        { dim: "judge", code: "J1", label: "Maria Garcia", href: "/immigration-judges/maria-garcia" },
        { dim: "judge", code: "J2", label: "John Smith" },
      ],
      asOf: "2026-12-01",
      fy: 2026,
      refused: [],
      query: u.searchParams.toString(),
    };
  }
  if (view === "facets") return { values: [], refused: [] };
  return { rows: [], total: 0, page: 1, per: 25, refused: [], query: u.searchParams.toString() };
}

const asked = (view: string | null) =>
  usePublicQuery.mock.calls.map((c) => String(c[0])).filter((u) => u !== "skip" && (view === null ? !u.includes("view=") : u.includes(`view=${view}`)));

beforeEach(() => {
  usePublicQuery.mockReset();
  usePublicQuery.mockImplementation((url: string) => ({ data: answerFor(url), previous: undefined, failed: false, failure: null, retry: vi.fn() }));
});
afterEach(cleanup);

describe("MasterSearch with the immigration courts", () => {
  it("picked alone, asks the court counts and never DOL's list", () => {
    window.history.replaceState(null, "", "/case-search?programs=courts&group_by=judge");
    render(<MasterSearch />);
    expect(asked(null)).toEqual([]);
    expect(asked("facets")).toEqual([]);
    expect(asked("courts").at(-1)).toBe("/api/search?programs=courts&group_by=judge&view=courts");
    const table = screen.getByRole("table");
    expect(within(table).getByRole("link", { name: "Maria Garcia" })).toHaveAttribute("href", "/immigration-judges/maria-garcia");
    // 16 decisions, 9 of them in the cases EOIR's outcome table sorts: counted, with no share, said once.
    expect(within(table).getAllByText("Fewer than 10 removal cases, so no shares")).toHaveLength(1);
  });

  it("puts each pick in the address: a grouping, an order", () => {
    window.history.replaceState(null, "", "/case-search?programs=courts&group_by=judge");
    render(<MasterSearch />);
    fireEvent.change(screen.getByRole("combobox", { name: "Split each row by" }), { target: { value: "court" } });
    expect(window.location.search).toBe("?programs=courts&group_by=judge%2Ccourt");
    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: /^Ordered removed/ }));
    expect(window.location.search).toBe("?programs=courts&group_by=judge%2Ccourt&court_sort=removed-desc");
  });

  it("offers the courts and judges a word names in a search of the decisions, and never an employer", () => {
    window.history.replaceState(null, "", "/case-search?programs=courts&group_by=fy&q=garcia");
    render(<MasterSearch />);
    expect(screen.getByText('Courts, judges and nationalities named "garcia"')).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Maria Garcia" })[0]).toHaveAttribute("href", "/immigration-judges/maria-garcia");
    expect(screen.queryByText(/^Employers named/)).toBeNull();
    expect(screen.queryByText(/^Law firms named/)).toBeNull();
  });

  it("keeps the last rows under their own headings while a new grouping is read", () => {
    window.history.replaceState(null, "", "/case-search?programs=courts&group_by=fy,judge");
    const byJudge = answerFor("/api/search?view=courts&group_by=judge");
    usePublicQuery.mockImplementation((url: string) =>
      url.includes("view=courts") ? { data: undefined, previous: byJudge, failed: false, failure: null, retry: vi.fn() } : { data: answerFor(url), previous: undefined, failed: false, failure: null, retry: vi.fn() },
    );
    render(<MasterSearch />);
    const table = screen.getByRole("table");
    expect(within(table).getByRole("columnheader", { name: /Judge/ })).toBeInTheDocument();
    expect(within(table).queryByRole("columnheader", { name: /Fiscal year/ })).toBeNull();
    expect(table.textContent).not.toMatch(/FYundefined|recorded/);
  });

  it("counts by one thing at a press, keeping the split, and by years newest first", () => {
    window.history.replaceState(null, "", "/case-search?programs=courts&group_by=judge,court");
    render(<MasterSearch />);
    fireEvent.click(screen.getByRole("button", { name: "Nationality" }));
    expect(window.location.search).toBe("?programs=courts&group_by=nationality%2Ccourt");
    fireEvent.click(screen.getByRole("button", { name: "Year" }));
    expect(window.location.search).toBe("?programs=courts&group_by=fy%2Ccourt&court_sort=fy-desc");
    fireEvent.change(screen.getByRole("combobox", { name: "Split each row by" }), { target: { value: "" } });
    expect(window.location.search).toBe("?programs=courts&group_by=fy&court_sort=fy-desc");
  });

  it("opens a judge a search's words name in the same search, by year", () => {
    window.history.replaceState(null, "", "/case-search?q=garcia");
    render(<MasterSearch />);
    expect(asked("court-names").at(-1)).toBe("/api/search?q=garcia&view=court-names");
    fireEvent.click(screen.getByRole("button", { name: "Decisions, year by year for Maria Garcia" }));
    expect(window.location.search).toBe("?programs=courts&group_by=fy&judge=J1&court_sort=fy-desc");
  });

  it("lists the names under the box while they're typed, and picking one shows its decisions", async () => {
    window.history.replaceState(null, "", "/case-search?programs=courts");
    render(<MasterSearch />);
    const box = screen.getByRole("combobox", { name: /Search by/ });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "garc" } });
    const list = await screen.findByRole("group", { name: "Immigration judges" });
    expect(screen.getByRole("option", { name: "Search for “garc”" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(within(list).getByRole("option", { name: "Maria Garcia" }));
    expect(window.location.search).toBe("?programs=courts&group_by=fy&judge=J1&court_sort=fy-desc");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(box).toHaveValue("");
  });

  it("offers no such list on a search of DOL's cases", () => {
    window.history.replaceState(null, "", "/case-search");
    render(<MasterSearch />);
    expect(screen.queryByRole("combobox", { name: /Search by/ })).toBeNull();
  });
});
