/**
 * What the database readers' time goes to, by statement.
 *
 * A read that ends inside its deadline leaves no error however long it held a reader, and sqld's own statistics have
 * not seen the site's reads since they went straight to the files (Nov 8 2026). So each copy of the site adds its reads
 * up here and writes the costliest statements to its log once an hour, and `permtracker-perf` puts them in the hourly
 * speed record and the morning report. The log holds statements and times, never a value.
 */

/** Reads of one statement since the last line. */
interface Tally {
  n: number;
  /** The readers' own time on them. */
  heldMs: number;
  worstMs: number;
  /** The rest of the time from asking to having the answer: the queue, and this thread's turn to take it. */
  waitedMs: number;
}

/** One database file's reads as the log line gives them, seconds to two places. */
export interface ReadsLine {
  file: string;
  minutes: number;
  reads: number;
  heldS: number;
  waitedS: number;
  top: { sql: string; n: number; heldS: number; worstS: number; waitedS: number }[];
}

/** The words before each line, which permtracker-perf looks for (held to it by scripts/oracle/test_perf.py). */
export const READS_LINE = "[db] reads by statement ";
const LINE_EVERY_MS = 3_600_000;
/** Statements in one line: the few that hold the readers most, then a long tail of small ones. */
const TOP = 25;
/** Different statements kept between lines: past it, new ones are added up together. */
const SHAPES_MAX = 1000;
const OTHERS = "(other statements)";
/** A statement's length in the line: enough to tell two reads of one table apart. */
const SHAPE_CHARS = 220;

/**
 * A statement as the log names it: one line, a list of values as one, any quoted value blanked, so the same read of 3
 * and of 300 case numbers is one statement.
 */
export function shapeOf(sql: string): string {
  return sql
    .replace(/'[^']*'/g, "'…'")
    .replace(/\s+/g, " ")
    .replace(/ ?, ?/g, ", ")
    .replace(/\?(?:, \?)+/g, "?…")
    .replace(/\(\?…\)(?:, \(\?…\))+/g, "(?…)…")
    .trim()
    .slice(0, SHAPE_CHARS);
}

const seconds = (ms: number) => Math.round(ms / 10) / 100;

/** One file's running sums. */
export class ReadTally {
  private shapes = new Map<string, Tally>();
  private since: number;

  constructor(
    private readonly file: string,
    now: number,
  ) {
    this.since = now;
  }

  /** Adds one finished read of a statement (shapeOf), and returns the hour's line when one is due. */
  add(shape: string, heldMs: number, waitedMs: number, now: number): ReadsLine | null {
    const key = this.shapes.has(shape) || this.shapes.size < SHAPES_MAX ? shape : OTHERS;
    const t = this.shapes.get(key) ?? { n: 0, heldMs: 0, worstMs: 0, waitedMs: 0 };
    t.n += 1;
    t.heldMs += heldMs;
    t.worstMs = Math.max(t.worstMs, heldMs);
    t.waitedMs += waitedMs;
    this.shapes.set(key, t);
    if (now - this.since < LINE_EVERY_MS) return null;
    const line = this.line(now);
    this.shapes.clear();
    this.since = now;
    return line;
  }

  private line(now: number): ReadsLine {
    const all = [...this.shapes.entries()];
    const sum = (of: (t: Tally) => number) => all.reduce((s, [, t]) => s + of(t), 0);
    return {
      file: this.file,
      minutes: Math.round((now - this.since) / 60_000),
      reads: sum((t) => t.n),
      heldS: seconds(sum((t) => t.heldMs)),
      waitedS: seconds(sum((t) => t.waitedMs)),
      top: all
        .sort(([, a], [, b]) => b.heldMs - a.heldMs)
        .slice(0, TOP)
        .map(([sql, t]) => ({ sql, n: t.n, heldS: seconds(t.heldMs), worstS: seconds(t.worstMs), waitedS: seconds(t.waitedMs) })),
    };
  }
}
