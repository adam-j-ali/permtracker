import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { easternDaysBack } from "@/lib/time";

/**
 * The seasonal board says what DOL decided on its newest working day once, from one reading (src/lib/db/seasonalBoard.ts
 * and the rules in src/lib/seasonalBoard.ts): the strip's figure and the newest day's section print the same count, the
 * same read time and the same working day before it. Its reads stay index searches: the moves are read per status on
 * the status-and-time index over five weeks, the filing days from the fiscal year before last, and nothing reads DOL's
 * files row by row.
 */

/** An instant in Eastern Standard Time. */
const est = (day: string, hour: number, minute = 0) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!, hour + 5, minute);
};

// 9 AM EST on Tue Dec 1 2026, and the morning pass that read Monday's work at 5:50 AM.
const NOW = est("2026-12-01", 9);
const READ_AT = est("2026-12-01", 5, 50);
const calls: { sql: string; args: unknown[] }[] = [];

vi.mock("@/lib/db/client", () => ({
  rows: vi.fn(async (sql: string, args: unknown[] = []) => {
    calls.push({ sql, args });
    if (sql.includes("FROM seasonal_case_events")) {
      return [
        // Saturday's pass: Friday's work.
        { t: est("2026-11-28", 5, 48), p: "P-400", f: "IN PROCESS", s: "DETERMINATION ISSUED", d: "2026-10-27", n: 167 },
        { t: est("2026-11-28", 5, 48), p: "H-400", f: "IN PROCESS", s: "FULL CERTIFICATION", d: "2026-09-02", n: "38" },
        // Tuesday's pass: Monday's work, a job order's approval never counted.
        { t: est("2026-12-01", 5, 48), p: "P-400", f: "IN PROCESS", s: "DETERMINATION ISSUED", d: "2026-10-29", n: 255 },
        { t: est("2026-12-01", 5, 48), p: "H-400", f: "ACCEPTED - PENDING RECRUITMENT", s: "FULL CERTIFICATION", d: "2026-09-15", n: 15 },
        { t: est("2026-12-01", 5, 48), p: "JO-A-", f: "IN PROCESS", s: "APPROVED", d: "2026-11-20", n: 129 },
      ];
    }
    return [];
  }),
  one: vi.fn(),
  exec: vi.fn(),
}));

vi.mock("@/lib/db/publicData", () => ({
  // libSQL hands integers back as strings.
  getFreshness: vi.fn(async () => ({ "seasonal-status": { fetchedAt: String(READ_AT) } })),
}));

const { clearSettled } = await import("@/lib/db/heldRows");
const { getSeasonalBoardReads } = await import("@/lib/db/seasonalBoard");
const { seasonalDayOf, seasonalDays, seasonalReading } = await import("@/lib/seasonalBoard");
const { SeasonalNowStrip } = await import("@/components/board/seasonal/BoardParts");
const { SeasonalTodaySection } = await import("@/components/board/seasonal/TodaySection");

const text = (html: string) => {
  const el = document.createElement("div");
  el.innerHTML = html;
  return (el.textContent ?? "").replace(/\s+/g, " ");
};

describe("the seasonal board's newest day, one reading", () => {
  // Each test reads its own calls: the suite runs shuffled.
  beforeEach(() => {
    calls.length = 0;
  });

  it("prints the same count, read time and working day before in the strip and the newest day's section", async () => {
    // Arrange
    const reads = await getSeasonalBoardReads(NOW);
    expect(reads.asOf).toBe(READ_AT);
    const days = seasonalDays(reads.moves, "h-2b", seasonalDayOf(READ_AT));
    const reading = seasonalReading(days, reads.asOf, NOW);

    // Act
    const strip = text(
      renderToStaticMarkup(
        <SeasonalNowStrip reading={reading} working={null} waiting={null} decided={null} wait={null} filed={null} file={null} />,
      ),
    );
    const section = text(
      renderToStaticMarkup(<SeasonalTodaySection reading={reading} days={days} filedByDay={[]} flow={null} nouns="H-2B filings" />),
    );

    // Assert: one number, one time, one day before.
    for (const surface of [strip, section]) {
      expect(surface).toContain("270");
      expect(surface).toContain("5:50 AM ET");
      expect(surface).toContain("205");
    }
    expect(strip).toContain("Decided Nov 30");
    expect(strip).toContain("Friday, Nov 27: 205");
    expect(section).toContain("Monday, Nov 30, the whole day");
  });

  it("reads the moves per status on the status-and-time index over five weeks, and the filing days from October 2024", async () => {
    clearSettled();
    await getSeasonalBoardReads(NOW);
    const moves = calls.find((c) => c.sql.includes("FROM seasonal_case_events"))!;
    expect(moves.sql).toMatch(/e\.to_status IN \('FULL CERTIFICATION', [^)]*\) AND e\.changed_at >= \?/);
    expect(moves.sql).not.toContain("'APPROVED'");
    expect(moves.sql).not.toContain("INDEXED BY");
    expect(moves.args).toEqual([easternDaysBack(NOW, 36)]);
    // The fiscal year before last starts the filing days, so FY2026 can be set against FY2025.
    expect(calls.find((c) => c.sql.includes("filing_date < ?"))!.args).toEqual(["2024-10-01", "2026-10-01"]);
    // DOL's files are read by day from daily_decisions, never row by row here.
    expect(calls.some((c) => /\bseasonal_cases\b/.test(c.sql))).toBe(false);
  });
});
