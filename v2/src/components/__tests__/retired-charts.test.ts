import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Charts a reader had to decode, retired for ones people already know (docs/DESIGN_SYSTEM.md, "Which chart"). Nothing
 * brings one back by name.
 */
const RETIRED = ["MiddleHalfBar", "SpreadBar", "StageLadder", "StageCohortsChart", "StateWageSpread", "WageLadderRow", "LadderComb", "LadderByYear", "QueueHistoryChart", "LayoffShareGrid", "WeekdayShape", "EnforcementTimeline", "BulletinCalendar"];
const NAMED = new RegExp(`\\b(${RETIRED.join("|")})\\b`);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sources(path);
    return /\.(tsx?|mdx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("retired charts", () => {
  it("are imported by no page or component", () => {
    const root = join(process.cwd(), "src");
    const found = sources(root).filter((p) => NAMED.test(readFileSync(p, "utf8"))).map((p) => relative(root, p));
    expect(found).toEqual([]);
  });

  it("would be caught by name in an import", () => {
    expect(NAMED.test('import { SpreadBar } from "@/components/data/FigureVisual";')).toBe(true);
    expect(NAMED.test('import { WaitBars } from "@/components/data/WaitBars";')).toBe(false);
  });
});
