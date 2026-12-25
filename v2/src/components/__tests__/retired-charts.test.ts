import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Charts a reader had to decode, retired for ones people already know (docs/DESIGN_SYSTEM.md, "Which chart"). Nothing
 * brings one back by name.
 */
const RETIRED = [
  // Box plots under other names: a middle half, a tick, whiskers.
  "MiddleHalfBar", "SpreadBar", "StageLadder", "StageLadderView", "StateWageSpread", "WageLadderRow", "LadderViews", "LadderComb", "LadderCombViews", "LadderByYear", "LadderYearViews",
  // Strips of tiny columns, one a review stage.
  "StageCohorts", "StageCohortsChart", "StageCohortsView",
  // The queue as a staircase, months on both axes.
  "QueueHistoryChart", "QueueHistorySvg",
  // A hundred squares, and a square for each month a file holds.
  "LayoffShareGrid", "BulletinCalendar",
  // Seven bars, one a weekday.
  "WeekdayShape",
  // The settlement timeline: squares scattered by day and sized by money.
  "EnforcementTimeline",
  // Six dashed lines of medians on one chart.
  "MedianHistoryChart",
  // The receipt dot chart, dots with margin lines: BlockApprovalChart draws columns now, so its old mark is what's named.
  "blk-dots",
];
const NAMED = new RegExp(`\\b(${RETIRED.join("|")})\\b`);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sources(path);
    return /\.(tsx?|mdx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("retired charts", () => {
  it("are named by no page, component or stylesheet", () => {
    const root = join(process.cwd(), "src");
    const found = [...sources(root), join(root, "app/globals.css")].filter((p) => NAMED.test(readFileSync(p, "utf8"))).map((p) => relative(root, p));
    expect(found).toEqual([]);
  });

  it("would be caught by name in an import", () => {
    expect(NAMED.test('import { SpreadBar } from "@/components/data/FigureVisual";')).toBe(true);
    expect(NAMED.test('<svg className="blk-dots w-full">')).toBe(true);
    expect(NAMED.test('import { WaitBars } from "@/components/data/WaitBars";')).toBe(false);
  });
});
