/**
 * Every source's status in one table (/methodology, "Is each source current?", and /status under its verdict), from the freshness registry the
 * ingests write (data_freshness, read by getFreshness in src/lib/db/publicData.ts): when we last read it, the newest
 * data it holds, and whether that's as new as its schedule says it should be. The same rule DataProvenance draws under
 * each page, so the table and a page's own warning never disagree:
 *
 *   - current: the data is within its schedule (`stale` false, both the age and the schedule known);
 *   - quiet: past its schedule, but we read the source lately (the last day; a yearly one, the last five weeks), so the
 *     source itself has posted nothing newer;
 *   - down: past its schedule because the source's own site is offline: our run asks it and says so in the row's note;
 *   - overdue: past its schedule and not read lately;
 *   - undated: no date or no schedule to hold it to. An unknown age isn't called current or overdue;
 *   - shared: a source that grows only when people share with us (fedWhenShared, a property of the source), whatever
 *     its row says: it has no schedule to fall behind.
 *
 * Pure: the page passes the registry's rows.
 */
import { datasetKind, datasetLabel, fedWhenShared } from "@/lib/datasetCoverage";
import type { DatasetFreshness } from "@/lib/db/publicData";
import { PROCESSING_TIMES_AS_OF } from "@/lib/processing-times/i140ProcessingTimes";
import type { SourceKind } from "@/lib/sourceKind";
import { daysBetween, easternDay } from "@convex/lib/time";

/**
 * Figures read by hand into the code, dated by the file (scripts/check_ingest_health.py, HAND_READ_DATASETS): nothing
 * stamps their registry row when they're read again, so the row read Aug 26 2026 and the table said "Overdue" over a
 * file read on Dec 20. Overdue past the health check's own warning age.
 */
const HAND_READ: Readonly<Record<string, string>> = { "uscis-i140-times": PROCESSING_TIMES_AS_OF };
const HAND_READ_WARN_DAYS = 120;

/** A hand-read dataset's row, dated by its file; any other row as the registry holds it. */
function withHandRead(r: DatasetFreshness, today: string): DatasetFreshness {
  const read = HAND_READ[r.dataset];
  if (!read) return r;
  const ageDays = daysBetween(read, today);
  return { ...r, asOf: read, fetchedAt: Date.parse(`${read}T12:00:00Z`), ageDays, maxAgeDays: HAND_READ_WARN_DAYS, stale: ageDays > HAND_READ_WARN_DAYS, readRecently: false };
}

export type SourceState = "current" | "quiet" | "down" | "overdue" | "undated" | "shared";

export const SOURCE_STATE_LABEL: Record<SourceState, string> = {
  current: "Current",
  quiet: "Nothing newer at the source",
  down: "The source's site is offline",
  overdue: "Overdue",
  undated: "No schedule to check",
  shared: "When shared",
};

/** Worst first, the order the table lists them in. */
const STATE_ORDER: readonly SourceState[] = ["overdue", "down", "quiet", "undated", "shared", "current"];

type Freshness = Pick<DatasetFreshness, "dataset" | "stale" | "readRecently" | "ageDays" | "maxAgeDays"> & { note?: string | null };

/** How a run's note begins when the source's own site is offline (SOURCE_OFFLINE in scripts/lib_db.py). */
export const SOURCE_OFFLINE = "Source offline:";

export function sourceState(r: Freshness): SourceState {
  if (fedWhenShared(r.dataset)) return "shared";
  // The offline note first: it's written over a row whose last good read can still be recent.
  if (r.stale) return r.note?.startsWith(SOURCE_OFFLINE) ? "down" : r.readRecently ? "quiet" : "overdue";
  if (r.ageDays === null || r.maxAgeDays === null) return "undated";
  return "current";
}

export interface SourceStatusRow {
  /** The registry's dataset id, or the first of several sharing one name. */
  dataset: string;
  label: string;
  kind: SourceKind | null;
  /** How many registry rows the row stands for: several WhatsApp groups' sheets share one name. */
  count: number;
  /** When we last read it, ms; 0 when never recorded. */
  checkedAt: number;
  /** The newest data it holds, as the registry writes it ("2026-11-30", "2026-11", "2026Q3"); null when undated. */
  asOf: string | null;
  cadence: string;
  state: SourceState;
}

/**
 * One row a named source, worst state first, then by name. A dataset with no name of its own is left out (its id is
 * an internal key, never a reader's word); rows that share a name are one row with the newest read, the newest data and
 * the worst state among them.
 */
export function sourceStatusRows(all: Readonly<Record<string, DatasetFreshness>>, today: string = easternDay()): SourceStatusRow[] {
  const byLabel = new Map<string, SourceStatusRow>();
  for (const raw of Object.values(all)) {
    const r = withHandRead(raw, today);
    const label = datasetLabel(r.dataset);
    if (label === r.dataset) continue;
    // People's reports are one source to a reader, held in the merged row.
    if (datasetKind(r.dataset) === "community" && r.dataset !== "reported-cases") continue;
    const state = sourceState(r);
    const held = byLabel.get(label);
    if (!held) {
      byLabel.set(label, {
        dataset: r.dataset,
        label,
        kind: datasetKind(r.dataset),
        count: 1,
        checkedAt: r.fetchedAt,
        asOf: r.asOf,
        cadence: r.cadence,
        state,
      });
      continue;
    }
    held.count += 1;
    held.checkedAt = Math.max(held.checkedAt, r.fetchedAt);
    if (r.asOf && (!held.asOf || r.asOf > held.asOf)) held.asOf = r.asOf;
    if (STATE_ORDER.indexOf(state) < STATE_ORDER.indexOf(held.state)) held.state = state;
  }
  return [...byLabel.values()].sort(
    (a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) || a.label.localeCompare(b.label),
  );
}

/** How many rows are in each state. */
export function sourceStateCounts(rows: readonly SourceStatusRow[]): Record<SourceState, number> {
  const out: Record<SourceState, number> = { current: 0, quiet: 0, down: 0, overdue: 0, undated: 0, shared: 0 };
  for (const r of rows) out[r.state] += 1;
  return out;
}

/** How many sources a verdict names before "and N more": the table under it lists every one. */
const NAMED = 5;

/** "A", "A and B", "A, B and C", "A, B, C, D, E and 2 more". */
function nameList(names: readonly string[]): string {
  const shown = names.slice(0, NAMED);
  const rest = names.length - shown.length;
  const tail = rest > 0 ? [...shown, `${rest} more`] : shown;
  return tail.length === 1 ? tail[0]! : `${tail.slice(0, -1).join(", ")} and ${tail.at(-1)}`;
}

/** good: none late; wait: none late, a source's own site offline; late: one or more overdue; unknown: no rows read. */
export type VerdictTone = "good" | "wait" | "late" | "unknown";

export interface StatusVerdict {
  tone: VerdictTone;
  /** The answer in one sentence: how many sources are late, each by name. */
  headline: string;
  /** The sources past their schedule whose source is offline or has posted nothing newer, by name; null when none. */
  detail: string | null;
}

/**
 * The status page's first line (/status): whether any source is late, by the same states as the table under it.
 * Late is overdue only: a quiet or offline source is the agency's pause, named apart, never called late or current. An
 * offline source takes the warning mark and the headline says so, so the mark and the words agree; a source that has
 * only posted nothing newer doesn't. "All current" only when every row is; otherwise "no source is late". No rows means the registry
 * couldn't be read, which is said, never read as nothing late.
 */
export function statusVerdict(rows: readonly SourceStatusRow[]): StatusVerdict {
  if (rows.length === 0) {
    return { tone: "unknown", headline: "We couldn't load the record of each source just now.", detail: null };
  }
  const late = rows.filter((r) => r.state === "overdue").map((r) => r.label);
  const quiet = rows.filter((r) => r.state === "quiet").map((r) => r.label);
  const down = rows.filter((r) => r.state === "down").map((r) => r.label);
  const detail =
    [
      down.length > 0 ? `The source's own site is offline, so there's nothing to read: ${nameList(down)}.` : null,
      quiet.length > 0
        ? `Nothing newer at the source, though we've read ${quiet.length === 1 ? "it" : "each"} lately: ${nameList(quiet)}.`
        : null,
    ]
      .filter(Boolean)
      .join(" ") || null;
  if (late.length > 0) {
    return { tone: "late", headline: `${late.length} of ${rows.length} sources ${late.length === 1 ? "is" : "are"} late: ${nameList(late)}.`, detail };
  }
  if (down.length > 0) {
    const sites = down.length === 1 ? "One source's own site is offline" : `${down.length} sources' own sites are offline`;
    return { tone: "wait", headline: `${sites}; none of ours is late.`, detail };
  }
  const allCurrent = rows.every((r) => r.state === "current");
  return { tone: "good", headline: allCurrent ? `All ${rows.length} sources are current.` : "No source is late.", detail };
}
