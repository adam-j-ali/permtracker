/**
 * How long one employer's, law firm's or job's cases take over the last 12 months: the PERM wait (filing to decision)
 * and the wage request's (filing to DOL's first determination), each beside every case's over the same window.
 *
 * Worked out each night by scripts/build_wait_trends.py (`entity_times`): the figures are columns on perm_entities and
 * the window and everyone's figures are perm_docs['entity_times']. This module only reads them: it picks the window and
 * the everyone figure that match a page's kind, and never recomputes a median. A plain module, so a test reads it.
 *
 * Under MIN_DECIDED_FOR_MEDIAN decisions the build stores the count alone, and a reader shows the count as small.
 */

import type { EntityKind } from "@/lib/entityPayload";
import { MIN_DECIDED_FOR_MEDIAN } from "@/lib/entityPayload";

/** A wait as the build stores it: the count, and from the floor on the median and middle half, in days. */
export interface WaitFigure {
  n: number;
  p25: number | null;
  p50: number | null;
  p75: number | null;
}

/** One page's stored figures; null where the build hasn't run or the page is withheld. */
export interface EntityTimes {
  perm: WaitFigure | null;
  pwd: WaitFigure | null;
}

/** A figure's window and everyone's figure over it (perm_docs['entity_times'], times_doc in the build). */
export interface TimesSpan {
  from: string | null;
  through: string | null;
  everyone: WaitFigure;
  /** An employer's PERM window only: the files' last day, and the sweep's last day counted after it. */
  filesThrough?: string | null;
  sweepThrough?: string | null;
  /** An employer's PERM window only: every employer's decided cases pooled by how many it had (build_wait_trends by_size). */
  bySize?: SizeWait[];
}

/** One pool of employers by how many PERM cases DOL decided for them in the window, and its wait. */
export interface SizeWait extends WaitFigure {
  label: string;
  min: number;
  max: number | null;
  employers: number;
}

/** The pool an employer with `n` decided cases falls in, or null. */
export function sizeOf(sizes: readonly SizeWait[] | undefined, n: number): SizeWait | null {
  return sizes?.find((s) => n >= s.min && (s.max === null || n <= s.max)) ?? null;
}

export interface TimesDoc {
  asOf: string;
  windowDays: number;
  floor: number;
  /** An employer page's PERM wait: DOL's files, then the decisions the sweep watched, to today. */
  employers: TimesSpan;
  /** A law firm's or a job's PERM wait: DOL's files alone (the live record names neither), to the files' last day. */
  files: TimesSpan;
  /** Every page's wage request wait: DOL's file, to its last day. */
  pwd: TimesSpan;
}

/** One wait as a page shows it: the page's own figure, its window, and everyone's over the same window. */
export interface WaitLine {
  own: WaitFigure;
  everyone: WaitFigure;
  from: string;
  through: string;
  /** Whether our own sweep's decisions are in it (an employer's PERM wait after the files end). */
  sweep: boolean;
}

/** The median a page may print: the stored one, never under MIN_DECIDED_FOR_MEDIAN decisions. */
export function shownWait(f: WaitFigure): number | null {
  return f.n >= MIN_DECIDED_FOR_MEDIAN ? f.p50 : null;
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** A stored figure from its four columns (libSQL hands integers back as strings); null when the count is empty. */
export function waitFigure(n: unknown, p25: unknown, p50: unknown, p75: unknown): WaitFigure | null {
  const count = num(n);
  return count === null ? null : { n: count, p25: num(p25), p50: num(p50), p75: num(p75) };
}

function span(v: unknown): TimesSpan | null {
  if (!v || typeof v !== "object") return null;
  const s = v as Record<string, unknown>;
  const e = (s.everyone ?? {}) as Record<string, unknown>;
  const everyone = waitFigure(e.n, e.p25, e.p50, e.p75);
  if (!everyone) return null;
  const day = (x: unknown) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null);
  const bySize = Array.isArray(s.bySize)
    ? s.bySize.flatMap((b: Record<string, unknown>) => {
        const f = waitFigure(b.n, b.p25, b.p50, b.p75);
        const min = num(b.min);
        return f && typeof b.label === "string" && min !== null
          ? [{ ...f, label: b.label, min, max: num(b.max), employers: num(b.employers) ?? 0 }]
          : [];
      })
    : undefined;
  return { from: day(s.from), through: day(s.through), everyone, filesThrough: day(s.filesThrough), sweepThrough: day(s.sweepThrough), ...(bySize ? { bySize } : {}) };
}

/** perm_docs['entity_times'] read whole, or null when any part is missing (a page then shows no 12-month figure). */
export function parseTimesDoc(json: string | null | undefined): TimesDoc | null {
  if (!json) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
  const employers = span(raw.employers);
  const files = span(raw.files);
  const pwd = span(raw.pwd);
  if (!employers || !files || !pwd || typeof raw.asOf !== "string") return null;
  return { asOf: raw.asOf, windowDays: Number(raw.windowDays) || 365, floor: Number(raw.floor) || MIN_DECIDED_FOR_MEDIAN, employers, files, pwd };
}

function line(own: WaitFigure | null, s: TimesSpan, sweep: boolean): WaitLine | null {
  if (!own || !s.from || !s.through) return null;
  return { own, everyone: s.everyone, from: s.from, through: s.through, sweep };
}

/**
 * A page's two waits, each with the window and everyone's figure its source calls for: an employer's PERM wait takes
 * the sweep's decisions after the files end, a firm's and a job's the files alone. Null for a wait the page has no
 * figure for (not built yet, or withheld).
 */
export function waitLines(kind: EntityKind, own: EntityTimes | null, doc: TimesDoc | null): { perm: WaitLine | null; pwd: WaitLine | null } {
  if (!own || !doc) return { perm: null, pwd: null };
  const employer = kind === "employer";
  return {
    perm: line(own.perm, employer ? doc.employers : doc.files, employer && !!doc.employers.sweepThrough),
    pwd: line(own.pwd, doc.pwd, false),
  };
}
