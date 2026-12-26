import { readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TodaySoFar } from "@/lib/todaySoFar";

/**
 * "What did DOL decide today" has one answer on every surface (U1 stage 4): the homepage's figure, the PERM board's
 * strip and its today section, a month page and the day's own page all print today's count from one reading
 * (src/lib/db/todaySoFar.ts), with the same "So far today, as of ..." words. Before, three pages gave three numbers
 * at 2:47 PM on Dec 1 2026.
 */

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (p: { src: string; alt: string }) => <img src={p.src} alt={p.alt} />,
}));

// One DOL day's moves and one read time: the only data every surface below is drawn from.
const TODAY_MOVES = [
  { from: "ANALYST REVIEW", to: "CERTIFIED", month: "2026-04", n: 45 },
  { from: "ANALYST REVIEW", to: "CERTIFIED", month: "2026-03", n: 436 },
  { from: "ANALYST REVIEW", to: "DENIED", month: "2026-03", n: 7 },
  { from: "ANALYST REVIEW", to: "WITHDRAWN", month: "2026-09", n: 15 },
];
const LAST_MOVES = [{ from: "ANALYST REVIEW", to: "CERTIFIED", month: "2026-03", n: 653 }];
// 2:47 PM EST, Tue Dec 1 2026, and the read that finished at 2:45 PM.
const NOW = Date.UTC(2026, 11, 1, 19, 47);
const READ_AT = Date.UTC(2026, 11, 1, 19, 45);

vi.mock("@/lib/db/changes", () => ({
  getPermDayMoves: vi.fn(async (day: string) => (day === "2026-12-01" ? TODAY_MOVES : day === "2026-11-30" ? LAST_MOVES : [])),
}));
vi.mock("@/lib/db/sweepCoverage", () => ({ getLatestCheck: vi.fn(async () => READ_AT) }));

const { getTodaySoFar } = await import("@/lib/db/todaySoFar");
const { soFarLabel } = await import("@/lib/todaySoFar");
const { heroFigures } = await import("@/components/home/HeroSection");
const { NowStrip } = await import("@/components/board/perm/BoardParts");
const { MonthToday } = await import("@/components/queue/MonthToday");
const { DailyUpdateView } = await import("@/components/updates/DailyUpdateView");

const text = (html: string) => {
  const el = document.createElement("div");
  el.innerHTML = html;
  return (el.textContent ?? "").replace(/\s+/g, " ");
};

const emptyDay = (date: string) => ({
  date,
  program: "perm" as const,
  certified: 1,
  denied: 0,
  withdrawn: 0,
  asked: 0,
  other: 0,
  total: 1,
  certifiedFiled: null,
  certifiedCore: null,
  busiestFilingDay: null,
  certifiedByMonth: [],
  certifiedMedian: null,
});

describe("today's decisions, one reading on every surface", () => {
  beforeEach(() => vi.useRealTimers());

  it("prints the same count and the same read time on the homepage, the board, a month page and the day's page", async () => {
    // Arrange
    const reading = await getTodaySoFar(NOW);
    const label = soFarLabel(reading, NOW);
    expect(label).toBe("So far today, as of 2:45 PM ET");
    expect(reading.today?.counts).toEqual({ certified: 481, denied: 7, withdrawn: 15, decided: 503 });

    // Act: each surface, drawn from the one reading.
    const hero = heroFigures({ frontierMonth: null, lastDay: { date: "2026-11-30", total: 653 }, pending: null, checks: null, today: { reading, now: NOW } }, null);
    const heroRow = hero.find((r) => r.label === "Decided today")!;
    const heroText = text(renderToStaticMarkup(<>{heroRow.value} {heroRow.note}</>));
    const board = text(renderToStaticMarkup(<NowStrip now={NOW} reading={reading} working={null} waiting={null} wait={null} />));
    const month = text(renderToStaticMarkup(<MonthToday reading={reading} month="2026-04" label="April 2026" now={NOW} />));
    const day = text(
      renderToStaticMarkup(
        <DailyUpdateView
          day="2026-12-01"
          perm={emptyDay("2026-12-01")}
          wage={{ ...emptyDay("2026-12-01"), program: "pwd", certified: 0, total: 0 }}
          cases={[]}
          final={false}
          checkedAt={READ_AT}
          now={NOW}
          usual={{ certified: null, denied: null, withdrawn: null, asked: null }}
          earlier={[]}
          nextDay={null}
          capped={false}
          soFar={reading}
          variant="section"
        />,
      ),
    );

    // Assert: one number, one time, everywhere.
    expect(heroText).toContain("503");
    expect(heroText).toContain(label);
    expect(board).toContain("503");
    expect(board).toContain(label);
    expect(month).toContain(label);
    expect(month).toContain("45 April 2026 cases decided");
    // The day's page prints the reading's certified count, never its own list's (which said 1 here).
    expect(day).toContain("481");
    expect(day).toContain(label);
    // The last whole day beside today, from the same reading.
    for (const surface of [heroText, board]) expect(surface).toContain("Monday, Nov 30: 653");
  });

  it("leads with DOL's last working day everywhere on a Saturday, and never counts a zero as today's news", () => {
    // Arrange: 8:03 AM Eastern on Saturday, Dec 26 2026; Dec 24 was closed by executive order and Dec 25 a holiday.
    const now = Date.UTC(2026, 11, 26, 13, 3);
    const april = { certified: 40, denied: 0, withdrawn: 0, decided: 40 };
    const reading: TodaySoFar = {
      now,
      day: "2026-12-26",
      asOf: now,
      today: { day: "2026-12-26", counts: { certified: 0, denied: 0, withdrawn: 0, decided: 0 }, byMonth: {} },
      last: { day: "2026-12-23", counts: { certified: 370, denied: 4, withdrawn: 7, decided: 381 }, byMonth: { "2026-04": april } },
    };

    // Act
    const rows = heroFigures({ frontierMonth: null, lastDay: { date: "2026-12-23", total: 381 }, pending: null, checkedAt: null, today: { reading, now } } as never, null);
    const hero = text(renderToStaticMarkup(<>{rows.map((r) => <p key={r.label}>{r.label} {r.value} {r.note}</p>)}</>));
    const strip = text(renderToStaticMarkup(<NowStrip now={now} reading={reading} working={null} waiting={null} wait={null} />));
    const step = text(renderToStaticMarkup(<NowStrip now={now} reading={reading} working={null} waiting={null} wait={null} weekBefore={null} />));
    const month = text(renderToStaticMarkup(<MonthToday reading={reading} month="2026-04" label="April 2026" now={now} />));

    // Assert
    for (const surface of [hero, strip, step]) {
      expect(surface).toContain("381");
      expect(surface).toContain("DOL is closed today, Saturday.");
      expect(surface).not.toMatch(/today so far|So far today/i);
    }
    expect(month).toContain("Wednesday, Dec 23, the whole day");
    expect(month).not.toContain("So far today");
  });

  it("is what the homepage, the board and the month pages read, and nothing else for today's count", () => {
    const root = process.cwd();
    for (const file of [
      "src/app/(site)/(public)/page.tsx",
      // The board page renders PermBoard, which reads it.
      "src/components/board/perm/PermBoard.tsx",
      "src/app/(site)/(public)/perm-queue/[month]/page.tsx",
    ]) {
      expect(readFileSync(join(root, file), "utf8"), file).toContain("getTodaySoFar(");
    }
  });
});
