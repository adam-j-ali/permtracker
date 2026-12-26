import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dolDayBounds } from "@/lib/dolDay";

/**
 * The change feed: the two filters that keep it honest, and the query shape
 * that keeps it affordable.
 *
 * THE FILTERS. Both exist because of one measured incident: on 2026-08-28 the
 * first full sweep wrote 92,113 `CERTIFIED -> CERTIFIED - EXPIRED` rows under
 * one timestamp, and 45,107 more the next day. None of those expiries happened
 * on the day they were written - they are 180-day I-140 windows that lapsed
 * across two years and were all noticed at once. Rendered unfiltered, that is a
 * fabricated surge on the busiest-looking day in the record.
 *
 * THE QUERY SHAPE. Turso bills rows READ. Every statement here used to match
 * the day with `DATE(changed_at / 1000, 'unixepoch') = ?`, an expression over
 * the indexed column, and carry an unbounded `NOT IN (SELECT ... GROUP BY ...)`
 * subquery. EXPLAIN QUERY PLAN reported `SCAN perm_case_events` for three of
 * the four statements a single request issued, over 147,328 rows. Reverting
 * either half of the fix would leave every number on the page correct and the
 * bill wrong, which is exactly the kind of regression a test has to catch.
 *
 * These tests read the SQL the module actually issues rather than mocking a
 * result set, because both defects live in the predicate: a feed that dropped
 * one of the filters, or one that went back to the unindexable date form, would
 * return perfectly well-formed rows. Asserting on shaped fixture output would
 * pass either way.
 */

vi.mock("server-only", () => ({}));

const rows = vi.fn<(sql: string, args?: unknown[]) => Promise<unknown[]>>();
vi.mock("../client", () => ({ rows, one: vi.fn() }));
vi.mock("../publicData", () => ({ doc: vi.fn() }));
// The page check for employer slugs has its own tests (entityLinks.test.ts); here it passes rows through.
const keepLinkableSlugs = vi.fn(async <T,>(items: T[]) => items);
vi.mock("../entityLinks", () => ({ keepLinkableSlugs }));

const { clearSettledDays, getChangeCalendar, getChangeDay, getChangeActivity, getPermMoveDays, DAY_ROW_CAP } =
  await import("../changes");

/** Every SQL string the module issued, whitespace collapsed for matching. */
function issued(): string[] {
  return rows.mock.calls.map((c) => String(c[0]).replace(/\s+/g, " "));
}

function argsFor(match: string): unknown[] {
  const call = rows.mock.calls.find((c) =>
    String(c[0]).replace(/\s+/g, " ").includes(match),
  );
  return (call?.[1] ?? []) as unknown[];
}

/** The first instant of a DOL day (7 AM Eastern); later instants that day are inside it. */
const ms = (iso: string) => dolDayBounds(iso)!.lo;

/**
 * The real per-timestamp roll-up of `perm_case_events`, read from production
 * on 2026-09-03 with
 *
 *   SELECT changed_at AS ts, COUNT(*) AS n,
 *          SUM(CASE WHEN from_status = 'CERTIFIED'
 *                    AND to_status = 'CERTIFIED - EXPIRED' THEN 1 ELSE 0 END)
 *     FROM perm_case_events GROUP BY changed_at
 *
 * Fifteen timestamps over 147,328 rows: the sweep writes one per run. Kept
 * verbatim so the day totals below are checked against measured reality rather
 * than against numbers invented to make the fold pass.
 */
const REAL_PERM_ROLLUP = [
  { ts: 1787858206944, n: 48, expiries: 0 },
  { ts: 1787880828754, n: 58, expiries: 0 },
  { ts: 1787947868892, n: 94523, expiries: 92113 },
  { ts: 1787970309306, n: 336, expiries: 0 },
  { ts: 1788011326075, n: 46076, expiries: 45107 },
  { ts: 1788040522512, n: 96, expiries: 0 },
  { ts: 1788097636876, n: 912, expiries: 725 },
  { ts: 1788127287746, n: 91, expiries: 0 },
  { ts: 1788192560064, n: 1090, expiries: 608 },
  { ts: 1788218367601, n: 410, expiries: 0 },
  { ts: 1788269350172, n: 938, expiries: 564 },
  { ts: 1788299865593, n: 665, expiries: 0 },
  { ts: 1788353098798, n: 773, expiries: 429 },
  { ts: 1788386222123, n: 746, expiries: 0 },
  { ts: 1788439693479, n: 566, expiries: 287 },
];

/**
 * Route a mocked read by what it asks for, and by which table it names.
 * `perm` gets the real roll-up; the other two programs are empty unless a test
 * says otherwise.
 */
function mockDb(opts: {
  perm?: typeof REAL_PERM_ROLLUP;
  pwd?: typeof REAL_PERM_ROLLUP;
  lca?: typeof REAL_PERM_ROLLUP;
  seasonal?: typeof REAL_PERM_ROLLUP;
  rows?: Record<string, unknown>[];
  transitions?: Record<string, unknown>[];
} = {}) {
  const rollups: Record<string, typeof REAL_PERM_ROLLUP> = {
    perm: opts.perm ?? REAL_PERM_ROLLUP,
    pwd: opts.pwd ?? [],
    lca: opts.lca ?? [],
    seasonal: opts.seasonal ?? [],
  };
  rows.mockImplementation(async (sql, args) => {
    const program = sql.includes("pwd_")
      ? "pwd"
      : sql.includes("lca_")
        ? "lca"
        : sql.includes("seasonal_")
          ? "seasonal"
          : "perm";
    if (sql.includes("MIN(changed_at)")) {
      const first = rollups[program]![0];
      return first ? [{ lo: first.ts }] : [{ lo: null }];
    }
    if (sql.includes("SUM(CASE WHEN (from_status")) {
      // The expiry pairs come first, then the bounds: read the numbers.
      const bound = ((args ?? []) as unknown[]).filter((a): a is number => typeof a === "number");
      const lo = Number(bound[0]);
      const hi = bound.length > 1 ? Number(bound[1]) : Number.POSITIVE_INFINITY;
      return rollups[program]!.filter((s) => s.ts >= lo && s.ts < hi);
    }
    if (sql.includes("LEFT JOIN")) return opts.rows ?? [];
    if (sql.includes("GROUP BY from_status, to_status")) return opts.transitions ?? [];
    return [];
  });
}

// The fixture is the production roll-up of 2026-09-03, and the calendar shows the last 90 days from now: on the real
// clock its oldest day (Aug 27) left the window on Nov 26 2026 and two tests failed on every run. So every test reads
// the calendar the day after the roll-up, unless it sets a moment of its own.
beforeEach(() => {
  rows.mockReset();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-04T16:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the change feed's two filters", () => {
  it("excludes mechanical expiry by the status PAIR, not by the destination", async () => {
    // 20 rows in the corpus reach CERTIFIED - EXPIRED from DENIED. Excluding on
    // the destination alone would drop those too and overstate the exclusion.
    mockDb();
    await getChangeDay("2026-09-02");

    const sql = issued().find((s) => s.includes("LEFT JOIN"))!;
    expect(sql).toContain("NOT ((e.from_status = ? AND e.to_status = ?) OR (e.from_status = ? AND e.to_status = ?)");
    const bound = argsFor("LEFT JOIN");
    expect(bound[2]).toBe("CERTIFIED");
    expect(bound[3]).toBe("CERTIFIED - EXPIRED");
    // H-2A, H-2B and CW-1 certifications lapse the same way (Oct 7 2026).
    expect(bound).toEqual(expect.arrayContaining(["FULL CERTIFICATION - EXPIRED", "PARTIAL CERTIFICATION - EXPIRED"]));
  });

  it("tests a timestamp for bulk on its RAW size, not on what survives the expiry filter", async () => {
    // The 2026-08-28 backfill holds 94,523 rows of which 92,113 are expiries.
    // Testing the 2,410 remainder would put that stamp UNDER the 5,000
    // threshold and quietly restore rows the page correctly excludes.
    mockDb();
    const day = await getChangeDay("2026-08-28");

    // DOL's day (7 AM to 7 AM Eastern): the 58-row stamp at 9:33 PM Aug 27 is
    // Aug 27's, the 336 at 10:25 PM Aug 28 is Aug 28's.
    expect(day?.total).toBe(336);
    expect(day?.bulkExcluded).toBe(2410);
    // The backfill stamp is named as a value to exclude, so the row query
    // cannot return it either.
    const bound = argsFor("LEFT JOIN");
    expect(bound).toContain(1787947868892);
  });

  it("counts every expiry that day, backfill timestamps included", async () => {
    // Silently dropping rows is indistinguishable from having no data. The
    // 92,113 the page discloses all sit under a bulk stamp, so counting them
    // only on surviving stamps would report zero and lose the disclosure.
    mockDb();
    const day = await getChangeDay("2026-08-28");
    expect(day?.expiriesExcluded).toBe(92_113);
  });

  it("reproduces every measured day total from the real roll-up", async () => {
    // The production roll-up of 2026-09-03, folded by DOL's day (7 AM to 7 AM
    // Eastern, src/lib/dolDay.ts) as scripts/ingest_case_status_direct.py's
    // `observed_day` folds it; on UTC days 08-27 to 08-29 read 48, 58 and 432.
    mockDb();
    const calendar = await getChangeCalendar();
    const totals = Object.fromEntries(calendar.days.map((d) => [d.date, d.total]));
    expect(totals).toEqual({
      "2026-09-03": 279,
      "2026-09-02": 1090,
      "2026-09-01": 1039,
      "2026-08-31": 892,
      "2026-08-30": 278,
      "2026-08-29": 96,
      "2026-08-28": 336,
      "2026-08-27": 106,
    });
  });

  it("opens the calendar at the start of a DOL day, so its oldest day matches that day's own total", async () => {
    // Nov 25 2026, 2:30 PM Eastern: 90 days back falls in the middle of DOL's Aug 27, inside the fixture. An edge in
    // the middle of a day counted only that day's later stamps (58 of 106).
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-11-25T19:30:00Z"));
      mockDb();
      const calendar = await getChangeCalendar();
      const oldest = calendar.days[calendar.days.length - 1]!;
      rows.mockClear();
      const day = await getChangeDay(oldest.date);
      expect([oldest.date, oldest.total]).toEqual([oldest.date, day?.total]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("applies the identical rule to the calendar and to the day it lists", async () => {
    // A calendar and a day computed under different rules disagree about which
    // days hold data, so a reader picks a day and is told it is empty.
    mockDb();
    const calendar = await getChangeCalendar();
    for (const d of calendar.days) {
      rows.mockClear();
      const day = await getChangeDay(d.date);
      expect([d.date, day?.total]).toEqual([d.date, d.total]);
    }
  });
});

describe("the days with a PERM move, for the daily page", () => {
  const stamp = (day: string) => ms(day) + 3_600_000;

  it("reads PERM alone, the settled days once in six hours and the newest three finished days each time", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    clearSettledDays();
    // An old day, and a finished one a late move reaches between the two renders.
    const held = new Map([[stamp("2026-11-10"), 5], [stamp("2026-11-23"), 7]]);
    rows.mockImplementation(async (sql: string, args: unknown[] = []) => {
      if (/MIN\(changed_at\)/.test(sql)) return [{ lo: stamp("2026-08-27") }];
      const [lo, hi = Infinity] = args.filter((a) => typeof a === "number") as number[];
      return [...held].filter(([t]) => t >= lo! && t < hi).map(([ts, n]) => ({ ts, n, expiries: 0 }));
    });
    try {
      vi.setSystemTime(new Date("2026-11-25T19:30:00Z"));
      expect(await getPermMoveDays()).toEqual({ days: ["2026-11-23", "2026-11-10"], since: "2026-08-27" });
      held.set(stamp("2026-11-22"), 1);
      vi.setSystemTime(new Date("2026-11-25T20:30:00Z"));
      expect((await getPermMoveDays()).days).toEqual(["2026-11-23", "2026-11-22", "2026-11-10"]);
      expect(issued().every((q) => q.includes("perm_case_events"))).toBe(true);
      const settled = rows.mock.calls.filter((c) => /changed_at < \?/.test(String(c[0])));
      expect(settled).toHaveLength(1);
      expect(settled[0]![1]!.slice(-2)).toEqual([ms("2026-08-27"), ms("2026-11-22")]);
      // Past six hours the settled days are read again.
      vi.setSystemTime(new Date("2026-11-26T01:31:00Z"));
      await getPermMoveDays();
      expect(rows.mock.calls.filter((c) => /changed_at < \?/.test(String(c[0])))).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves out the days the calendar leaves out", async () => {
    clearSettledDays();
    mockDb();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-09-03T20:00:00Z"));
      const calendar = await getChangeCalendar();
      expect((await getPermMoveDays()).days).toEqual(calendar.days.filter((d) => d.byProgram.perm > 0).map((d) => d.date));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the query shape that keeps the feed affordable", () => {
  it("matches the day with a RANGE on changed_at, never with DATE()", async () => {
    // `DATE(changed_at / 1000, 'unixepoch') = ?` is an expression over the
    // indexed column, so SQLite cannot use `case_events_recent` and the plan
    // was `SCAN perm_case_events` over 147,328 rows. Measured before and after:
    //   before  SCAN e
    //   after   SEARCH e USING INDEX case_events_recent (changed_at>? AND changed_at<?)
    mockDb();
    await getChangeDay("2026-09-02");

    for (const sql of issued()) {
      expect(sql).not.toContain("DATE(");
      expect(sql).not.toContain("unixepoch");
    }
    const bound = argsFor("LEFT JOIN");
    expect(bound[0]).toBe(dolDayBounds("2026-09-02")!.lo);
    expect(bound[1]).toBe(dolDayBounds("2026-09-02")!.hi);
  });

  it("issues no correlated subquery over the whole table", async () => {
    // The bulk timestamps come from the roll-up and are bound as values. The
    // old `changed_at NOT IN (SELECT ... GROUP BY changed_at HAVING COUNT(*) >
    // ?)` was a second unbounded pass on every statement that carried it.
    mockDb();
    await getChangeDay("2026-09-02");
    for (const sql of issued()) {
      expect(sql).not.toContain("HAVING COUNT(*)");
      expect(sql).not.toMatch(/NOT IN \(\s*SELECT/);
    }
  });

  it("never re-computes the picker's day list on a single-day read", async () => {
    // The client already holds it from the prerendered HTML. Building it cost
    // two unbounded passes per request.
    mockDb();
    await getChangeDay("2026-09-02");
    for (const sql of issued()) {
      // A day list groups by the derived date; a day read groups by timestamp.
      expect(sql).not.toContain("GROUP BY d");
    }
  });

  it("bounds the single-day roll-up at both ends", async () => {
    // Without a ceiling, asking about an old day reads every timestamp from
    // that day to the present - the unbounded read this rewrite removes.
    mockDb();
    await getChangeDay("2026-08-27");
    const roll = issued().find((s) => s.includes("SUM(CASE WHEN (from_status"))!;
    expect(roll).toContain("WHERE changed_at >= ? AND changed_at < ?");
    // After the expiry pairs, the two bounds.
    const bound = argsFor("SUM(CASE WHEN (from_status").filter((a) => typeof a === "number");
    expect(bound).toEqual([dolDayBounds("2026-08-27")!.lo, dolDayBounds("2026-08-27")!.hi]);
  });

  it("costs no query at all for a program with nothing that day", async () => {
    // Two of the three programs are usually empty. Their roll-up says so, and
    // the row and transition reads are skipped rather than issued and thrown
    // away.
    mockDb();
    await getChangeDay("2026-09-02");
    const sql = issued();
    expect(sql.some((s) => s.includes("pwd_case_events") && s.includes("LEFT JOIN"))).toBe(false);
    expect(sql.some((s) => s.includes("lca_case_events") && s.includes("LEFT JOIN"))).toBe(false);
    // The PERM half still runs.
    expect(sql.some((s) => s.includes("perm_case_events") && s.includes("LEFT JOIN"))).toBe(true);
  });
});

describe("the three programs", () => {
  it("reads all three, and splits the day's total between them", async () => {
    mockDb({
      perm: [{ ts: ms("2026-09-03") + 3_600_000, n: 10, expiries: 0 }],
      pwd: [{ ts: ms("2026-09-03") + 3_600_000, n: 4, expiries: 0 }],
      lca: [{ ts: ms("2026-09-03") + 3_600_000, n: 3, expiries: 0 }],
    });
    const day = await getChangeDay("2026-09-03");
    expect(day?.byProgram).toEqual({ perm: 10, pwd: 4, lca: 3, seasonal: 0 });
    expect(day?.total).toBe(17);
  });

  it("reports when each program's observations began, so an empty day is not read as an idle one", async () => {
    mockDb({
      perm: REAL_PERM_ROLLUP,
      pwd: [{ ts: 1788439693479, n: 200, expiries: 0 }],
    });
    const calendar = await getChangeCalendar();
    expect(calendar.programSince.perm).toBe("2026-08-27");
    expect(calendar.programSince.pwd).toBe("2026-09-03");
    expect(calendar.programSince.lca).toBeNull();
  });

  it("counts a status pair two programs share once, so it's one chip", async () => {
    mockDb({
      perm: [],
      pwd: [{ ts: ms("2026-10-07") + 3_600_000, n: 5, expiries: 0 }],
      seasonal: [{ ts: ms("2026-10-07") + 3_600_000, n: 5, expiries: 0 }],
      transitions: [{ from_status: "IN PROCESS", to_status: "DETERMINATION ISSUED", n: 5 }],
    });
    const day = await getChangeDay("2026-10-07");
    expect(day?.transitions).toEqual([{ fromStatus: "IN PROCESS", toStatus: "DETERMINATION ISSUED", n: 10 }]);
  });

  it("tags every row with the program it came from", async () => {
    mockDb({
      perm: [{ ts: ms("2026-09-03") + 60_000, n: 1, expiries: 0 }],
      rows: [
        {
          case_number: "G-100-25308-370619",
          from_status: "ANALYST REVIEW",
          to_status: "CERTIFIED",
          to_final: 1,
          employer_name: " Flextronics International USA, Inc.",
          job_title: "Automation Engineer",
          filing_date: "2025-11-04",
        },
      ],
    });
    const day = await getChangeDay("2026-09-03");
    expect(day?.changes[0]?.program).toBe("perm");
    // DOL returns some employer names with a leading space. Untrimmed, that
    // name sorts before every other employer and a search for "Flextronics"
    // still matches, but an exact one does not.
    expect(day?.changes[0]?.employerName).toBe("Flextronics International USA, Inc.");
  });
});

describe("what the feed refuses to do", () => {
  it("returns null rather than an empty shell when no day has events", async () => {
    mockDb({ perm: [] });
    expect(await getChangeActivity(null, 10)).toBeNull();
  });

  it("falls back to the newest day when asked for one that holds nothing", async () => {
    // An empty answer to "what happened on the 4th" reads as "DOL did nothing",
    // which is not what it means.
    mockDb();
    const activity = await getChangeActivity("1999-01-01", 10);
    expect(activity?.day.date).toBe("2026-09-03");
    expect(activity?.calendar.observedSince).toBe("2026-08-27");
  });

  it("opens on DOL's newest working day, never a weekend's or a holiday's handful", async () => {
    // Labor Day was Monday, Sep 7 2026.
    vi.setSystemTime(new Date("2026-09-08T08:00:00Z"));
    mockDb({
      perm: [
        { ts: ms("2026-09-04") + 3_600_000, n: 500, expiries: 0 },
        { ts: ms("2026-09-05") + 3_600_000, n: 4, expiries: 0 },
        { ts: ms("2026-09-07") + 3_600_000, n: 2, expiries: 0 },
      ],
    });
    const activity = await getChangeActivity(null, 10);
    expect(activity?.calendar.days[0]?.date).toBe("2026-09-07");
    expect(activity?.day.date).toBe("2026-09-04");
  });

  it("clamps the caller's row limit to the cap", async () => {
    mockDb();
    await getChangeDay("2026-09-02", 999_999);
    const bound = argsFor("LEFT JOIN");
    expect(bound[bound.length - 1]).toBe(DAY_ROW_CAP);
  });

  it("refuses a date that is not a date", async () => {
    mockDb();
    expect(await getChangeDay("not-a-day")).toBeNull();
    expect(rows).not.toHaveBeenCalled();
  });
});

describe("the employer's slug on each change", () => {
  it("reads PERM's from the live remainder or DOL's file, and the other programs' from their own table", async () => {
    mockDb({ rows: [{ case_number: "G-100-25308-370619", from_status: "ANALYST REVIEW", to_status: "CERTIFIED", to_final: 1, employer_name: "Acme Corp", employer_slug: "acme-corp" }] });
    const day = await getChangeDay("2026-08-28");
    const perm = issued().find((q) => q.includes("FROM perm_case_events e"))!;
    expect(perm).toContain("COALESCE(lr.employer_slug, pc.employer_slug) AS employer_slug");
    expect(perm).toContain("LEFT JOIN perm_live_recent lr ON lr.case_number = e.case_number");
    expect(perm).toContain("LEFT JOIN perm_cases pc ON pc.case_number = e.case_number");
    const pwd = issued().find((q) => q.includes("FROM pwd_case_events e"));
    if (pwd) expect(pwd).toContain("s.employer_slug AS employer_slug");
    expect(day?.changes.find((c) => c.caseNumber === "G-100-25308-370619")?.employerSlug).toBe("acme-corp");
    // Every change goes through the page check before it reaches a table.
    expect(keepLinkableSlugs).toHaveBeenCalled();
  });
});

describe("a day's moves to a time of day", () => {
  it("reads only what was seen before the time asked, inside the day, and the whole day without one", async () => {
    const { getPermDayMoves } = await import("../changes");
    rows.mockResolvedValue([]);
    const { lo, hi } = dolDayBounds("2026-12-01")!;
    const until = lo + 2 * 3_600_000 + 41 * 60_000;
    await getPermDayMoves("2026-12-01", until);
    const bounded = rows.mock.calls.filter((c) => String(c[0]).includes("e.changed_at >= ? AND e.changed_at < ?"));
    expect(bounded.at(-1)?.[1]?.slice(0, 2)).toEqual([lo, until]);
    // A time past the day's end reads the whole day, never into the next.
    await getPermDayMoves("2026-12-01", hi + 3_600_000);
    expect(rows.mock.calls.filter((c) => String(c[0]).includes("e.changed_at >= ?")).at(-1)?.[1]?.slice(0, 2)).toEqual([lo, hi]);
    await getPermDayMoves("2026-12-01");
    expect(rows.mock.calls.filter((c) => String(c[0]).includes("e.changed_at >= ?")).at(-1)?.[1]?.slice(0, 2)).toEqual([lo, hi]);
  });
});
