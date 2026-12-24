import { easternDay } from "@/lib/time";

/** The two dates a DOL case-status row carries, as Eastern days. */
export interface StatusDates {
  /** DOL's own day for a decided status, else when our check saw it change: a row is rewritten only on a change. */
  since: string | null;
  /** The status hasn't changed since the case was first seen, so it held it on that day or earlier. */
  sinceOrEarlier: boolean;
  /** When DOL was last asked: the newest sweep for an open request; null for a decided one, which isn't asked again. */
  checked: string | null;
}

/** A stamp's Eastern day: check dates arrive as days, status stamps as instants. */
export function stampDay(v: string | null | undefined): string | null {
  if (!v) return null;
  return v.length > 10 ? easternDay(new Date(v)) : v;
}

/** The day one status carries: DOL's own where its file dates it, else the day our check first saw it (statusHistory.ts says why). */
export function statusDates(r: {
  isFinal: boolean;
  statusSince: string | null;
  sinceFirstSeen: boolean;
  lastCheckedAt: string | null;
  /** DOL's own day for the status shown (never for an earlier one: sameDecision). */
  decidedOn?: string | null;
}): StatusDates {
  const dayOf = stampDay;
  if (r.isFinal && r.decidedOn) return { since: r.decidedOn.slice(0, 10), sinceOrEarlier: false, checked: null };
  const since = dayOf(r.statusSince);
  return { since, sinceOrEarlier: since !== null && r.sinceFirstSeen, checked: r.isFinal ? null : dayOf(r.lastCheckedAt) };
}

/** "Nov 16, 2026", with " or earlier" when the status hasn't changed since the case was first seen. */
function sinceWords(d: StatusDates, fmt: (day: string) => string | null): string | null {
  return d.since ? `${fmt(d.since) ?? d.since}${d.sinceOrEarlier ? " or earlier" : ""}` : null;
}

/**
 * A list row's line, "In this status since Nov 16, 2026": the same words the case page uses. The day DOL was last asked
 * goes once over the whole list (checkedLine), since one sweep asked about every waiting case in it.
 */
export function sinceLine(
  row: { since?: string | null; sinceOrEarlier?: boolean },
  fmt: (day: string) => string | null,
): string | null {
  const words = sinceWords({ since: row.since ?? null, sinceOrEarlier: row.sinceOrEarlier === true, checked: null }, fmt);
  return words ? `In this status since ${words}` : null;
}

/** A list's one line for its waiting cases, or null when every case is decided or the sweep's day isn't known. */
export function checkedLine(
  cases: readonly { final: boolean }[],
  checked: string | null | undefined,
  fmt: (day: string) => string | null,
): string | null {
  if (!checked || cases.every((c) => c.final)) return null;
  return `Waiting cases checked with DOL ${fmt(checked) ?? checked}`;
}

/** A case page's source line: when the status last changed and, for an open case, when DOL was last asked. */
export function statusSourceLine(
  row: Parameters<typeof statusDates>[0],
  fmt: (day: string) => string | null,
): string | undefined {
  const d = statusDates(row);
  const since = sinceWords(d, fmt);
  if (d.checked) {
    const checked = fmt(d.checked) ?? d.checked;
    return since ? `In this status since ${since}, checked with DOL ${checked}` : `Checked with DOL ${checked}`;
  }
  if (!d.since) return undefined;
  const day = fmt(d.since) ?? d.since;
  return row.decidedOn ? `DOL's own date for this status is ${day}` : `Our check first saw this status on ${day}`;
}

/** A case page's record rows: its status's day, called ours when DOL hasn't dated a decision, and an open case's last check. */
export function statusRecordRows(
  row: Parameters<typeof statusDates>[0],
  fmt: (day: string) => string | null,
): { label: string; value: string }[] {
  const d = statusDates(row);
  if (row.isFinal && !row.decidedOn && d.since) return [{ label: "First seen in this status", value: fmt(d.since) ?? d.since }];
  return [
    { label: "In this status since", value: sinceWords(d, fmt) ?? "Unknown" },
    ...(d.checked ? [{ label: "Last checked with DOL", value: fmt(d.checked) ?? d.checked }] : []),
  ];
}
