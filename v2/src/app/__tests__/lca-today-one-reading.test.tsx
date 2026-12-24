import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The H-1B LCA board says what DOL decided today once, from one reading (src/lib/db/lcaBoard.ts and the rules in
 * src/lib/lcaBoard.ts): the strip's figure and the today section print the same count, the same read time and the same
 * last whole day. Its reads stay index searches: the moves are read per status on the status-and-time index (on the
 * time index alone the planner scanned the status index whole, Dec 2 2026), and none touches DOL's files.
 */

/** An instant in Eastern Standard Time. */
const est = (day: string, hour: number, minute = 0) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!, hour + 5, minute);
};

// 9 AM EST on Tue Dec 1 2026, and the morning pass that read DOL's batch at 5:50 AM.
const NOW = est("2026-12-01", 9);
const READ_AT = est("2026-12-01", 5, 50);
const calls: { sql: string; args: unknown[] }[] = [];

vi.mock("@/lib/db/client", () => ({
  rows: vi.fn(async (sql: string, args: unknown[] = []) => {
    calls.push({ sql, args });
    if (sql.includes("FROM lca_case_events") && sql.includes("JOIN lca_case_status")) {
      return [
        { t: est("2026-12-01", 5, 47), f: "2026-11-23", n: 1212 },
        { t: est("2026-12-01", 5, 47), f: "2026-11-24", n: 131 },
      ];
    }
    if (sql.includes("FROM lca_case_events")) {
      return [
        { t: est("2026-11-30", 5, 47), s: "CERTIFIED", n: 1432 },
        { t: est("2026-12-01", 5, 47), s: "CERTIFIED", n: "1343" },
        { t: est("2026-12-01", 5, 47), s: "DENIED", n: 1 },
        { t: est("2026-12-01", 5, 47), s: "WITHDRAWN", n: 11 },
      ];
    }
    return [];
  }),
  one: vi.fn(),
  exec: vi.fn(),
}));

vi.mock("@/lib/db/publicData", () => ({
  // libSQL hands integers back as strings.
  getFreshness: vi.fn(async () => ({ "lca-status": { fetchedAt: String(READ_AT) } })),
}));

const { clearSettled } = await import("@/lib/db/heldRows");
const { getLcaBoardReads } = await import("@/lib/db/lcaBoard");
const { lcaDays, lcaToday } = await import("@/lib/lcaBoard");
const { LcaNowStrip } = await import("@/components/board/lca/BoardParts");
const { LcaTodaySection } = await import("@/components/board/lca/TodaySection");

const text = (html: string) => {
  const el = document.createElement("div");
  el.innerHTML = html;
  return (el.textContent ?? "").replace(/\s+/g, " ");
};

describe("the LCA board's today, one reading", () => {
  // Each test reads its own calls: the suite runs shuffled.
  beforeEach(() => {
    calls.length = 0;
  });

  it("prints the same count, read time and last whole day in the strip and the today section", async () => {
    // Arrange
    const reads = await getLcaBoardReads("2026-01-01", NOW);
    expect(reads.asOf).toBe(READ_AT);
    const days = lcaDays(reads.moves, "2026-12-01");
    const reading = lcaToday(days, reads.asOf, NOW);

    // Act
    const strip = text(
      renderToStaticMarkup(<LcaNowStrip reading={reading} working={null} waiting={null} wait={null} filed={null} file={null} />),
    );
    const section = text(renderToStaticMarkup(<LcaTodaySection reading={reading} days={days} filedByDay={[]} flow={null} />));

    // Assert: one number, one time, one last day.
    for (const surface of [strip, section]) {
      expect(surface).toContain("1,355");
      expect(surface).toContain("5:50 AM ET");
      expect(surface).toContain("1,432");
    }
    expect(strip).toContain("Decided today");
    expect(strip).toContain("Monday, Nov 30: 1,432");
    expect(section).toContain("Monday, Nov 30, the whole day");
  });

  it("on the step page, gives the last full day its own figure against the same weekday a week before", async () => {
    // Arrange: the Monday before Nov 30 certified 1,200.
    const reads = await getLcaBoardReads("2026-01-01", NOW);
    const days = lcaDays(reads.moves, "2026-12-01");
    const reading = lcaToday(days, reads.asOf, NOW);
    const weekBefore = { date: "2026-11-23", total: 1200, certified: 1200, denied: 0, withdrawn: 0 };

    // Act
    const strip = text(
      renderToStaticMarkup(
        <LcaNowStrip reading={reading} weekBefore={weekBefore} working={null} waiting={null} wait={null} filed={null} file={null} />,
      ),
    );
    const unread = text(
      renderToStaticMarkup(
        <LcaNowStrip
          reading={{ ...reading, today: null }}
          weekBefore={weekBefore}
          working={null}
          waiting={null}
          wait={null}
          filed={null}
          file={null}
        />,
      ),
    );

    // Assert: today's batch, then Monday on its own, set beside the Monday before.
    expect(strip).toContain("Decided today");
    expect(strip).toContain("Last full day, Mon Nov 30");
    expect(strip).toContain("1,432");
    expect(strip).toContain("on the Monday before");
    expect(strip).toContain("Monday, Nov 30: 1,432 certified");
    // Before today's batch is read, today's figure is the last full day: it isn't drawn twice.
    expect(unread).toContain("Decided Nov 30");
    expect(unread).not.toContain("Last full day");
  });

  it("reads the moves per status on the status-and-time index, and never DOL's files", async () => {
    clearSettled();
    await getLcaBoardReads("2026-01-01", NOW);
    const moves = calls.find((c) => c.sql.includes("FROM lca_case_events") && !c.sql.includes("JOIN"))!;
    expect(moves.sql).toMatch(/to_status IN \('CERTIFIED', 'DENIED', 'WITHDRAWN'\) AND e\.changed_at >= \?/);
    expect(moves.sql).not.toContain("INDEXED BY");
    // The window opens a day before the first of the month thirteen months back.
    expect(moves.args).toEqual([Date.UTC(2025, 10, 1) - 86_400_000]);
    expect(calls.some((c) => /\blca_cases\b/.test(c.sql))).toBe(false);
    // The filing days start at the first month the record holds whole.
    expect(calls.find((c) => c.sql.includes("filing_date < ?"))!.args).toEqual(["2026-01-01", "2026-10-01"]);
  });
});
