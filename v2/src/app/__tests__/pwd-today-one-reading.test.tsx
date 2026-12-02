import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The wage request board says what DOL decided today once, from one reading (src/lib/db/pwdToday.ts): the strip's
 * figure and the today section print the same count, the same read time and the same last whole day, and the last
 * whole day is the day chart's own count of it, so the figure and the chart can't give a day two numbers.
 */

// 7:30 PM EST on Tue Dec 1 2026, and the pass that wrote the day chart at 7:11 PM.
const NOW = Date.UTC(2026, 11, 2, 0, 30);
const READ_AT = Date.UTC(2026, 11, 2, 0, 11);
const CHART = JSON.stringify({
  asOf: "2026-12-01",
  clock: "dol",
  byDay: [["2026-08-25", 600]],
  filedByDay: [["2026-11-30", 551]],
  days: [
    { date: "2026-11-27", n: 127, issued: 125, withdrawn: 2, other: 0, rfi: 3 },
    { date: "2026-11-30", n: 478, issued: 473, withdrawn: 5, other: 0, rfi: 113 },
  ],
});
const calls: { sql: string; args: unknown[] }[] = [];

vi.mock("@/lib/db/client", () => ({
  rows: vi.fn(async (sql: string, args: unknown[] = []) => {
    calls.push({ sql, args });
    if (sql.includes("FROM perm_docs WHERE key = 'pwd_day_queue'")) return [{ json: CHART, computed_at: READ_AT }];
    if (sql.includes("FROM pwd_case_events")) {
      return [
        { t: "DETERMINATION ISSUED", n: 696 },
        { t: "WITHDRAWN", n: 1 },
      ];
    }
    return [];
  }),
  exec: vi.fn(),
}));

const { getPwdTodaySoFar } = await import("@/lib/db/pwdToday");
const { PwdNowStrip } = await import("@/components/board/pwd/BoardParts");
const { PwdTodaySection } = await import("@/components/board/pwd/TodaySection");

const text = (html: string) => {
  const el = document.createElement("div");
  el.innerHTML = html;
  return (el.textContent ?? "").replace(/\s+/g, " ");
};

describe("the wage request board's today, one reading", () => {
  // Each test reads its own calls: the suite runs shuffled.
  beforeEach(() => {
    calls.length = 0;
  });

  it("prints the same count, read time and last whole day in the strip and the today section", async () => {
    // Arrange
    const reading = await getPwdTodaySoFar(NOW);
    expect(reading.today?.counts).toEqual({ issued: 696, withdrawn: 1, other: 0, decided: 697 });
    expect(reading.last).toEqual({ day: "2026-11-30", counts: { issued: 473, withdrawn: 5, other: 0, decided: 478 } });
    // The day's read is bounded to the DOL day: 7 AM Eastern Dec 1 to 7 AM Dec 2.
    const events = calls.find((c) => c.sql.includes("FROM pwd_case_events"))!;
    expect(events.args.slice(0, 2)).toEqual([Date.UTC(2026, 11, 1, 12), Date.UTC(2026, 11, 2, 12)]);

    // Act
    const strip = text(renderToStaticMarkup(<PwdNowStrip now={NOW} reading={reading} working={null} waiting={null} wait={null} file={null} />));
    const section = text(renderToStaticMarkup(<PwdTodaySection reading={reading} queue={null} />));

    // Assert: one number, one time, one last day.
    for (const surface of [strip, section]) {
      expect(surface).toContain("697");
      expect(surface).toContain("So far today, as of 7:11 PM ET");
      expect(surface).toContain("478");
    }
    expect(strip).toContain("Monday, Nov 30: 478");
    expect(section).toContain("Monday, Nov 30, the whole day");
  });

  it("says nothing for today before the day's first pass, rather than a zero", async () => {
    // 7:30 AM EST on Wed Dec 2: the newest pass (7:11 PM the day before) holds none of Dec 2.
    const morning = Date.UTC(2026, 11, 2, 12, 30);
    const reading = await getPwdTodaySoFar(morning);
    expect(reading.day).toBe("2026-12-02");
    expect(reading.today).toBeNull();
    const strip = text(renderToStaticMarkup(<PwdNowStrip now={morning} reading={reading} working={null} waiting={null} wait={null} file={null} />));
    expect(strip).toContain("Today's first read hasn't run yet.");
    expect(strip).not.toMatch(/Decided today\s*0/);
  });
});
