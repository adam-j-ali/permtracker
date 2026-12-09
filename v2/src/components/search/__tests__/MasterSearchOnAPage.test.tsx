// @vitest-environment jsdom
/**
 * The one search as a page's own list (audit item 2, Dec 9 2026): the wage request, LCA and seasonal boards, the
 * decided PERM cases and a filing month's page. The box comes first, the page's own figures between, then the filters
 * and the list in short pages; an old link keeps the page's program; the page's own address keys survive a search;
 * with the route switched off the page says the list is paused.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const usePublicQuery = vi.fn();
vi.mock("@/hooks/usePublicQuery", () => ({ usePublicQuery }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/pwd-cases" }));
vi.mock("@/components/search/DidYouMean", () => ({
  useNameSuggestions: () => ({ suggestions: [], loading: false, settled: true }),
  DidYouMean: () => null,
}));

const { MasterSearch } = await import("../MasterSearch");
const { LCA_CASES, PWD_CASES } = await import("@/lib/search/presets");

const ROW = {
  program: "pwd",
  caseNumber: "P-100-26050-000004",
  status: "DETERMINATION ISSUED",
  statusGroup: "approved",
  filedOn: "2026-02-19",
  decidedOn: "2026-08-01",
  decidedSeen: false,
  employer: "Acme Corp",
  employerSlug: "acme-corp",
  jobTitle: "Software Engineer",
  state: "CA",
  wageYearly: 140000,
  firm: null,
  firmSlug: null,
  form: "ETA-9141",
  sources: ["file", "live"],
};

let total = 5;
function answerFor(url: string) {
  if (url === "skip") return undefined;
  const u = new URL(url, "http://localhost");
  const view = u.searchParams.get("view");
  if (view === "facets") {
    const field = u.searchParams.get("field");
    if (field === "program") return { values: [{ value: "pwd", n: total }], refused: [] };
    if (field === "status_group") return { values: [{ value: "approved", n: total }], refused: [] };
    return { values: [], refused: [] };
  }
  if (view === "series") return { points: [], refused: [] };
  return { rows: total ? [ROW] : [], total, page: 1, per: 25, refused: [], query: u.searchParams.toString() };
}

const setAddress = (path: string) => window.history.replaceState(null, "", path);
const asked = () =>
  usePublicQuery.mock.calls.map((c) => String(c[0])).filter((u) => u !== "skip" && !u.includes("view="));

beforeEach(() => {
  total = 5;
  usePublicQuery.mockReset();
  usePublicQuery.mockImplementation((url: string) => ({ data: answerFor(url), previous: undefined, failed: false, failure: null, retry: vi.fn() }));
  setAddress("/pwd-cases");
});
afterEach(cleanup);

describe("the one search as a board's list", () => {
  it("draws the box first, the board's own figures between, then the filters and the list under #browse", () => {
    // Arrange, Act
    render(
      <MasterSearch
        preset={PWD_CASES}
        path="/pwd-cases"
        label="Search wage requests by case number, employer, law firm or job title"
        between={<section data-testid="middle">Right now</section>}
        listId="browse"
        listTitle="Every wage request"
      />,
    );
    // Assert: the order on the page.
    const box = screen.getByRole("searchbox", { name: "Search wage requests by case number, employer, law firm or job title" });
    const middle = screen.getByTestId("middle");
    const list = document.getElementById("browse")!;
    expect(box.compareDocumentPosition(middle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(middle.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(list).getByRole("heading", { name: "Every wage request" })).toBeInTheDocument();
    expect(within(list).getByRole("table")).toBeInTheDocument();
    // The box sends to the board itself before the page's code runs, never to another page.
    expect(box.closest("form")).toHaveAttribute("action", "/pwd-cases");
    // The board's list is the PERM wage requests.
    expect(asked().at(-1)).toBe("/api/search?programs=pwd&visa=PERM");
  });

  it("keeps an old link's program: a name on the board is that employer's wage requests, written into the address", () => {
    setAddress("/pwd-cases?q=Acme");
    render(<MasterSearch preset={PWD_CASES} path="/pwd-cases" />);
    expect(asked().at(-1)).toBe("/api/search?q=Acme&programs=pwd&visa=PERM");
    const params = new URLSearchParams(window.location.search);
    expect(params.get("programs")).toBe("pwd");
    expect(params.get("visa")).toBe("PERM");
    // The scope is the reader's to take off once it's in the address: the other visas' requests then show.
    fireEvent.click(screen.getByRole("button", { name: /^Remove Visa: PERM/ }));
    expect(new URLSearchParams(window.location.search).has("visa")).toBe(false);
    expect(asked().at(-1)).toBe("/api/search?q=Acme&programs=pwd");
  });

  it("reads a board's month link as that month's filings, and keeps the board's own period pick through a search", () => {
    setAddress("/lca-cases?month=2026-08&pick=month&at=2026-11");
    render(<MasterSearch preset={LCA_CASES} path="/lca-cases" />);
    expect(asked().at(-1)).toBe("/api/search?programs=lca&filed=2026-08");
    fireEvent.click(screen.getByRole("button", { name: /^Remove Filed in Aug 2026/ }));
    const params = new URLSearchParams(window.location.search);
    expect(params.get("programs")).toBe("lca");
    expect(params.has("filed")).toBe(false);
    expect(params.get("pick")).toBe("month");
    expect(params.get("at")).toBe("2026-11");
  });

  it("says why nothing matched in the board's own words", () => {
    total = 0;
    setAddress("/pwd-cases?q=Nobody");
    render(<MasterSearch preset={PWD_CASES} path="/pwd-cases" emptyNote={<p>Decided ones come from DOL&apos;s quarterly files.</p>} />);
    expect(screen.getByText("No case matches this search.")).toBeInTheDocument();
    expect(screen.getByText("Decided ones come from DOL's quarterly files.")).toBeInTheDocument();
  });

  it("offers the same search across every program, from a page scoped to one", () => {
    setAddress("/pwd-cases?q=Acme");
    render(<MasterSearch preset={PWD_CASES} path="/pwd-cases" />);
    expect(screen.getByRole("link", { name: "Search every DOL program at once" })).toHaveAttribute("href", "/case-search?q=Acme");
  });
});

describe("a page's list with the search switched off", () => {
  it("asks nothing, keeps the box for a case number, and says the list is paused with the way to every case", () => {
    render(<MasterSearch preset={PWD_CASES} path="/pwd-cases" paused listId="browse" between={<p>Right now</p>} />);
    expect(asked()).toEqual([]);
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
    const list = document.getElementById("browse")!;
    expect(within(list).getByRole("status")).toHaveTextContent(/The list of cases is paused/);
    expect(within(list).getByRole("link", { name: "Search every case" })).toHaveAttribute("href", "/case-search");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("on the search of every case itself, links nowhere else", () => {
    setAddress("/case-search");
    render(<MasterSearch paused />);
    expect(screen.getByText(/The list of cases is paused/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Search every case" })).toBeNull();
  });
});

describe("a page's first rows drawn by the server", () => {
  it("shows them before the browser's own answer arrives, and the browser's once it does", () => {
    usePublicQuery.mockImplementation(() => ({ data: undefined, previous: undefined, failed: false, failure: null, retry: vi.fn() }));
    const seed = { rows: [ROW], total: 1, page: 1, per: 25, refused: [], query: "programs=pwd" };
    render(<MasterSearch preset={PWD_CASES} path="/pwd-cases" seed={seed} />);
    expect(within(screen.getByRole("table")).getByRole("link", { name: "P-100-26050-000004" })).toBeInTheDocument();
    // Read at the page size the screen asks for, it is the answer: the route isn't asked for it again.
    expect(asked()).toEqual([]);
    expect(screen.queryByText("Updating…")).toBeNull();
  });

  it("carries the page's counts too, so a page whose list the server drew asks the route nothing on arrival", () => {
    usePublicQuery.mockImplementation(() => ({ data: undefined, previous: undefined, failed: false, failure: null, retry: vi.fn() }));
    const seed = {
      rows: [ROW],
      total: 1,
      page: 1,
      per: 25,
      refused: [],
      query: "programs=pwd",
      facets: { program: [{ value: "pwd", n: 1 }], status_group: [{ value: "approved", n: 1 }] },
    };
    render(<MasterSearch preset={PWD_CASES} path="/pwd-cases" seed={seed} />);
    const calls = usePublicQuery.mock.calls.map((c) => String(c[0])).filter((u) => u !== "skip");
    expect(calls).toEqual([]);
    expect(screen.getByRole("region", { name: "How many cases match, by status" })).toHaveTextContent(/^1 case matches/);
  });

  it("draws in one column on a narrow page: the filters open from their buttons, with no side panel", () => {
    render(<MasterSearch preset={PWD_CASES} path="/pwd-cases" inColumn />);
    expect(screen.queryByRole("heading", { name: "Filters" })).toBeNull();
    // The filter buttons show at every width, never hidden for a side panel that isn't there.
    expect(screen.getByRole("list", { name: "Filter or sort by" }).closest(".lg\\:hidden")).toBeNull();
  });

  it("drops them once the reader's own search differs from the page's", () => {
    usePublicQuery.mockImplementation(() => ({ data: undefined, previous: undefined, failed: false, failure: null, retry: vi.fn() }));
    setAddress("/pwd-cases?q=Other");
    const seed = { rows: [ROW], total: 1, page: 1, per: 25, refused: [], query: "programs=pwd" };
    render(<MasterSearch preset={PWD_CASES} path="/pwd-cases" seed={seed} />);
    expect(screen.queryByRole("link", { name: "P-100-26050-000004" })).toBeNull();
  });
});
