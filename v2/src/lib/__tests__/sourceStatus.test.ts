/**
 * The source status table's rule (src/lib/sourceStatus.ts): a source is called current only when its age and its
 * schedule are both known and it's within it, and one past its schedule that we read in the last day is the source's
 * pause, never ours. Calling an overdue source current would hide the one warning a reader needs.
 */
import { describe, expect, it } from "vitest";

import type { DatasetFreshness } from "@/lib/db/publicData";
import { sourceState, sourceStateCounts, sourceStatusRows } from "@/lib/sourceStatus";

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
    expect(sourceStateCounts(rows)).toEqual({ current: 1, quiet: 0, overdue: 1, undated: 0 });
  });

  it("makes sources sharing a name one row, at the worst state and the newest dates", () => {
    const rows = sourceStatusRows({
      "community-posts-whatsapp-sheet-aaa": row("community-posts-whatsapp-sheet-aaa", { asOf: "2026-12-01", fetchedAt: 5 }),
      "community-posts-whatsapp-sheet-bbb": row("community-posts-whatsapp-sheet-bbb", {
        asOf: "2026-12-09",
        fetchedAt: 9,
        stale: true,
        readRecently: false,
      }),
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ count: 2, asOf: "2026-12-09", checkedAt: 9, state: "overdue" });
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
