/**
 * Every source's status in one table (/methodology, "Is each source current?"), from the freshness registry the
 * ingests write (data_freshness, read by getFreshness in src/lib/db/publicData.ts): when we last read it, the newest
 * data it holds, and whether that's as new as its schedule says it should be. The same rule DataProvenance draws under
 * each page, so the table and a page's own warning never disagree:
 *
 *   - current: the data is within its schedule (`stale` false, both the age and the schedule known);
 *   - quiet: past its schedule, but we read the source in the last day, so the source itself has posted nothing newer;
 *   - overdue: past its schedule and not read in the last day;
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

export type SourceState = "current" | "quiet" | "overdue" | "undated" | "shared";

export const SOURCE_STATE_LABEL: Record<SourceState, string> = {
  current: "Current",
  quiet: "Nothing newer at the source",
  overdue: "Overdue",
  undated: "No schedule to check",
  shared: "When shared",
};

/** Worst first, the order the table lists them in. */
const STATE_ORDER: readonly SourceState[] = ["overdue", "quiet", "undated", "shared", "current"];

type Freshness = Pick<DatasetFreshness, "dataset" | "stale" | "readRecently" | "ageDays" | "maxAgeDays">;

export function sourceState(r: Freshness): SourceState {
  if (fedWhenShared(r.dataset)) return "shared";
  if (r.stale) return r.readRecently ? "quiet" : "overdue";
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
  const out: Record<SourceState, number> = { current: 0, quiet: 0, overdue: 0, undated: 0, shared: 0 };
  for (const r of rows) out[r.state] += 1;
  return out;
}
