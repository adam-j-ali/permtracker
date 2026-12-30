// @vitest-environment jsdom
/**
 * The master search's parts, each on its own: the box sends a number to its case and words to the search; the
 * answer's picture counts every status and is the status filter; each chip takes its filter off; the filters count
 * their values and start a new search from page one; the list tags every source and sorts by its columns; the bars
 * mark the period under way and list a period's cases; a comparison says its change as a number, a percent and the
 * two periods.
 */
import { RECEIVED_DAYS_ON } from "@/lib/search/receivedDays";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/case-search" }));

const { CaseSearchBox } = await import("../CaseSearchBox");
const { StatusMix } = await import("../StatusMix");
const { FilterChips } = await import("../FilterChips");
const { FilterPanel } = await import("../FilterPanel");
const { ResultsList, nextSort } = await import("../ResultsList");
const { PeriodView, tickOf, tickAt } = await import("../PeriodView");
const { ComparePanel, changeWords } = await import("../ComparePanel");
const { EMPTY_QUERY } = await import("@/lib/search/query");
const { DEFAULT_VIEW } = await import("@/lib/search/address");

import type { SearchCase, CompareWire } from "../searchParts";
import type { SeriesPoint } from "@/lib/search/engine";

afterEach(cleanup);

describe("CaseSearchBox", () => {
  const assign = vi.fn();
  beforeEach(() => {
    assign.mockReset();
    Object.defineProperty(window, "location", { value: { ...window.location, assign, href: "http://localhost/case-search", pathname: "/case-search", search: "" }, writable: true });
  });

  it("opens a typed DOL case number's page, and a receipt's lookup, without searching", () => {
    const onSearch = vi.fn();
    render(<CaseSearchBox value="" onSearch={onSearch} />);
    const box = screen.getByRole("searchbox");
    fireEvent.change(box, { target: { value: "g-100-26045-000001" } });
    fireEvent.submit(box.closest("form")!);
    expect(assign).toHaveBeenCalledWith("/perm-case-status?case=G-100-26045-000001");
    fireEvent.change(box, { target: { value: "IOE0000000001" } });
    fireEvent.submit(box.closest("form")!);
    expect(assign).toHaveBeenLastCalledWith("/uscis-case-status?receipt=IOE0000000001");
    expect(onSearch).not.toHaveBeenCalled();
  });

  it("searches words, and keeps no browser history of them", () => {
    const onSearch = vi.fn();
    render(<CaseSearchBox value="" onSearch={onSearch} />);
    const box = screen.getByRole("searchbox");
    expect(box).toHaveAttribute("autocomplete", "off");
    fireEvent.change(box, { target: { value: "  Acme Corp " } });
    fireEvent.submit(box.closest("form")!);
    expect(onSearch).toHaveBeenCalledWith("Acme Corp");
  });
});

describe("StatusMix", () => {
  it("says when the statuses were last brought up to date, in Eastern time, and nothing when that isn't known", () => {
    const { unmount } = render(
      <StatusMix total={3} counts={{ approved: 3 }} picked={[]} onToggle={vi.fn()} updatedAt={Date.UTC(2026, 11, 2, 14, 52)} />,
    );
    expect(screen.getByText("Statuses as of 9:52 AM ET, Dec 2")).toBeInTheDocument();
    unmount();
    render(<StatusMix total={3} counts={{ approved: 3 }} picked={[]} onToggle={vi.fn()} updatedAt={null} />);
    expect(screen.queryByText(/Statuses as of/)).toBeNull();
  });

  it("leads with the total and names every status with its count", () => {
    render(<StatusMix total={1204} counts={{ approved: 900, denied: 104, waiting: 200 }} picked={[]} onToggle={vi.fn()} />);
    expect(screen.getByText("1,204")).toBeInTheDocument();
    // With no program picked the approved group names every program's word.
    expect(screen.getByRole("button", { name: /Certified, determined or approved 900/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /Waiting 200/ })).toBeInTheDocument();
  });

  it("names the approved group in the picked programs' own word (Dec 2 2026)", () => {
    const { unmount } = render(<StatusMix total={900} counts={{ approved: 900 }} picked={[]} onToggle={vi.fn()} programs={["perm"]} />);
    expect(screen.getByRole("button", { name: /^Certified 900/ })).toBeInTheDocument();
    unmount();
    render(<StatusMix total={900} counts={{ approved: 900 }} picked={[]} onToggle={vi.fn()} programs={["pwd"]} />);
    expect(screen.getByRole("button", { name: /^Determined 900/ })).toBeInTheDocument();
  });

  it("is the status filter: a press picks or drops that status", () => {
    const onToggle = vi.fn();
    render(<StatusMix total={900} counts={{ approved: 900, denied: 104 }} picked={["approved"]} onToggle={onToggle} />);
    const certified = screen.getByRole("button", { name: /Certified, determined or approved/ });
    expect(certified).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /Denied/ }));
    expect(onToggle).toHaveBeenCalledWith("denied");
  });
});

describe("FilterChips", () => {
  it("takes one filter off from page one, with its count, and clears them all but the sort", () => {
    const onChange = vi.fn();
    const query = { ...EMPTY_QUERY, programs: ["perm" as const], groups: ["approved" as const], filedFrom: "2026-04-01", sort: "decided-desc" as const, page: 3 };
    render(<FilterChips query={query} names={{}} counts={{ "program:perm": 51234 }} onChange={onChange} />);
    expect(screen.getByRole("button", { name: "Remove PERM 51,234" })).toHaveTextContent("51,234");
    fireEvent.click(screen.getByRole("button", { name: "Remove Filed from Apr 1, 2026" }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ filedFrom: null, programs: ["perm"], page: 1 }));
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ programs: [], groups: [], filedFrom: null, sort: "decided-desc" }));
  });

  it("draws nothing for a search with no filters", () => {
    const { container } = render(<FilterChips query={EMPTY_QUERY} names={{}} onChange={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("FilterPanel", () => {
  it("offers the agency's own status words for the picked program as a fixed list, and a pick filters by them", () => {
    const onNeed = vi.fn();
    const onChange = vi.fn();
    render(<FilterPanel query={{ ...EMPTY_QUERY, programs: ["perm"] }} onChange={onChange} facets={{}} onNeed={onNeed} idPrefix="t" />);
    const fold = screen.getByText("Status in the agency's own words", { selector: "summary span" }).closest("details")!;
    fold.open = true;
    fireEvent(fold, new Event("toggle"));
    // Never counted: no request for it.
    expect(onNeed).not.toHaveBeenCalledWith("status");
    fireEvent.click(screen.getByLabelText(/expired/i, { selector: "input" }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ statuses: ["CERTIFIED - EXPIRED"] }));
  });

  it("counts each program and status, and a tick starts a new search from page one", () => {
    const onChange = vi.fn();
    render(
      <FilterPanel
        query={{ ...EMPTY_QUERY, page: 5 }}
        onChange={onChange}
        facets={{ program: [{ value: "perm", n: 440000 }], status_group: [{ value: "waiting", n: 120000 }] }}
        onNeed={vi.fn()}
        idPrefix="t"
      />,
    );
    // The PERM cases, never the lists beside them whose names start with PERM.
    const perm = screen.getByLabelText(/^PERM(?! (wages|layoff))/);
    expect(perm.closest("label")).toHaveTextContent("440,000");
    fireEvent.click(perm);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ programs: ["perm"], page: 1 }));
    fireEvent.change(screen.getAllByLabelText(/From/)[0]!, { target: { value: "2026-05-01" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ filedFrom: "2026-05-01" }));
  });

  it("asks for a folded filter's counts only when it's opened", () => {
    const onNeed = vi.fn();
    render(<FilterPanel query={EMPTY_QUERY} onChange={vi.fn()} facets={{}} onNeed={onNeed} idPrefix="t" />);
    expect(onNeed).not.toHaveBeenCalled();
    const fold = screen.getByText("Worksite state", { selector: "summary span" }).closest("details")!;
    fold.open = true;
    fireEvent(fold, new Event("toggle"));
    expect(onNeed).toHaveBeenCalledWith("state");
  });

  it("takes any number of states, each a tick box with its count, in an order that stays put (Dec 2 2026)", () => {
    const onChange = vi.fn();
    const facets = { state: [{ value: "CA", n: 900 }, { value: "TX", n: 400 }, { value: "NY", n: 300 }] };
    const { rerender } = render(<FilterPanel query={EMPTY_QUERY} onChange={onChange} facets={facets} onNeed={vi.fn()} idPrefix="t" />);
    // A reported I-140's service center is a Texas of its own: the state is the one with its count.
    fireEvent.click(screen.getByRole("checkbox", { name: /Texas.*400/ }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ states: ["TX"], page: 1 }));
    rerender(<FilterPanel query={{ ...EMPTY_QUERY, states: ["TX"] }} onChange={onChange} facets={facets} onNeed={vi.fn()} idPrefix="t" />);
    fireEvent.click(screen.getByRole("checkbox", { name: /California/ }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ states: ["TX", "CA"] }));
    const names = screen.getAllByRole("checkbox").map((b) => b.closest("label")?.textContent ?? "").filter((t) => /(California|Texas|New York).*\d/.test(t));
    expect(names.map((t) => t.replace(/[\d,]+$/, "").trim())).toEqual(["California", "Texas", "New York"]);
    // A picked state this search counts none of still shows, first, so it can be taken off.
    rerender(<FilterPanel query={{ ...EMPTY_QUERY, states: ["WY"] }} onChange={onChange} facets={facets} onNeed={vi.fn()} idPrefix="t" />);
    expect(screen.getByRole("checkbox", { name: /Wyoming/ })).toBeChecked();
  });

  it("finds a value by name in a long list", () => {
    const facets = { soc_group: Array.from({ length: 20 }, (_, i) => ({ value: `15-12${String(i).padStart(2, "0")}`, n: 100 - i })) };
    render(<FilterPanel query={EMPTY_QUERY} onChange={vi.fn()} facets={facets} onNeed={vi.fn()} idPrefix="t" socNames={{ "15-1205": "Data Scientists" }} />);
    fireEvent.change(screen.getByLabelText("Find an occupation"), { target: { value: "data" } });
    expect(screen.getByRole("checkbox", { name: /Data Scientists/ })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /15-1200/ })).toBeNull();
  });

  it("asks for both sides' counts when the changed status is opened, and picks a side and the days", () => {
    const onNeed = vi.fn();
    const onChange = vi.fn();
    const facets = { changed_from: [{ value: "ANALYST REVIEW", n: 1210 }], changed_to: [{ value: "CERTIFIED", n: 1102 }, { value: "DENIED", n: 71 }] };
    render(<FilterPanel query={EMPTY_QUERY} onChange={onChange} facets={facets} onNeed={onNeed} idPrefix="t" />);
    const fold = screen.getByText("Changed status", { selector: "summary span" }).closest("details")!;
    fold.open = true;
    fireEvent(fold, new Event("toggle"));
    expect(onNeed).toHaveBeenCalledWith("changed_from");
    expect(onNeed).toHaveBeenCalledWith("changed_to");
    fireEvent.click(within(fold).getByRole("checkbox", { name: /Certified/ }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ changedTo: ["CERTIFIED"], page: 1 }));
    // The quick picks read as separate words (the rendered glued-text check failed "TodayLast 7 days", Dec 2 2026).
    expect(fold.textContent).toContain("Today Last 7 days Last 30 days Any day");
    fireEvent.click(within(fold).getByRole("button", { name: "Last 7 days" }));
    const last = onChange.mock.calls.at(-1)![0];
    expect(last.changedEnd).toBeNull();
    expect(last.changedStart).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("reads a typed wage when the box is left", () => {
    const onChange = vi.fn();
    render(<FilterPanel query={EMPTY_QUERY} onChange={onChange} facets={{}} onNeed={vi.fn()} idPrefix="t" />);
    const from = screen.getByPlaceholderText("$80,000");
    fireEvent.change(from, { target: { value: "$120,000" } });
    fireEvent.blur(from);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ wageMin: 120000, wageMax: null }));
  });

  // Dec 9 2026: the USCIS receipts our sample checked, by any of their own filters.
  it("offers a receipt's form, service center, block, received months and move days, asking their counts when opened", () => {
    const onNeed = vi.fn();
    const onChange = vi.fn();
    const facets = { form: [{ value: "I-485", n: 1200 }, { value: "I-765", n: 900 }], center: [{ value: "IOE", n: 1500 }, { value: "EAC", n: 600 }] };
    render(<FilterPanel query={EMPTY_QUERY} onChange={onChange} facets={facets} onNeed={onNeed} idPrefix="t" />);
    const fold = screen.getByText("USCIS receipt", { selector: "summary span" }).closest("details")!;
    fold.open = true;
    fireEvent(fold, new Event("toggle"));
    expect(onNeed).toHaveBeenCalledWith("form");
    expect(onNeed).toHaveBeenCalledWith("center");
    expect(fold.textContent).toContain("USCIS publishes no employer for a receipt");
    fireEvent.click(within(fold).getByRole("checkbox", { name: /I-485/ }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ forms: ["I-485"], page: 1 }));
    fireEvent.click(within(fold).getByRole("checkbox", { name: /Vermont Service Center \(EAC\)/ }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ centers: ["EAC"] }));
    const block = within(fold).getByLabelText("Receipt block");
    fireEvent.change(block, { target: { value: "ioe 09366, nope" } });
    fireEvent.blur(block);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ blocks: ["IOE09366"] }));
    expect(within(fold).getByRole("status")).toHaveTextContent("Not a receipt block: nope");
    expect(block).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(within(fold).getAllByLabelText(/From/)[0]!, { target: { value: "2026-03" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ receivedFrom: "2026-03" }));
    fireEvent.change(within(fold).getAllByLabelText(/From/)[RECEIVED_DAYS_ON ? 2 : 1]!, { target: { value: "2026-11-01" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ movedFrom: "2026-11-01" }));
  });

  it("offers USCIS's own status words once the receipts are picked, and only the sorts the search can make", () => {
    render(<FilterPanel query={{ ...EMPTY_QUERY, programs: ["uscis"] }} onChange={vi.fn()} facets={{}} onNeed={vi.fn()} idPrefix="t" withSort />);
    expect(screen.getByLabelText(/Case Was Approved$/, { selector: "input" })).toBeInTheDocument();
    const sorts = [...(screen.getByLabelText("Sort") as HTMLSelectElement).options].map((o) => o.value);
    expect(sorts).toEqual(expect.arrayContaining(["form-asc", "moved-desc", "case-asc", "status-asc", "filed-desc"]));
    expect(sorts).not.toContain("employer-asc");
    cleanup();
    render(<FilterPanel query={EMPTY_QUERY} onChange={vi.fn()} facets={{}} onNeed={vi.fn()} idPrefix="t" withSort />);
    const dol = [...(screen.getByLabelText("Sort") as HTMLSelectElement).options].map((o) => o.value);
    expect(dol).toEqual(expect.arrayContaining(["state-asc", "job-desc", "firm-asc", "visa-asc", "occupation-asc", "case-desc", "status-asc"]));
    expect(dol).not.toContain("form-asc");
  });
});

const CASE: SearchCase = {
  program: "perm",
  caseNumber: "G-100-26045-000001",
  status: "CERTIFIED",
  statusGroup: "approved",
  filedOn: "2026-02-14",
  decidedOn: "2026-09-10",
  decidedSeen: true,
  employer: "Acme Corp",
  employerSlug: "acme-corp",
  jobTitle: "Software Engineer",
  state: "CA",
  wageYearly: 150000,
  firm: null,
  firmSlug: null,
  form: "ETA-9089",
  sources: ["file", "live"],
};

describe("ResultsList", () => {
  it("says the move that matched a search about moves, in the program's words", () => {
    render(<ResultsList rows={[{ ...CASE, moved: { from: "ANALYST REVIEW", to: "CERTIFIED", day: "2026-11-30" } }]} sort="filed-desc" onSort={vi.fn()} busy={false} />);
    expect(screen.getAllByText(/Moved from Analyst Review to Certified, Nov 30, 2026/).length).toBeGreaterThan(0);
  });

  it("links each case to its page and its employer, tags its sources, and never calls the day we saw a decision its day", () => {
    render(<ResultsList rows={[CASE]} sort="filed-desc" onSort={vi.fn()} />);
    const table = screen.getByRole("table");
    expect(within(table).getByRole("link", { name: "G-100-26045-000001" })).toHaveAttribute("href", "/perm-case-status?case=G-100-26045-000001");
    expect(within(table).getByRole("link", { name: "Acme Corp" })).toHaveAttribute("href", "/perm-employers/acme-corp");
    expect(within(table).getByText("DOL's file")).toBeInTheDocument();
    expect(within(table).getByText("DOL's live record")).toBeInTheDocument();
    expect(within(table).getByText(/^By [A-Z][a-z]{2} \d{1,2}, 20\d\d/)).toBeInTheDocument();
    expect(within(table).getByText("at most 208 days")).toBeInTheDocument();
    expect(screen.getByText(/our check first found the case decided on that day/)).toBeInTheDocument();
  });

  it("gives a wage request's expiry day a column of its own, only on a page that has one", () => {
    const wage = { ...CASE, program: "pwd", caseNumber: "P-100-26050-000004", status: "DETERMINATION ISSUED", decidedSeen: false, decidedOn: "2026-08-01", expiresOn: "2027-06-30" };
    render(<ResultsList rows={[wage, CASE]} sort="filed-desc" onSort={vi.fn()} />);
    const table = screen.getByRole("table");
    expect(within(table).getByRole("columnheader", { name: "Wage expires" })).toBeInTheDocument();
    expect(within(table).getAllByText(/Jun 30, 2027/)).toHaveLength(1);
    expect(screen.getByText(/wage expires Jun 30, 2027/)).toBeInTheDocument();
    cleanup();
    render(<ResultsList rows={[CASE]} sort="filed-desc" onSort={vi.fn()} />);
    expect(screen.queryByRole("columnheader", { name: "Wage expires" })).toBeNull();
  });

  it("gives DOL's own decision day as the day, with the days it took", () => {
    render(<ResultsList rows={[{ ...CASE, decidedSeen: false }]} sort="filed-desc" onSort={vi.fn()} />);
    const table = screen.getByRole("table");
    expect(within(table).getByText("208 days")).toBeInTheDocument();
    expect(within(table).queryByText(/^By /)).toBeNull();
    expect(screen.queryByText(/our check first found/)).toBeNull();
  });

  // Dec 9 2026: the boards' and the decided list's own lists became this one; what each of them showed stays.
  it("keeps what each program's old list showed: the form, the status's age, occupation, worksite, firm, visa, a wage as filed", () => {
    const job: SearchCase = {
      ...CASE,
      program: "h2a",
      caseNumber: "JO-A-300-26070-000005",
      soc: "45-2092",
      state: "GA",
      visa: "H-2A",
      firm: "Farm Law LLP",
      firmSlug: "farm-law-llp",
      wage: 16.5,
      wageUnit: "Hour",
      wageYearly: 34320,
      since: "2026-11-16",
      sinceOrEarlier: true,
    };
    render(<ResultsList rows={[job]} sort="filed-desc" onSort={vi.fn()} socNames={{ "45-2092": "Farmworkers and Laborers" }} />);
    const table = screen.getByRole("table");
    // A program name sits whole in a span of its own (KeepWhole): the line is read as one text.
    const line = (text: string) => (_: string, el: Element | null) => el?.textContent === text && [...(el?.children ?? [])].every((c) => c.textContent !== text);
    expect(within(table).getByText(line("H-2A job order"))).toBeInTheDocument();
    expect(within(table).getByText("In this status since Nov 16, 2026 or earlier")).toBeInTheDocument();
    expect(within(table).getByText("Occupation: Farmworkers and Laborers")).toBeInTheDocument();
    expect(within(table).getByText("Worksite: Georgia")).toBeInTheDocument();
    expect(within(table).getByText(line("Visa: H-2A"))).toBeInTheDocument();
    expect(within(table).getByRole("link", { name: "Farm Law LLP" })).toHaveAttribute("href", "/perm-attorneys/farm-law-llp");
    expect(within(table).getByText(/\$16\.50 per hour as filed/)).toBeInTheDocument();
    // A yearly wage says it once.
    cleanup();
    render(<ResultsList rows={[{ ...CASE, wage: 150000, wageUnit: "Year" }]} sort="filed-desc" onSort={vi.fn()} />);
    expect(screen.queryByText(/as filed/)).toBeNull();
  });

  // People pick their case out of an employer's list by the job title, and its end is often the part that differs
  // ("Software Engineer II, Payments" beside "Software Engineer II, Platform"): a phone's card never cuts it.
  it("shows a phone the whole job title, never cut to one line", () => {
    const { container } = render(<ResultsList rows={[{ ...CASE, jobTitle: "Software Engineer II, Payments" }]} sort="filed-desc" onSort={vi.fn()} />);
    const title = [...container.querySelectorAll("ul > li span")].find((s) => s.textContent === "Software Engineer II, Payments")!;
    expect(title).toBeTruthy();
    expect(title.className).not.toMatch(/truncate|line-clamp-1|whitespace-nowrap/);
  });

  it("shows a phone the first ten of a page the server drew, until its own page arrives", () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ ...CASE, caseNumber: `G-100-26045-0000${String(i).padStart(2, "0")}` }));
    const { container } = render(<ResultsList rows={rows} sort="filed-desc" onSort={vi.fn()} phoneMax={10} />);
    const cards = container.querySelectorAll("ul > li");
    expect([...cards].filter((li) => li.classList.contains("hidden"))).toHaveLength(2);
  });

  it("sorts by a column both ways, and says which way it's sorted", () => {
    const onSort = vi.fn();
    render(<ResultsList rows={[CASE]} sort="filed-desc" onSort={onSort} />);
    expect(screen.getByRole("columnheader", { name: /Filed/ })).toHaveAttribute("aria-sort", "descending");
    fireEvent.click(screen.getByRole("button", { name: /Filed/ }));
    expect(onSort).toHaveBeenCalledWith("filed-asc");
    fireEvent.click(screen.getByRole("button", { name: /Wage a year/ }));
    expect(onSort).toHaveBeenLastCalledWith("wage-desc");
    expect(nextSort("days", "days-asc")).toBe("days-desc");
  });

  // Dec 9 2026: every field a row shows sorts, each with its own button in its column's header.
  it("sorts by every field it shows, each both ways, and says which one is sorted and which way", () => {
    const onSort = vi.fn();
    const { rerender } = render(<ResultsList rows={[CASE]} sort="filed-desc" onSort={onSort} />);
    const first: [RegExp, string][] = [
      [/^Case$/, "case-asc"],
      [/^Status$/, "status-asc"],
      [/^Employer$/, "employer-asc"],
      [/^Job$/, "job-asc"],
      [/^Occupation$/, "occupation-asc"],
      [/^Worksite$/, "state-asc"],
      [/^Law firm$/, "firm-asc"],
      [/^Visa$/, "visa-asc"],
      [/^Decided$/, "decided-desc"],
      [/^Days$/, "days-asc"],
    ];
    for (const [name, sort] of first) {
      fireEvent.click(screen.getByRole("button", { name }));
      expect(onSort, String(name)).toHaveBeenLastCalledWith(sort);
    }
    rerender(<ResultsList rows={[CASE]} sort="state-asc" onSort={onSort} />);
    expect(screen.getByRole("columnheader", { name: /Worksite/ })).toHaveAttribute("aria-sort", "ascending");
    expect(screen.getByRole("columnheader", { name: /Filed/ })).not.toHaveAttribute("aria-sort");
    const worksite = screen.getByRole("button", { name: /^Worksite \(sorted up\)$/ });
    fireEvent.click(worksite);
    expect(onSort).toHaveBeenLastCalledWith("state-desc");
    // Each button is a whole tap target.
    for (const b of screen.getAllByRole("button")) expect(b.className, b.textContent ?? "").toMatch(/min-h-11/);
  });

  const RECEIPT: SearchCase = {
    program: "uscis",
    caseNumber: "IOE0000000002",
    status: "Case Was Approved",
    statusGroup: "approved",
    filedOn: "2026-03-01",
    decidedOn: "2026-11-20",
    decidedSeen: true,
    employer: null,
    employerSlug: null,
    jobTitle: null,
    state: null,
    wageYearly: null,
    firm: null,
    firmSlug: null,
    form: "I-485",
    sources: ["sample"],
    received: "2026-03",
    movedOn: "2026-11-20",
    checkedOn: "2026-11-30",
    block: "IOE00000",
    since: "2026-11-20",
    sinceOrEarlier: false,
  };

  it("lists receipts alone in a receipt's own columns, each sorting, the number opening its lookup", () => {
    const onSort = vi.fn();
    const quiet: SearchCase = { ...RECEIPT, caseNumber: "IOE0000000001", status: "Case Was Received", statusGroup: "waiting", decidedOn: null, movedOn: null, since: "2026-04-10", sinceOrEarlier: true, received: "2026-04" };
    render(<ResultsList rows={[RECEIPT, quiet]} sort="moved-desc" onSort={onSort} />);
    const table = screen.getByRole("table");
    expect(within(table).getByRole("link", { name: "IOE0000000002" })).toHaveAttribute("href", "/uscis-case-status?receipt=IOE0000000002");
    expect(within(table).getAllByRole("link", { name: "IOE00000" })[0]).toHaveAttribute("href", "/uscis-receipt-blocks/IOE00000");
    expect(within(table).getByText("Received Mar 2026")).toBeInTheDocument();
    expect(within(table).getByText("No move seen")).toBeInTheDocument();
    expect(within(table).getByText("In this status since Apr 10, 2026 or earlier")).toBeInTheDocument();
    expect(within(table).getAllByText("Checked Nov 30, 2026")).toHaveLength(2);
    // A receipt's filing day is its month's first: no count of days to a decision.
    expect(within(table).queryByText(/\d+ days/)).toBeNull();
    expect(within(table).queryByRole("button", { name: /Employer/ })).toBeNull();
    expect(screen.getByRole("columnheader", { name: /Status last moved/ })).toHaveAttribute("aria-sort", "descending");
    for (const [name, sort] of [[/^Receipt$/, "case-asc"], [/^Form$/, "form-asc"], [RECEIVED_DAYS_ON ? /^Received month$/ : /^Received$/, "filed-desc"]] as const) {
      fireEvent.click(within(table).getByRole("button", { name }));
      expect(onSort).toHaveBeenLastCalledWith(sort);
    }
  });

  it("shows a receipt among DOL's cases in DOL's columns, saying it has no employer, never leaving a gap", () => {
    render(<ResultsList rows={[CASE, RECEIPT]} sort="filed-desc" onSort={vi.fn()} />);
    const table = screen.getByRole("table");
    expect(within(table).getByText("USCIS publishes no employer for a receipt")).toBeInTheDocument();
    expect(within(table).getByText("Received Mar 2026")).toBeInTheDocument();
    expect(within(table).getByRole("button", { name: /^Employer$/ })).toBeInTheDocument();
  });
});

const point = (start: string, end: string, label: string, counts: Partial<SeriesPoint["counts"]>, current = false): SeriesPoint => {
  const full = { waiting: 0, approved: 0, denied: 0, withdrawn: 0, closed: 0, other: 0, ...counts };
  return { period: { grain: "month", start, end }, label, current, counts: full, total: Object.values(full).reduce((s, n) => s + n, 0) };
};

describe("PeriodView", () => {
  const points = [
    point("2026-10-01", "2026-10-31", "Oct 2026", { approved: 40, waiting: 10 }),
    point("2026-11-01", "2026-11-30", "Nov 2026", { approved: 30, denied: 5 }),
    point("2026-12-01", "2026-12-31", "Dec 2026", { approved: 3 }, true),
  ];

  it("draws a bar a period, marks the one under way, and lists a period's cases from its row", () => {
    const onPick = vi.fn();
    render(<PeriodView points={points} failed={false} view={{ ...DEFAULT_VIEW, mode: "period" }} onView={vi.fn()} onPick={onPick} />);
    expect(screen.getByText("so far")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-period]")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Nov 2026" }));
    expect(onPick).toHaveBeenCalledWith({ grain: "month", start: "2026-11-01", end: "2026-11-30" });
    fireEvent.click(document.querySelector('[data-period="2026-10-01"]')!);
    expect(onPick).toHaveBeenLastCalledWith(expect.objectContaining({ start: "2026-10-01" }));
  });

  it("changes the grain and the date it counts by", () => {
    const onView = vi.fn();
    render(<PeriodView points={points} failed={false} view={{ ...DEFAULT_VIEW, mode: "period" }} onView={onView} onPick={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Week" }));
    expect(onView).toHaveBeenLastCalledWith(expect.objectContaining({ grain: "week" }));
    fireEvent.click(screen.getByRole("button", { name: "Decided" }));
    expect(onView).toHaveBeenLastCalledWith(expect.objectContaining({ lens: "decided" }));
  });

  it("names every column when there are few, and never two names side by side at the newest end", () => {
    expect([0, 1, 2, 3].map((i) => tickAt(i, 4, 1))).toEqual([true, true, true, true]);
    const named = Array.from({ length: 27 }, (_, i) => i).filter((i) => tickAt(i, 27, 3));
    expect(named).toEqual([0, 3, 6, 9, 12, 15, 18, 21, 26]);
  });

  it("names each period short under its bar", () => {
    expect(tickOf({ grain: "month", start: "2026-01-01", end: "2026-01-31" }, "month")).toBe("Jan ’26");
    expect(tickOf({ grain: "quarter", start: "2026-04-01", end: "2026-06-30" }, "quarter")).toBe("Q2 ’26");
    expect(tickOf({ grain: "fy", start: "2025-10-01", end: "2026-09-30" }, "fy")).toBe("FY26");
  });
});

describe("ComparePanel", () => {
  const answer = {
    preset: "previous",
    label: "Nov 2026 vs Oct 2026",
    toDate: false,
    lens: "decided",
    base: { period: { grain: "month", start: "2026-11-01", end: "2026-11-30" }, label: "Nov 2026", counts: { approved: 30, denied: 5, waiting: 0, withdrawn: 0, closed: 0, other: 0 }, total: 35 },
    against: { period: { grain: "month", start: "2026-10-01", end: "2026-10-31" }, label: "Oct 2026", counts: { approved: 40, denied: 0, waiting: 10, withdrawn: 0, closed: 0, other: 0 }, total: 50 },
    change: {
      total: { delta: -15, pct: -30, direction: "down" },
      byGroup: {
        approved: { delta: -10, pct: -25, direction: "down" },
        denied: { delta: 5, pct: null, direction: "up" },
        waiting: { delta: -10, pct: -100, direction: "down" },
        withdrawn: { delta: 0, pct: null, direction: "same" },
        closed: { delta: 0, pct: null, direction: "same" },
        other: { delta: 0, pct: null, direction: "same" },
      },
    },
    refused: [],
  } as unknown as CompareWire;

  it("says the change as a number, a percent and the two periods by name", () => {
    render(<ComparePanel view={{ ...DEFAULT_VIEW, mode: "period", compare: "previous" }} onView={vi.fn()} points={[]} answer={answer} failed={false} />);
    expect(screen.getByText("Nov 2026 vs Oct 2026")).toBeInTheDocument();
    expect(screen.getAllByText("−15 (−30.0%)").length).toBeGreaterThan(0);
    expect(screen.getByText("+5 (none before)")).toBeInTheDocument();
  });

  it("offers each comparison in one press, and off", () => {
    const onView = vi.fn();
    render(<ComparePanel view={{ ...DEFAULT_VIEW, mode: "period" }} onView={onView} points={[]} answer={undefined} failed={false} />);
    fireEvent.click(screen.getByRole("button", { name: "A year earlier" }));
    expect(onView).toHaveBeenCalledWith(expect.objectContaining({ compare: "last-year" }));
    expect(changeWords({ delta: 0, pct: 0, direction: "same" })).toBe("No change");
  });
});
