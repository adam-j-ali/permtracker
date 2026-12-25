/**
 * The source status table's rule (src/lib/sourceStatus.ts): a source is called current only when its age and its
 * schedule are both known and it's within it, and one past its schedule that we read in the last day is the source's
 * pause, never ours. Calling an overdue source current would hide the one warning a reader needs.
 */
import { describe, expect, it } from "vitest";

import type { DatasetFreshness } from "@/lib/db/publicData";
import { SOURCE_OFFLINE, SOURCE_STATE_LABEL, sourceState, sourceStateCounts, sourceStatusRows, statusVerdict } from "@/lib/sourceStatus";

const row = (dataset: string, over: Partial<DatasetFreshness> = {}): DatasetFreshness => ({
  dataset,
  asOf: "2026-12-10",
  fetchedAt: 1_700_000_000_000,
  source: "",
  cadence: "Daily",
  note: null,
  maxAgeDays: 3,
  ageDays: 1,
  stale: false,
  readRecently: true,
  ...over,
});

describe("sourceState", () => {
  it("is current only within a known schedule", () => {
    expect(sourceState(row("a"))).toBe("current");
    expect(sourceState(row("a", { ageDays: null }))).toBe("undated");
    expect(sourceState(row("a", { maxAgeDays: null }))).toBe("undated");
  });

  it("tells a quiet source from an overdue reading", () => {
    expect(sourceState(row("a", { stale: true, readRecently: true }))).toBe("quiet");
    expect(sourceState(row("a", { stale: true, readRecently: false }))).toBe("overdue");
    expect(sourceState({ ...row("a", { stale: true, readRecently: true }), note: "Source offline: its page shows an outage notice" })).toBe("down");
  });
});

describe("sourceStatusRows", () => {
  it("leaves out a dataset with no name, and lists the worst first", () => {
    const rows = sourceStatusRows({
      "visa-bulletin": row("visa-bulletin"),
      "processing-times": row("processing-times", { stale: true, readRecently: false }),
      "an-internal-key": row("an-internal-key"),
    });
    expect(rows.map((r) => [r.dataset, r.state])).toEqual([
      ["processing-times", "overdue"],
      ["visa-bulletin", "current"],
    ]);
    expect(sourceStateCounts(rows)).toEqual({ current: 1, quiet: 0, down: 0, overdue: 1, undated: 0, shared: 0 });
  });

  it("makes sources sharing a name one row, at the newest dates and the worst state", () => {
    const rows = sourceStatusRows({
      "perm-case-status": row("perm-case-status", { asOf: "2026-12-09", fetchedAt: 9 }),
      "perm-case-status-full": row("perm-case-status-full", { asOf: "2026-12-01", fetchedAt: 5, stale: true, readRecently: false }),
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ label: "PERM case statuses", count: 2, asOf: "2026-12-09", checkedAt: 9, state: "overdue" });
  });

  it("shows people's reports as one source, never the groups and sheets behind them", () => {
    const rows = sourceStatusRows({
      "reported-cases": row("reported-cases"),
      "community-posts-telegram": row("community-posts-telegram"),
      "community-sheet-seattle-fo": row("community-sheet-seattle-fo"),
      "community-visastats": row("community-visastats"),
    });
    expect(rows.map((r) => r.label)).toEqual(["Cases people reported"]);
  });
});

describe("a source that grows only when people share with us", () => {
  it("reads When shared, never overdue, whatever budget its row carries, while a read source past its budget is overdue", () => {
    const quietMonth = { asOf: "2026-11-21", ageDays: 30, maxAgeDays: 2, stale: true, readRecently: false };
    expect(sourceState(row("community-posts-facebook", quietMonth))).toBe("shared");
    expect(sourceState(row("community-posts-tampa-whatsapp-sheet", { ...quietMonth, maxAgeDays: null, stale: false }))).toBe("shared");
    expect(sourceState(row("community-posts-reddit", quietMonth))).toBe("overdue");
    expect(SOURCE_STATE_LABEL.shared).toBe("When shared");
  });
});

describe("figures read by hand into the code", () => {
  it("dates the I-140 times by their file, never the registry row nothing stamps", () => {
    const stale = row("uscis-i140-times", { asOf: "2026-08-17", stale: true, readRecently: false, ageDays: 126 });
    const [r] = sourceStatusRows({ "uscis-i140-times": stale }, "2026-12-21");
    expect(r!.asOf).not.toBe("2026-08-17");
    expect(r!.state).toBe("current");
  });

  it("calls them overdue once the file is older than the health check's warning age", () => {
    const [r] = sourceStatusRows({ "uscis-i140-times": row("uscis-i140-times") }, "2030-01-01");
    expect(r!.state).toBe("overdue");
  });
});

/**
 * The status page's verdict (/status), its first line. A late source called current, or a record that couldn't be read
 * called "no source is late", would tell a reader the data is fine when it isn't.
 */
describe("statusVerdict", () => {
  const overdue = { stale: true, readRecently: false };
  const quiet = { stale: true, readRecently: true };

  it("names every late source and never says none is late", () => {
    const v = statusVerdict(
      sourceStatusRows({
        "visa-bulletin": row("visa-bulletin"),
        "processing-times": row("processing-times", overdue),
        "pwd-status": row("pwd-status", quiet),
      }),
    );
    expect(v.tone).toBe("late");
    expect(v.headline).toBe("1 of 3 sources is late: Processing times.");
    expect(v.detail).toBe("Nothing newer at the source, though we've read it lately: Wage request statuses.");
  });

  it("calls a source past its schedule but read in the last day not late, under the good mark, and names it", () => {
    const v = statusVerdict(sourceStatusRows({ "visa-bulletin": row("visa-bulletin"), "pwd-status": row("pwd-status", quiet) }));
    expect(v.tone).toBe("good");
    expect(v.headline).toBe("No source is late.");
    expect(v.detail).toContain("Wage request statuses");
  });

  it("names a source whose own site is offline apart, never as late", () => {
    const offline = row("pwd-status", { stale: true, readRecently: false, note: `${SOURCE_OFFLINE} the agency's outage notice` });
    expect(sourceState(offline)).toBe("down");
    const v = statusVerdict(sourceStatusRows({ "visa-bulletin": row("visa-bulletin"), "pwd-status": offline }));
    expect(v).toEqual({
      tone: "wait",
      headline: "One source's own site is offline; none of ours is late.",
      detail: "The source's own site is offline, so there's nothing to read: Wage request statuses.",
    });
  });

  it("says all are current only when every one is", () => {
    expect(statusVerdict(sourceStatusRows({ "visa-bulletin": row("visa-bulletin"), "pwd-status": row("pwd-status") }))).toEqual({
      tone: "good",
      headline: "All 2 sources are current.",
      detail: null,
    });
    // A source with no schedule to check isn't current, and none is late.
    const undated = statusVerdict(
      sourceStatusRows({ "visa-bulletin": row("visa-bulletin"), "pwd-status": row("pwd-status", { maxAgeDays: null }) }),
    );
    expect(undated).toEqual({ tone: "good", headline: "No source is late.", detail: null });
  });

  it("names five and counts the rest", () => {
    const late = ["processing-times", "pwd-status", "lca-status", "visa-bulletin", "debarments", "whd-cases", "osha-inspections"];
    const v = statusVerdict(sourceStatusRows(Object.fromEntries(late.map((d) => [d, row(d, overdue)]))));
    expect(v.headline).toMatch(/^7 of 7 sources are late: [^,]+, [^,]+, [^,]+, [^,]+, [^,]+ and 2 more\.$/);
  });

  it("says the record couldn't be read when there are no rows, never that nothing is late", () => {
    const v = statusVerdict([]);
    expect(v.tone).toBe("unknown");
    expect(v.headline).not.toMatch(/late|current/);
  });
});
