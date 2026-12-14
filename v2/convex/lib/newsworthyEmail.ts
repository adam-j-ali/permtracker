/**
 * The evening email to the owner: what moved since the morning report.
 *
 * `scripts/newsworthy.py` decides what moved (lib_newsworthy.py, tested there)
 * and hands over one line per move, each saying what moved, when, and its
 * source. This reads that hand-over defensively, since it arrives as `v.any()`
 * from a GitHub step, and words the subject and body. An empty list is no
 * email: the check runs every evening and writes only when there's news.
 */
import { dayLabel } from "./dailyReportCompose";

export const NEWS_LINES_MAX = 30;
const LINE_MAX = 600;

export interface NewsHandOver {
  day: string;
  lines: string[];
}

export function readNews(raw: unknown): NewsHandOver | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.day)) return null;
  const items = Array.isArray(r.items) ? r.items : [];
  const lines = items
    .filter((l): l is string => typeof l === "string" && l.trim() !== "")
    .slice(0, NEWS_LINES_MAX)
    .map((l) => (l.length > LINE_MAX ? `${l.slice(0, LINE_MAX - 3).trimEnd()}...` : l));
  return { day: r.day, lines };
}

export function newsSubject(n: NewsHandOver): string {
  return `Newsworthy, ${dayLabel(n.day)}: ${n.lines.length} ${n.lines.length === 1 ? "thing moved" : "things moved"}`;
}

/** A line about a rule on its way: its source is OIRA's review lists or the Federal Register. */
const RULE_LINE = /\b(OIRA|reginfo\.gov|Federal Register)\b/;

export function newsBody(n: NewsHandOver): string {
  const lines = ["What moved since this morning's report, each from its own record:", ""];
  n.lines.forEach((l, i) => {
    if (i > 0) lines.push("");
    lines.push(`- ${l}`);
  });
  // The rules page is where a rule's next step shows. An evening with no rule in it gets no pointer there.
  if (n.lines.some((l) => RULE_LINE.test(l))) {
    lines.push("", "Every rule on its way, step by step: https://permtracker.app/policy-changes#pipeline");
  }
  return lines.join("\n");
}

/** The most lines a daytime push lists; the rest are counted and left to the evening email. */
export const PUSH_LINES_MAX = 4;

/**
 * One item's key for the day, from its words alone: case-folded, spaces squeezed, every number the same. A line
 * whose count grows during the day ("45 certified", then "120") is the same item, pushed once; a line with other
 * words is a new one.
 */
export function newsKey(line: string): string {
  return line.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
}

/** The daytime push for the lines not pushed yet today: how many, the first few, and where the rest are. */
export function newsPush(fresh: readonly string[]): { title: string; message: string } {
  const shown = fresh.slice(0, PUSH_LINES_MAX).map((l) => `- ${l}`);
  const more = fresh.length - shown.length;
  const tail = more > 0 ? `And ${more} more in tonight's 8:30 PM email.` : "It's in tonight's 8:30 PM email too.";
  return { title: `Newsworthy: ${fresh.length} new`, message: [...shown, "", tail].join("\n") };
}
