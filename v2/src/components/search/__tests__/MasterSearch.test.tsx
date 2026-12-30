// @vitest-environment jsdom
/**
 * The master search whole: it reads the search from the address, asks the route for that search, puts every change
 * back in the address (so any search can be shared and Back steps through them), sends a case number in a link to its
 * case, presets a page's search, and lets a phone apply its filters together with the count they'd show.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor, act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const usePublicQuery = vi.fn();
vi.mock("@/hooks/usePublicQuery", () => ({ usePublicQuery }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/case-search" }));
const useNameSuggestions = vi.fn((..._args: unknown[]) => ({ suggestions: [] as unknown[], loading: false, settled: true }));
vi.mock("@/components/search/DidYouMean", async (original) => ({ ...(await original<typeof import("../DidYouMean")>()), useNameSuggestions }));

const { MasterSearch } = await import("../MasterSearch");
const { FilterSheet } = await import("../FilterSheet");
const { EMPTY_QUERY } = await import("@/lib/search/query");
const { PERM_CASES } = await import("@/lib/search/presets");

const ROW = {
  program: "perm",
  caseNumber: "G-100-26120-000010",
  status: "CERTIFIED",
  statusGroup: "approved",
  filedOn: "2026-04-30",
  decidedOn: "2026-11-30",
  decidedSeen: false,
  employer: "Gamma Inc",
  employerSlug: "gamma-inc",
  jobTitle: "Engineer",
  state: "CA",
  wageYearly: 200000,
  firm: null,
  firmSlug: null,
  form: "ETA-9089",
  sources: ["live"],
};

function answerFor(url: string) {
  if (url === "skip") return undefined;
  const u = new URL(url, "http://localhost");
  const view = u.searchParams.get("view");
  if (view === "facets") {
    const field = u.searchParams.get("field");
    if (field === "program") return { values: [{ value: "perm", n: 7 }, { value: "pwd", n: 3 }], refused: [] };
    if (field === "status_group") return { values: [{ value: "approved", n: 5 }, { value: "waiting", n: 2 }], refused: [] };
    return { values: [], refused: [] };
  }
  if (view === "series") return { points: [], refused: [] };
  if (view === "record-lists") return { lists: [{ key: "h1b-approvals", n: 3 }, { key: "warn-notices", n: null }] };
  if (view === "records") {
    const set = u.searchParams.get("programs");
    return { set, group: ["fy"], sort: { key: "fy", dir: "desc" }, rows: [], groups: 0, total: { n: 0, sums: {} }, page: 1, per: 25, refused: [], query: "" };
  }
  return { rows: [ROW], total: 5, page: 1, per: 25, refused: [], query: u.searchParams.toString() };
}

function setAddress(search: string) {
  window.history.replaceState(null, "", `/case-search${search}`);
}

beforeEach(() => {
  usePublicQuery.mockReset();
  usePublicQuery.mockImplementation((url: string) => ({ data: answerFor(url), previous: undefined, failed: false, failure: null, retry: vi.fn() }));
  setAddress("");
});
afterEach(cleanup);

const asked = (view: string | null = null) =>
  usePublicQuery.mock.calls
    .map((c) => String(c[0]))
    .filter((u) => u !== "skip" && (view === null ? !u.includes("view=") : u.includes(`view=${view}`)));

describe("MasterSearch", () => {
  it("says a search the page stopped waiting for was too broad and what finishes, never that nothing matches", () => {
    usePublicQuery.mockImplementation((url: string) =>
      url !== "skip" && !url.includes("view=")
        ? { data: undefined, previous: undefined, failed: true, failure: { kind: "timeout", status: null, retryAfterSec: null, message: "Try again." }, retry: vi.fn() }
        : { data: answerFor(url), previous: undefined, failed: false, failure: null, retry: vi.fn() },
    );
    setAddress("?programs=lca&q=senior+data+engineer");
    render(<MasterSearch />);
    expect(screen.getByRole("alert")).toHaveTextContent(/too broad to finish.*Take the words out of the search box and pick an employer or a year/);
    expect(screen.queryByText("No case matches this search.")).toBeNull();
  });

  it("answers certified PERM cases filed from April 2026 from the address, with no employer needed", () => {
    setAddress("?programs=perm&groups=approved&filed_from=2026-04");
    render(<MasterSearch />);
    expect(asked().at(-1)).toBe("/api/search?programs=perm&groups=approved&filed_from=2026-04-01");
    expect(screen.getByRole("region", { name: "How many cases match, by status" })).toHaveTextContent(/^5 cases match/);
    expect(screen.getByRole("button", { name: /^Remove Certified\b/ })).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getByRole("link", { name: "G-100-26120-000010" })).toBeInTheDocument();
  });

  it("puts each change in the address: a chip taken off, a sort, a view", () => {
    setAddress("?programs=perm&groups=approved");
    render(<MasterSearch />);
    fireEvent.click(screen.getByRole("button", { name: /^Remove Certified\b/ }));
    expect(window.location.search).toBe("?programs=perm");
    fireEvent.change(screen.getByRole("combobox", { name: "Sort" }), { target: { value: "wage-desc" } });
    expect(window.location.search).toBe("?programs=perm&sort=wage-desc");
    fireEvent.click(screen.getByRole("button", { name: "Bars by period" }));
    expect(window.location.search).toBe("?programs=perm&sort=wage-desc&view=period");
    expect(asked("series").at(-1)).toContain("grain=month&lens=filed");
  });

  // Dec 9 2026: a search that lists the receipts our sample checked is kept out of search engines, as the Privacy
  // Policy says of each page that lists one.
  it("says noindex while the search reads the receipts, and nothing of the kind for DOL's cases alone", () => {
    const robots = () => document.querySelector('meta[name="robots"]')?.getAttribute("content") ?? null;
    for (const address of ["?programs=uscis", "?form=I-485", "?numbers=G-100-26120-000010,IOE0000000002"]) {
      setAddress(address);
      render(<MasterSearch />);
      expect(robots(), address).toBe("noindex, follow");
      cleanup();
    }
    setAddress("?programs=perm&sort=state-asc");
    render(<MasterSearch />);
    expect(robots()).toBeNull();
  });

  // Owner, Dec 2 2026: many case numbers at once, as one list to sort and filter.
  it("takes a pasted list of case numbers as one list, keeps the other filters, and empties the box", async () => {
    setAddress("?programs=perm");
    render(<MasterSearch />);
    const box = screen.getByRole("searchbox", { name: /^Search by case number/ });
    fireEvent.change(box, { target: { value: "G-100-26120-000010\nG10026120000011, IOE0000000002" } });
    fireEvent.submit(box.closest("form")!);
    await waitFor(() => expect(window.location.search).toContain("numbers="));
    const params = new URLSearchParams(window.location.search);
    expect(params.get("numbers")).toBe("G-100-26120-000010,G-100-26120-000011,IOE0000000002");
    expect(params.get("programs")).toBe("perm");
    expect(params.has("q")).toBe(false);
    expect(box).toHaveValue("");
    // The receipt stays in the list (Dec 9 2026: the search lists the receipts our sample checked), one chip for all.
    expect(screen.getByRole("button", { name: /^Remove 2 case numbers and 1 receipt\b/ })).toBeInTheDocument();
  });

  it("steps back through searches with the browser's Back", () => {
    setAddress("?programs=perm");
    render(<MasterSearch />);
    fireEvent.click(screen.getByRole("button", { name: /Waiting/ }));
    expect(window.location.search).toBe("?programs=perm&groups=waiting");
    act(() => {
      window.history.replaceState(null, "", "/case-search?programs=perm");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.queryByRole("button", { name: /^Remove Waiting/ })).toBeNull();
  });

  it("opens the case a link's case number names, and asks the route nothing", () => {
    const replace = vi.fn();
    const real = window.location;
    Object.defineProperty(window, "location", { value: { ...real, search: "?q=G-100-26045-000001", pathname: "/case-search", hash: "", replace }, writable: true });
    render(<MasterSearch />);
    expect(replace).toHaveBeenCalledWith("/perm-case-status?case=G-100-26045-000001");
    expect(asked()).toEqual([]);
    Object.defineProperty(window, "location", { value: real, writable: true });
  });

  it("opens a page's preset when its address holds no search, and offers no examples there", () => {
    render(<MasterSearch preset={PERM_CASES} />);
    expect(asked().at(-1)).toBe("/api/search?programs=perm&groups=approved%2Cdenied%2Cwithdrawn&sort=decided-desc");
    expect(screen.queryByText("Or start from one of these")).toBeNull();
  });

  it("offers to narrow words to one employer, whose page the email alert follows", () => {
    useNameSuggestions.mockImplementation((kind: unknown, _q: unknown, on: unknown) => ({
      suggestions: kind === "employer" && on ? [{ kind: "employer", name: "Gamma Inc", slug: "gamma-inc", href: "/perm-employers/gamma-inc", cases: 42, score: 1, published: true }] : [],
      loading: false,
      settled: true,
    }));
    setAddress("?q=gamma");
    render(<MasterSearch />);
    fireEvent.click(screen.getByRole("button", { name: /Its cases, with email alerts for Gamma Inc/ }));
    expect(window.location.search).toBe("?employer=gamma-inc");
    expect(screen.getByText(/Get an email when cases at Gamma Inc move/)).toBeInTheDocument();
    useNameSuggestions.mockImplementation(() => ({ suggestions: [], loading: false, settled: true }));
  });

  it("opens an employer's rows in a list of records from its name, year by year, its chip saying its name", () => {
    useNameSuggestions.mockImplementation((kind: unknown, _q: unknown, on: unknown) => ({
      suggestions: kind === "employer" && on ? [{ kind: "employer", name: "Gamma Inc", slug: "gamma-inc", href: "/perm-employers/gamma-inc", cases: 42, score: 1, published: true }] : [],
      loading: false,
      settled: true,
    }));
    setAddress("?q=gamma");
    render(<MasterSearch />);
    // Nothing about its records is asked or listed until its button is pressed; then only the lists holding it.
    expect(asked("record-lists")).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: /Other records of it for Gamma Inc/ }));
    expect(asked("record-lists")[0]).toContain("family=employer&slug=gamma-inc");
    expect(screen.getAllByRole("button", { name: /for Gamma Inc$/ })).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: /USCIS H-1B approvals by petitioner\s3 for Gamma Inc/ }));
    expect(window.location.search).toBe("?programs=h1b-approvals&h1b-approvals.page=gamma-inc&h1b-approvals.by=fy&h1b-approvals.sort=fy-desc");
    expect(screen.getAllByText("Employer page: Gamma Inc").length).toBeGreaterThan(0);
    useNameSuggestions.mockImplementation(() => ({ suggestions: [], loading: false, settled: true }));
  });

  it("offers the closest names when a list of records holds nothing under the words", () => {
    useNameSuggestions.mockImplementation((kind: unknown) => ({
      suggestions: kind === "employer" ? [{ kind: "employer", name: "Gamma Inc", slug: "gamma-inc", href: "/perm-employers/gamma-inc", cases: 42, score: 1, published: true }] : [],
      loading: false,
      settled: true,
    }));
    setAddress("?programs=h1b-approvals&q=gama");
    render(<MasterSearch />);
    expect(screen.getByText(/^No .* matches this view\.$/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Gamma Inc 42 filings/ })).toHaveAttribute("href", "/perm-employers/gamma-inc");
    useNameSuggestions.mockImplementation(() => ({ suggestions: [], loading: false, settled: true }));
  });

  it("offers example searches on an empty search, certified PERM filed from April 2026 first", () => {
    render(<MasterSearch />);
    const first = screen.getAllByRole("link").find((a) => a.textContent === "Certified PERM cases filed from April 2026")!;
    fireEvent.click(first);
    expect(window.location.search).toBe("?programs=perm&groups=approved&filed_from=2026-04-01");
  });
});

describe("FilterSheet", () => {
  it("holds picks until Show, which names how many cases they'd show", () => {
    const onApply = vi.fn();
    render(<FilterSheet query={EMPTY_QUERY} onApply={onApply} />);
    fireEvent.click(screen.getByRole("button", { name: "Filters and sort" }));
    const dialog = screen.getByRole("dialog");
    // The PERM cases, never the list of PERM wages beside them.
    fireEvent.click(within(dialog).getByLabelText(/^PERM(?! (wages|layoff))/));
    expect(onApply).not.toHaveBeenCalled();
    // The program counts for the draft (PERM ticked): 7.
    fireEvent.click(within(dialog).getByRole("button", { name: "Show 7 cases" }));
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ programs: ["perm"], page: 1 }));
  });

  // Owner, Dec 2 2026: every way to narrow and order the cases shows on a phone's first screen.
  it("shows every section as a button, marks the ones holding a choice, and opens the sheet at the one pressed", () => {
    render(<FilterSheet query={{ ...EMPTY_QUERY, filedFrom: "2026-01-01" }} onApply={vi.fn()} quick />);
    const quick = screen.getByRole("list", { name: "Filter or sort by" });
    const labels = within(quick).getAllByRole("button").map((b) => b.textContent);
    expect(labels).toEqual(expect.arrayContaining(["Sort", "Program", "Status", "Employer", "Law firm", "State", "Occupation", "Visa", "Wage", "Changed status"]));
    // A section holding a choice says so, in words a screen reader reads too.
    expect(labels).toContain("Filed (set)");
    expect(labels).toContain("Decided");
    fireEvent.click(within(quick).getByRole("button", { name: "Employer" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector("#sheet-sec-employer")).toHaveAttribute("open");
  });

  it("sorts from the sheet, held until Show like every other pick", () => {
    const onApply = vi.fn();
    render(<FilterSheet query={EMPTY_QUERY} onApply={onApply} />);
    fireEvent.click(screen.getByRole("button", { name: "Filters and sort" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Sort"), { target: { value: "wage-desc" } });
    expect(onApply).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: /^Show/ }));
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ sort: "wage-desc", page: 1 }));
  });

  it("picks several employers by name, each a tick, and keeps the picked ones listed", () => {
    useNameSuggestions.mockImplementation((...args: unknown[]) => ({
      suggestions:
        args[0] === "employer" && args[1] === "acme"
          ? [
              { kind: "employer", name: "Acme Corp", slug: "acme-corp", href: "/perm-employers/acme-corp", cases: 40, score: 1 },
              { kind: "employer", name: "Acme Labs", slug: "acme-labs", href: "/perm-employers/acme-labs", cases: 9, score: 0.9 },
            ]
          : [],
      loading: false,
      settled: true,
    }));
    const onApply = vi.fn();
    render(<FilterSheet query={EMPTY_QUERY} onApply={onApply} quick />);
    fireEvent.click(within(screen.getByRole("list", { name: "Filter or sort by" })).getByRole("button", { name: "Employer" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Find an employer"), { target: { value: "acme" } });
    fireEvent.click(within(dialog).getByLabelText(/^Acme Corp/));
    fireEvent.click(within(dialog).getByLabelText(/^Acme Labs/));
    fireEvent.click(within(dialog).getByRole("button", { name: /^Show/ }));
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ employers: ["acme-corp", "acme-labs"] }));
    useNameSuggestions.mockImplementation(() => ({ suggestions: [], loading: false, settled: true }));
  });
});
