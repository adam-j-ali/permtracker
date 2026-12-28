import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The corrections page is one changelog entry (`content/changelog/corrections.mdx`): the rules, dates and figures a
 * reader may have relied on, one dated line each, grouped by subject. It says what's right and what the page said
 * before. A fix to how a page works isn't listed.
 */
const src = readFileSync(join(__dirname, "..", "..", "..", "content", "changelog", "corrections.mdx"), "utf8");
const [, frontmatter = "", ...rest] = src.split("---");
const lines = rest.join("---").split("\n").filter((l) => l.startsWith("- "));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

describe("the corrections page", () => {
  it("dates every line, and the page to its newest one", () => {
    expect(lines.length).toBeGreaterThan(0);
    const days = lines.map((line) => {
      const [, month = "", day = ""] = /^- \*\*([A-Z][a-z]{2}) (\d{1,2})\b[^*]*:\*\* /.exec(line) ?? [];
      expect(MONTHS, line).toContain(month);
      return `2026-${String(MONTHS.indexOf(month) + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
    });
    expect(/^date: "(.*?)"/m.exec(frontmatter)?.[1]).toBe(days.sort().at(-1));
  });
});
