/**
 * What usually comes next after a USCIS status, and how long, from the receipts our sample watched move. Worked out
 * once a night by scripts/lib_next_statuses.py into perm_docs 'uscis_sample_next' (src/lib/db/uscisSample.ts reads
 * it). The document holds counts and medians only: each share and its 95% margin is worked out here by the site's one
 * rule (formatShareOf, convex/lib/wilson.ts), and each status is a title from the site's one list of USCIS's wordings
 * (src/lib/uscis/statusGroups.ts).
 */
import { formatShareOf } from "@/lib/format";
import { USCIS_STATUS_GROUPS, uscisStatusTitle } from "@/lib/uscis/statusGroups";
import { wilsonInterval } from "@convex/lib/wilson";
import { decidedOn } from "@/lib/uscisSample";

export interface NextStatus {
  /** USCIS's title, or "" for every other status counted together. */
  status: string;
  /** The cases that went to it, and how many of those moves are timed. */
  n: number;
  timed: number;
  /** The first day by which half of the timed moves had come; null under the floor. */
  median: number | null;
}

export interface NextEntry {
  /** The form, or null for every form together. */
  form: string | null;
  status: string;
  /** The cases we saw leave the status in the window, and how many of those moves are timed. */
  moves: number;
  timed: number;
  /** The commonest next statuses first; "" (every other status) last when there is one. */
  next: NextStatus[];
}

export interface NextStatusesDoc {
  as_of: string;
  /** The first day a counted move was made, and the days from it to as_of. */
  from: string | null;
  days: number;
  /** Only moves in this many days up to as_of count. */
  window: number;
  /** The fewest moves a status shows from. */
  floor: number;
  entries: NextEntry[];
}

/** What comes next after `status` for `form`: the form's own figures, else every form's together (`pooled`). */
export function nextAfter(
  doc: NextStatusesDoc | null,
  form: string | null,
  status: string,
): { entry: NextEntry; pooled: boolean } | null {
  const title = uscisStatusTitle(status);
  // A receipt USCIS's page never moves (the I-485J) has no next status of its own, and every form's pooled moves
  // would read as its decision coming.
  if (!doc || !title || decidedOn(form ?? undefined)) return null;
  const own = form ? doc.entries.find((e) => e.form === form && e.status === title) : undefined;
  if (own) return { entry: own, pooled: false };
  const all = doc.entries.find((e) => e.form === null && e.status === title);
  return all ? { entry: all, pooled: true } : null;
}

/** Each form's figures for these titles (a kind of status on /uscis-case-statuses), most moves first. */
export function entriesFor(doc: NextStatusesDoc | null, titles: readonly string[]): NextEntry[] {
  if (!doc) return [];
  const wanted = new Set(titles);
  return doc.entries
    .filter((e) => e.form !== null && wanted.has(e.status))
    .sort((a, b) => b.moves - a.moves || (a.form ?? "").localeCompare(b.form ?? "") || a.status.localeCompare(b.status));
}

/** A next status's share of the moves, in words, with its 95% margin ("61%", "58%", "64%"). */
export function nextShare(n: number, of: number): { share: string; low: string | null; high: string | null } {
  const band = wilsonInterval(n, of);
  const pct = (v: number) => `${Math.round(v)}%`;
  return {
    share: formatShareOf(n, of),
    low: band ? pct(band.lo) : null,
    high: band ? pct(band.hi) : null,
  };
}

const GROUP_OF = new Map(USCIS_STATUS_GROUPS.flatMap((g) => g.titles.map((t) => [t, g.key] as const)));

/** The kind a title is on /uscis-case-statuses (its section's id), for its colour and its link. */
export function groupOf(title: string): string | null {
  return GROUP_OF.get(title) ?? null;
}

/**
 * The answer in one sentence: after this status, the next one most cases showed, its share and its median ("After
 * “Case Was Received”, most I-485s next show “Fingerprint Fee Was Received” (61%), a median of 9 days later."). Null
 * when no single next status stands out (every move went to statuses too rare to name).
 */
export function nextSentence(entry: NextEntry, pooled: boolean): string | null {
  const top = entry.next[0];
  if (!top || !top.status) return null;
  const who = pooled || !entry.form ? "cases" : `${entry.form}s`;
  const share = formatShareOf(top.n, entry.moves);
  const verb = top.n * 2 > entry.moves ? `most ${who} next show` : `${who} most often next show`;
  const when =
    top.median === null ? "" : top.median === 0 ? ", the same day" : `, a median of ${top.median} ${top.median === 1 ? "day" : "days"} later`;
  return `After “${entry.status}”, ${verb} “${top.status}” (${share})${when}.`;
}
