// @vitest-environment jsdom
/**
 * The change browser's two honesty rules, and the filtering that hangs off
 * them.
 *
 * RULE ONE: A CONTROL THAT CANNOT WORK IS SHOWN, DISABLED, WITH ITS REASON.
 * DOL returns five fields on a live case - number, employer, job title, filing
 * date, status. Wage, law firm, worksite state and SOC arrive only when the
 * case is published in a quarterly file. Offering those as filters here would
 * return nothing and read as a broken site; omitting them leaves the reader
 * wondering. Both were rejected, so the test pins the third option.
 *
 * RULE TWO: A TRUNCATED LIST IS NOT SORTABLE. The prerendered slice is the
 * first rows of the day by employer. Sorting it by status would put a
 * confident-looking order over a sample, so every control stays off until the
 * whole day has arrived - which is also the state a reader with no JavaScript
 * keeps permanently, so the sentence beside the table has to be true then too.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import type { CaseChange, ChangeCalendar, ChangeDayFeed } from "@/lib/db/changes";
import { mergeChangeDays } from "@/lib/changeFeedRange";
import { CHANGE_SPEC } from "@/lib/lists/activityList";
import { filterSortList, readListAsk, suggestionsFor } from "@/lib/lists/serverList";

const usePublicQuery = vi.fn();
vi.mock("@/hooks/usePublicQuery", () => ({ usePublicQuery }));
// The page's address, empty unless a test sets it (a link carrying ?day= or ?program=).
const url = { params: new URLSearchParams() };
vi.mock("@/hooks/useUrlSearchParams", () => ({ useUrlSearchParams: () => url.params, useParamsFrozen: () => false }));

const { ChangeFeedBrowser } = await import("../ChangeFeedBrowser");

/**
 * The two records as production holds them. The gap between 2026-06-30 and
 * 2026-08-26 is genuine, so a fixture using round numbers would not exercise
 * the case the page exists to describe.
 */
const WINDOWS = {
  decided: { from: "2023-10-01", to: "2026-06-30" },
  observed: { from: "2026-08-26", to: "2026-09-03" },
};

function change(over: Partial<CaseChange> = {}): CaseChange {
  return {
    caseNumber: "G-100-25308-370619",
    program: "perm",
    observedOn: "2026-09-03",
    fromStatus: "ANALYST REVIEW",
    toStatus: "CERTIFIED",
    isFinal: true,
    employerName: "Flextronics International USA, Inc.",
    employerSlug: null,
    jobTitle: "Automation Engineer",
    filingDate: "2025-11-04",
    ...over,
  };
}

const CALENDAR: ChangeCalendar = {
  days: [
    { date: "2026-09-03", total: 587, byProgram: { perm: 279, pwd: 200, lca: 108 } },
    { date: "2026-09-02", total: 1090, byProgram: { perm: 1090, pwd: 0, lca: 0 } },
  ],
  observedSince: "2026-08-27",
  programSince: { perm: "2026-08-27", pwd: "2026-09-03", lca: "2026-09-03" },
  truncated: false,
};

const ROWS: CaseChange[] = [
  change({ caseNumber: "G-100-25308-370619", employerName: "Flextronics International USA, Inc." }),
  change({
    caseNumber: "G-100-25200-111111",
    employerName: "Amazon.com Services LLC",
    jobTitle: "Software Development Engineer",
    toStatus: "DENIED",
  }),
  change({
    caseNumber: "P-100-26100-222222",
    program: "pwd",
    employerName: "Zebra Technologies",
    jobTitle: "Data Scientist",
    fromStatus: "IN PROCESS",
    toStatus: "DETERMINATION ISSUED",
    filingDate: "2026-04-09",
  }),
];

function day(over: Partial<ChangeDayFeed> = {}): ChangeDayFeed {
  return {
    date: "2026-09-03",
    changes: ROWS,
    total: 587,
    byProgram: { perm: 2, pwd: 1, lca: 0 },
    transitions: [
      { fromStatus: "ANALYST REVIEW", toStatus: "CERTIFIED", n: 175 },
      { fromStatus: "ANALYST REVIEW", toStatus: "DENIED", n: 29 },
      { fromStatus: "IN PROCESS", toStatus: "DETERMINATION ISSUED", n: 121 },
    ],
    expiriesExcluded: 287,
    bulkExcluded: 0,
    ...over,
  };
}

/**
 * The route, as /api/case-changes answers since Nov 29 2026: the asked days added up, then one page of them by the
 * same rules the route uses. A day can be held back ("wait") or fail.
 */
function route(feeds: Record<string, ChangeDayFeed | "fail" | "wait">, retry = vi.fn()) {
  return (url: string) => {
    const u = new URL(url, "https://permtracker.app");
    if (u.pathname !== "/api/case-changes") return { data: undefined, failed: false, failure: null, retry };
    const dates = (u.searchParams.get("dates") ?? "").split(",");
    const got = dates.map((d) => feeds[d]);
    if (got.includes("fail")) return { data: undefined, failed: true, failure: { message: "The server didn't answer." }, retry };
    if (got.some((f) => f === "wait" || f === undefined)) return { data: undefined, failed: false, failure: null, retry };
    const merged = mergeChangeDays(got as ChangeDayFeed[])!;
    const { changes, ...dayFigures } = merged;
    const ask = readListAsk(u.searchParams, CHANGE_SPEC, { sort: "employer", desc: false, limit: 25 });
    const sorted = filterSortList(changes, CHANGE_SPEC, ask);
    return {
      data: {
        rows: sorted.slice(ask.offset, ask.offset + ask.limit),
        offset: ask.offset,
        matched: sorted.length,
        all: changes.length,
        suggestions: suggestionsFor(changes, CHANGE_SPEC, ask, sorted.length),
        day: dayFigures,
      },
      failed: false,
      failure: null,
      retry,
    };
  };
}

/** The state before the first page lands, and with the script broken. */
function pending() {
  usePublicQuery.mockReturnValue({ data: undefined, failed: false });
}
/** The state once it has: the route answers each page the browser asks for. */
function loaded(over: Partial<ChangeDayFeed> = {}) {
  const d = day(over);
  usePublicQuery.mockImplementation(route({ [d.date]: d }));
}

function caseNumbers(): string[] {
  const table = screen.getByRole("table");
  return within(table)
    .getAllByRole("row")
    .slice(1)
    // The case number's own link: a phone prints the row's other columns under it.
    .map((r) => r.cells[0]!.querySelector("a")!.textContent!.trim());
}

beforeEach(() => {
  usePublicQuery.mockReset();
  url.params = new URLSearchParams();
});

describe("filters DOL's data cannot support", () => {
  it("explains them on a date only the live check covers, one click away", () => {
    // 2026-09-03 is past DOL's last published file, so on THIS date the four
    // fields genuinely do not exist. The panel used to open itself here; since
    // 2026-10-01 it stays shut and its summary says why, so the feed is not
    // pushed down by four boxes. The explanation is still in the page.
    loaded();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);

    const panel = screen.getByText(/why wage, law firm, worksite and occupation are off/i).closest("details");
    expect(panel?.open).toBe(false);
    for (const why of [/no wage from the live case lookup/i, /attorney or agent only at publication/i,
                       /worksite is on the published record/i, /SOC code is on the published record/i]) {
      expect(screen.getByText(why)).toBeInTheDocument();
    }
  });

  it("says they WORK on a date inside the published files, and stays shut", () => {
    // THE OLD BEHAVIOUR WAS A BLANKET RULE AND IT WAS WRONG. These four exist
    // on every published case, so on a date DOL has published they are fully
    // filterable. Disabling them regardless taught the reader they can never
    // be used, which is what made a two-year-old date look unanswerable.
    loaded();
    render(
      <ChangeFeedBrowser
        calendar={CALENDAR}
        initialDay={{ ...day(), date: "2025-03-12" }}
        windows={WINDOWS}
      />,
    );

    const summary = screen.getByText(/available for these dates/i);
    expect(summary.closest("details")?.open).toBe(false);
    expect(screen.queryByText(/no wage from the live case lookup/i)).toBeNull();
  });

  it("sends the reader where those filters do work", () => {
    loaded();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    expect(screen.getByRole("link", { name: /decided case browser/i })).toHaveAttribute(
      "href",
      "/perm-cases",
    );
  });
});

describe("before the whole day has loaded", () => {
  it("turns search and filters off, and takes a sort at once, dimming the first rows until the day comes back in it", () => {
    pending();
    const { container } = render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);

    expect((screen.getByLabelText("Search these dates") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText("Changed from") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByLabelText("Program") as HTMLSelectElement).disabled).toBe(true);
    const employer = screen.getByRole("button", { name: /Employer/ }) as HTMLButtonElement;
    expect(employer.disabled).toBe(false);
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
    fireEvent.click(employer);
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it("says what is on screen without promising a load that may never come", () => {
    // This is also the prerendered sentence, so it has to read correctly for
    // somebody whose JavaScript never runs.
    pending();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    expect(screen.getByText(/Showing the first 3 of 587 changes/)).toBeTruthy();
  });

  it("still lets the day be changed, because that is a fresh request either way", () => {
    pending();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    expect((screen.getByLabelText("From date") as HTMLInputElement).disabled).toBe(false);
  });
});

describe("searching, filtering and sorting one day", () => {
  // The search asks the route once typing settles (a quarter second), so each look waits for the page.
  it("searches the case number, the employer and the job title", async () => {
    loaded();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    const box = screen.getByLabelText("Search these dates");

    fireEvent.change(box, { target: { value: "flextronics" } });
    await waitFor(() => expect(caseNumbers()).toEqual(["G-100-25308-370619"]));

    fireEvent.change(box, { target: { value: "Data Scientist" } });
    await waitFor(() => expect(caseNumbers()).toEqual(["P-100-26100-222222"]));

    fireEvent.change(box, { target: { value: "25200" } });
    await waitFor(() => expect(caseNumbers()).toEqual(["G-100-25200-111111"]));
  });

  it("filters on each end of the transition independently", () => {
    // A count cannot show a transition, and neither can one end of it:
    // "everything that became CERTIFIED" and "everything that left ANALYST
    // REVIEW" are different questions.
    loaded();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);

    fireEvent.change(screen.getByLabelText("Changed to"), { target: { value: "DENIED" } });
    expect(caseNumbers()).toEqual(["G-100-25200-111111"]);

    fireEvent.change(screen.getByLabelText("Changed to"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Changed from"), { target: { value: "IN PROCESS" } });
    expect(caseNumbers()).toEqual(["P-100-26100-222222"]);
  });

  it("filters by program, and disables a program with nothing that day", () => {
    loaded();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    const select = screen.getByLabelText("Program") as HTMLSelectElement;

    fireEvent.change(select, { target: { value: "pwd" } });
    expect(caseNumbers()).toEqual(["P-100-26100-222222"]);

    // Shown with its count rather than hidden: a program with nothing on this
    // day is a fact about the day, and hiding it reads as the program not
    // existing at all.
    const lca = within(select).getByRole("option", { name: /H-1B LCA/ }) as HTMLOptionElement;
    expect(lca.disabled).toBe(true);
    expect(lca.textContent).toContain("(0)");
  });

  it("opens on the program a link names (?program=pwd: the daily page's \"every wage request DOL moved that day\")", () => {
    url.params = new URLSearchParams("program=pwd");
    loaded();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    expect((screen.getByLabelText("Program") as HTMLSelectElement).value).toBe("pwd");
    expect(caseNumbers()).toEqual(["P-100-26100-222222"]);
  });

  it("ignores a program it doesn't know, and shows every program", () => {
    url.params = new URLSearchParams("program=bogus");
    loaded();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    expect((screen.getByLabelText("Program") as HTMLSelectElement).value).toBe("");
    expect(caseNumbers().length).toBeGreaterThan(1);
  });

  it("sorts on any column, and a click on the active one reverses it", () => {
    loaded();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);

    // Employer ascending is the default, and it is already active, so the
    // first click on that header flips it rather than re-applying it.
    expect(caseNumbers()[0]).toBe("G-100-25200-111111"); // Amazon
    fireEvent.click(screen.getByRole("button", { name: /^Employer/ }));
    expect(caseNumbers()[0]).toBe("P-100-26100-222222"); // Zebra
    fireEvent.click(screen.getByRole("button", { name: /^Employer/ }));
    expect(caseNumbers()[0]).toBe("G-100-25200-111111");

    // A different column starts in the direction that column is read in: a
    // date newest-first, a name A to Z.
    fireEvent.click(screen.getByRole("button", { name: /^Filed/ }));
    expect(caseNumbers()[0]).toBe("P-100-26100-222222"); // 2026-04-09
    fireEvent.click(screen.getByRole("button", { name: /^Changed to/ }));
    expect(caseNumbers()[0]).toBe("G-100-25308-370619"); // CERTIFIED
  });

  it("reports how many matched, and offers a way back when nothing does", async () => {
    loaded();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);

    fireEvent.change(screen.getByLabelText("Search these dates"), {
      target: { value: "no such employer" },
    });
    await waitFor(() => expect(screen.queryByRole("table")).toBeNull());
    // The empty state names the day's real size, so "no results" cannot be
    // mistaken for "DOL did nothing".
    const empty = screen.getByText(/Nothing on .* matches that/);
    expect(empty.textContent).toContain("587");

    fireEvent.click(screen.getByRole("button", { name: /Clear filters/i }));
    await waitFor(() => expect(caseNumbers()).toHaveLength(3));
  });
});

describe("a day with nothing in it", () => {
  // The control walk picked the newest day alone and read: "Nothing on Thursday, November 12, 2026 matches that. The
  // day itself holds 0 changes, so clearing the filters will bring them back." No filter was on, and there was
  // nothing to bring back (Nov 12 2026).
  const nothing = { changes: [], total: 0, byProgram: { perm: 0, pwd: 0, lca: 0 }, transitions: [], expiriesExcluded: 0 };

  it("says no change is recorded, and never offers filters that aren't on", () => {
    // Arrange: a weekday our check covers, with no change on it.
    loaded({ ...nothing, date: "2026-09-03" });

    // Act
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day({ ...nothing, date: "2026-09-03" })} windows={WINDOWS} />);

    // Assert
    expect(screen.queryByText(/clearing the filters/)).toBeNull();
    expect(screen.queryByText(/matches that/)).toBeNull();
    expect(screen.getByText(/Our checks recorded no change on Thursday, September 3, 2026\./)).toBeInTheDocument();
  });

  it("says only that a weekend is quieter when the empty day is one", () => {
    // A Saturday inside the days our check covers (the record here runs Aug 26 to Sep 3). The record holds changes
    // on weekends too (LCAs by the thousand on a Sunday), so the line never says DOL does nothing on one.
    loaded({ ...nothing, date: "2026-08-29" });
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day({ ...nothing, date: "2026-08-29" })} windows={WINDOWS} />);
    expect(screen.getByText(/Our checks recorded no change on Saturday, August 29, 2026\. DOL moves fewer cases on a weekend\./)).toBeInTheDocument();
    expect(screen.queryByText(/doesn't decide/)).toBeNull();
  });

  it("names the federal holiday when the empty day is one, and claims nothing more", () => {
    // Labor Day 2026, a Monday inside the days our check covers when the record runs to Sep 8.
    loaded({ ...nothing, date: "2026-09-07" });
    render(
      <ChangeFeedBrowser
        calendar={CALENDAR}
        initialDay={day({ ...nothing, date: "2026-09-07" })}
        windows={{ ...WINDOWS, observed: { from: WINDOWS.observed!.from, to: "2026-09-08" } }}
      />,
    );
    expect(screen.getByText(/Our checks recorded no change on Monday, September 7, 2026\. It was Labor Day, a federal holiday\./)).toBeInTheDocument();
    expect(screen.queryByText(/was closed/)).toBeNull();
  });

  it("opens the explanation by itself when no record covers the day picked", () => {
    // A day between DOL's last file (June 30) and our check's first day (Aug 26) showed "We hold nothing for these
    // dates" over a shut fold, with every control off and no list: the reason was one press away (the control walk
    // read it as a dead end, Nov 12 2026).
    pending();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day({ ...nothing, date: "2026-08-10" })} windows={WINDOWS} />);
    const fold = screen.getByText("We hold nothing for these dates").closest("details")!;
    expect(fold.open).toBe(true);
    expect(fold.textContent).toContain("It doesn't mean DOL did nothing.");
    // Open, the heading is followed by the reason: the heading's own words aren't printed a second time under it.
    expect(fold.textContent!.match(/We hold nothing for these dates/g)).toHaveLength(1);
  });

  it("says where the record starts for a day before DOL's first file, never the gap's explanation", () => {
    // The day before the oldest file read: "our own record starts 2026-08-27. Dates between the two are a gap in
    // the record". That day isn't between the two records, it's before both (the control walk, Nov 13 2026).
    pending();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day({ ...nothing, date: "2023-09-01" })} windows={WINDOWS} />);
    const fold = screen.getByText("We hold nothing for these dates").closest("details")!;
    expect(fold.open).toBe(true);
    expect(fold.textContent).toContain("The oldest DOL file held here starts on 2023-10-01, and these dates are earlier.");
    expect(fold.textContent).not.toContain("gap in the record");
    expect(fold.textContent).not.toContain("our own record starts");
  });

  it("leaves the explanation shut on a day a record covers", () => {
    loaded();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    const fold = screen.getByText("Newer than DOL's last file: what our check saw change").closest("details")!;
    expect(fold.open).toBe(false);
  });

  it("still names the day's size when a filter is what emptied it", async () => {
    loaded();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    fireEvent.change(screen.getByLabelText("Search these dates"), { target: { value: "no such employer" } });
    await waitFor(() => expect(screen.getByText(/Nothing on .* matches that/).textContent).toContain("587"));
  });
});

describe("a day's changes, a page sized for the screen", () => {
  // 25 rows a page at every width was 3.2 phone screens of rows (the control walk at 390px, Nov 13 2026).
  const many = Array.from({ length: 60 }, (_, i) => change({ caseNumber: `G-100-25308-${String(i).padStart(6, "0")}` }));
  const screenIs = (narrow: boolean) =>
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: narrow && q.includes("max-width"),
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  afterEach(() => vi.unstubAllGlobals());
  const show = () => {
    loaded({ changes: many, total: 60 });
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day({ changes: many, total: 60 })} windows={WINDOWS} />);
  };
  const pressed = (n: number) => screen.getByRole("button", { name: `${n} rows per page` }).getAttribute("aria-pressed");

  it("shows ten rows on a phone, and the choice says so", () => {
    // Arrange
    screenIs(true);
    // Act
    show();
    // Assert
    expect(caseNumbers()).toHaveLength(10);
    expect(pressed(10)).toBe("true");
  });

  it("shows 25 on a wide screen", () => {
    screenIs(false);
    show();
    expect(caseNumbers()).toHaveLength(25);
    expect(pressed(25)).toBe("true");
  });

  it("keeps every size it offered before, and the reader's pick wins over the screen", () => {
    screenIs(true);
    show();
    for (const n of [10, 25, 50, 100, 250]) expect(screen.getByRole("button", { name: `${n} rows per page` })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "50 rows per page" }));
    expect(caseNumbers()).toHaveLength(50);
    expect(pressed(50)).toBe("true");
  });
});

describe("what the day itself leaves out", () => {
  it("names both exclusions, with the count each one costs THAT day", () => {
    // Rendered on the server once, this would keep describing the day the page
    // was built for while the reader looked at another one.
    loaded({ expiriesExcluded: 92_113, bulkExcluded: 2_410 });
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);

    const note = screen.getByText(/Left out of that count/);
    expect(note.textContent).toContain("92,113");
    expect(note.textContent).toContain("2,410");
    expect(note.textContent).toMatch(/180-day/);
    expect(note.textContent).toMatch(/catching up/);
  });

  it("says nothing when a day excluded nothing, rather than printing a zero", () => {
    loaded({ expiriesExcluded: 0, bulkExcluded: 0 });
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    expect(screen.queryByText(/Left out of that count/)).toBeNull();
  });
});

describe("the kinds of change, as chips", () => {
  const MANY = Array.from({ length: 9 }, (_, i) => ({
    fromStatus: `FROM ${i}`,
    toStatus: `TO ${i}`,
    n: 100 - i,
  }));

  it("shows the six busiest until asked, then every kind", () => {
    loaded({ transitions: MANY });
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day({ transitions: MANY })} windows={WINDOWS} />);
    expect(screen.getAllByRole("button", { pressed: false }).filter((b) => /From \d/.test(b.textContent ?? ""))).toHaveLength(6);
    expect(screen.queryByText("To 8")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /show all 9 kinds of change/i }));
    expect(screen.getByText("To 8")).toBeInTheDocument();
  });

  it("offers no toggle when every kind already fits", () => {
    loaded();
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    expect(screen.queryByRole("button", { name: /show all/i })).toBeNull();
  });
});

describe("a range of days DOL hasn't published yet", () => {
  // Until Nov 11 2026 a range here loaded nothing and the program picker read "All programs (0)".
  const SEP2 = day({
    date: "2026-09-02",
    changes: [change({ caseNumber: "G-100-25300-999999", observedOn: "2026-09-02", employerName: "Yesterday Corp", toStatus: "WITHDRAWN" })],
    total: 1090,
    byProgram: { perm: 1090, pwd: 0, lca: 0 },
    transitions: [
      { fromStatus: "ANALYST REVIEW", toStatus: "CERTIFIED", n: 1000 },
      { fromStatus: "ANALYST REVIEW", toStatus: "WITHDRAWN", n: 90 },
    ],
    expiriesExcluded: 13,
  });
  const SEP3 = day();

  /** Answer the range's one request from each day's fixture. */
  function byDay(feeds: Record<string, ChangeDayFeed | "fail" | "wait">, retry = vi.fn()) {
    usePublicQuery.mockImplementation(route(feeds, retry));
    return retry;
  }
  /** Every day any request asked for. */
  const asked = () => [
    ...new Set(
      usePublicQuery.mock.calls
        .map((c) => String(c[0]))
        .filter((u) => u.includes("case-changes"))
        .flatMap((u) => (new URL(u, "https://permtracker.app").searchParams.get("dates") ?? "").split(",")),
    ),
  ];

  /** Moving From on a single day moves To with it, so a range is From first, then To back out. */
  function widenTo(from: string, to = "2026-09-03") {
    fireEvent.change(screen.getByLabelText("From date"), { target: { value: from } });
    fireEvent.change(screen.getByLabelText("To date"), { target: { value: to } });
  }

  it("loads each day in the range and adds them up, where it used to print zeros", () => {
    byDay({ "2026-09-03": SEP3, "2026-09-02": SEP2 });
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    widenTo("2026-09-02");

    expect(asked()).toEqual(expect.arrayContaining(["2026-09-03", "2026-09-02"]));
    // 587 + 1,090, and each program's own sum.
    expect(screen.getByRole("option", { name: "All programs (1,677)" })).toBeInTheDocument();
    expect(screen.getByText(/4 changes from Wednesday, September 2, 2026 to Thursday, September 3, 2026/)).toBeInTheDocument();
    // Rows from both days, each with the day it was seen.
    const table = screen.getByRole("table");
    expect(within(table).getByRole("columnheader", { name: /Seen/ })).toBeInTheDocument();
    // The column's own cells: a phone repeats the name under the case number.
    const column = { selector: "td, td > a" };
    expect(within(table).getByText("Yesterday Corp", column)).toBeInTheDocument();
    expect(within(table).getByText("Flextronics International USA, Inc.", column)).toBeInTheDocument();
    expect(within(table).getAllByText("2026-09-02").length).toBeGreaterThan(0);
  });

  it("adds a kind of change that both days hold into one chip", () => {
    byDay({ "2026-09-03": SEP3, "2026-09-02": SEP2 });
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    widenTo("2026-09-02");
    // 175 on the 3rd and 1,000 on the 2nd.
    expect(screen.getByRole("button", { name: /ANALYST REVIEW.*CERTIFIED.*1,175/i })).toBeInTheDocument();
  });

  it("shows no total until every day has arrived, so a part is never read as the whole", () => {
    byDay({ "2026-09-03": SEP3, "2026-09-02": "wait" });
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    widenTo("2026-09-02");
    expect(screen.getByRole("status")).toHaveTextContent("Loading 2 days of changes…");
    expect(screen.queryByRole("table")).toBeNull();
    // No count is printed while it isn't known: "(0)" beside a program would read as "DOL moved nothing".
    expect(screen.getByRole("option", { name: "All programs" })).toBeInTheDocument();
    expect(screen.getAllByRole("option").filter((o) => /\(0\)/.test(o.textContent ?? ""))).toHaveLength(0);
  });

  it("names a range that didn't come back, and asks again", () => {
    const retry = byDay({ "2026-09-03": SEP3, "2026-09-02": "fail" });
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    widenTo("2026-09-02");
    expect(screen.getByText(/One of those days/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("says so in words when the range holds no day with a change", () => {
    byDay({});
    const windows = { ...WINDOWS, observed: { from: "2026-08-26", to: "2026-09-03" } };
    render(<ChangeFeedBrowser calendar={{ ...CALENDAR, days: [CALENDAR.days[0]!] }} initialDay={day()} windows={windows} />);
    // Aug 30 to Sep 1: inside our record, and the calendar lists no day there.
    widenTo("2026-08-30", "2026-09-01");
    expect(screen.getByText(/Our check recorded no change between Sunday, August 30, 2026 and Tuesday, September 1, 2026/)).toBeInTheDocument();
    expect(asked()).not.toContain("2026-08-31");
  });

  it("has a request slot for every day a range can load, and says how many days it left out", async () => {
    const { RANGE_DAYS_MAX } = await import("@/lib/changeFeedRange");
    const many = Array.from({ length: RANGE_DAYS_MAX + 2 }, (_, i) => `2026-09-${String(RANGE_DAYS_MAX + 2 - i).padStart(2, "0")}`);
    const calendar: ChangeCalendar = {
      ...CALENDAR,
      days: many.map((date) => ({ date, total: 10, byProgram: { perm: 10, pwd: 0, lca: 0 } })),
    };
    byDay(Object.fromEntries(many.map((date) => [date, day({ date, total: 10, changes: [change({ caseNumber: `G-100-25300-${date.slice(8)}0000`, observedOn: date })] })])));
    const windows = { ...WINDOWS, observed: { from: "2026-08-26", to: many[0]! } };
    render(<ChangeFeedBrowser calendar={calendar} initialDay={day({ date: many[0]! })} windows={windows} />);
    widenTo("2026-09-01", many[0]!);

    // The newest RANGE_DAYS_MAX days of the range were asked for, and no older one.
    const newest = many.slice(0, RANGE_DAYS_MAX);
    expect(asked()).toEqual(expect.arrayContaining(newest));
    expect(asked()).not.toContain(many[RANGE_DAYS_MAX]);
    expect(screen.getByRole("option", { name: `All programs (${RANGE_DAYS_MAX * 10})` })).toBeInTheDocument();
    expect(screen.getByText(/These are the newest 7 days of the range that hold a change/)).toHaveTextContent("2 earlier days aren't loaded");
  });

  it("keeps a single day exactly as it was: one day asked, no day column", () => {
    byDay({ "2026-09-03": SEP3 });
    render(<ChangeFeedBrowser calendar={CALENDAR} initialDay={day()} windows={WINDOWS} />);
    expect(asked()).toEqual(["2026-09-03"]);
    expect(within(screen.getByRole("table")).queryByRole("columnheader", { name: /Seen/ })).toBeNull();
    expect(screen.getByText(/3 changes on Thursday, September 3, 2026/)).toBeInTheDocument();
  });
});
