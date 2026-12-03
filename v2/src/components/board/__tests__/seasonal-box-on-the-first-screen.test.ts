/**
 * The seasonal board's search box sits on a phone's first screen (first things first: the box, then the overview, the
 * site's order since Nov 11 2026). On Dec 2 2026 its field started at 886 px of an 844 px screen, under the heading's
 * three lines and two paragraphs: the header now holds the answer alone, and the wait and what the page covers open the
 * board under the box (measured live by moving that paragraph: 748 px). scripts/audit_first_screen.mjs measures the
 * rendered page. On the step layout (Dec 2 2026) the header is the layout's own, and the paragraph opens "Right now".
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const board = read("src/components/board/seasonal/SeasonalBoard.tsx");
const layout = read("src/components/board/step/StepPage.tsx");

describe("the seasonal board's first screen", () => {
  it("is on the step layout, whose header holds the heading and one answer paragraph before the search box", () => {
    expect(board).toContain("<StepPage");
    const header = /<header>([\s\S]*?)<\/header>/.exec(layout)?.[1] ?? "";
    expect(header).toContain("<h1");
    expect(header.match(/<p\b/g)?.length).toBe(1);
  });

  it("puts the wait and what the page covers under the box, at the top of right now", () => {
    expect(board).toMatch(/now=\{[\s\S]*?<>\s*\{intro\}/);
    expect(board).toContain("waitLine");
  });
});
