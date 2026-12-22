import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * PERM decisions beside wage determinations, and the decisions chart by day, week, month or year against a year
 * earlier: the pages that carry them read the same records through the same rules (src/lib/dolDays.ts,
 * src/lib/decisionPeriods.ts), on DOL's day.
 */
const PUBLIC = join(__dirname, "..", "(site)", "(public)");
// The decisions record, once /perm-decision-activity, is the PERM board's decisions section.
const activity = readFileSync(join(__dirname, "..", "..", "components", "board", "perm", "DecisionsSection.tsx"), "utf8");
const home = readFileSync(join(PUBLIC, "page.tsx"), "utf8");

describe("the decisions page puts both counts side by side, and every period against a year earlier", () => {
  it("builds two weeks of complete days and the chart's views from DOL's day now", () => {
    expect(activity).toContain("const today = easternDay();");
    expect(activity).toContain('const sideBySide = dolDays(live?.days ?? [], wageDocs.queue?.days ?? [], today, 14);');
    expect(activity).toContain("const views = decisionViews(disclosure?.days ?? [], live?.days ?? [], today);");
  });

  it("draws the chart with its list of periods at the top, then the board, on the PERM board; the day picker on the record", () => {
    // The board part comes after the record part in the file (src/components/board/perm/DecisionsSection.tsx).
    const boardPart = activity.slice(activity.indexOf('<section id="decisions"'));
    const recordPart = activity.slice(0, activity.indexOf('<section id="decisions"'));
    const chart = boardPart.indexOf("views={views}\n            table");
    const board = boardPart.indexOf("<PickedDecisions");
    expect(boardPart).toContain("days={sideBySide}");
    expect(chart).toBeGreaterThan(-1);
    expect(board).toBeGreaterThan(chart);
    expect(recordPart).toContain('<section id="day"');
    expect(boardPart).toContain('href="/perm-decision-activity#day"');
  });
});

describe("the homepage leaves the days to the PERM board", () => {
  it("draws no day charts of its own: the road's PERM stop opens the board that holds them", () => {
    expect(home).not.toContain("<PermPulse");
    expect(home).not.toContain("<DolDaysBoard");
    expect(home).toContain("<EverythingBand />");
  });
});
