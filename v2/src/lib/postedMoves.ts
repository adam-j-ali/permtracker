/**
 * "Did the processing time just go up?": a form's posted times in USCIS's newest posting against the posting before it,
 * category by category. Pure: the readings come from `getPostedPair` (src/lib/db/uscisPosted.ts).
 */

import { plainCountWords } from "@convex/lib/format";

export interface PostedPairRow {
  subtype: string;
  office: string;
  label: string | null;
  officeLabel?: string | null;
  now: number;
  before: number;
}

export interface PostedPair {
  /** USCIS's newest posting date, and the one before it (ISO). */
  on: string;
  was: string;
  rows: PostedPairRow[];
}

/** One category's move: its own figures where one office posts it, how many offices moved where several do. */
export interface PostedMove {
  subtype: string;
  label: string;
  offices: number;
  up: number;
  down: number;
  /** The figures, when every office posting the category moved from one same figure to one same figure. */
  one: { before: number; now: number } | null;
  /** Each office's own figures, where few enough post the category to read them all. */
  each: { office: string; before: number; now: number }[];
}

export interface PostedMoves {
  on: string;
  was: string;
  /** The categories that moved: employment-based and family-based first, then the biggest. */
  moved: PostedMove[];
  /** How many categories were posted both times. */
  total: number;
  /** Categories longer, shorter, and with offices going both ways. */
  longer: number;
  shorter: number;
  mixed: number;
}

/** Past this many offices a category says how many moved, not each one's figures. */
const NAMED = 3;

export function postedMoves(pair: PostedPair | null): PostedMoves | null {
  if (!pair || pair.rows.length === 0) return null;
  const by = new Map<string, PostedPairRow[]>();
  for (const r of pair.rows) by.set(r.subtype, [...(by.get(r.subtype) ?? []), r]);
  const all: PostedMove[] = [...by].map(([subtype, rows]) => {
    const first = rows[0]!;
    const same = rows.every((r) => r.now === first.now && r.before === first.before);
    return {
      subtype,
      label: rows.find((r) => r.label)?.label ?? subtype,
      offices: rows.length,
      up: rows.filter((r) => r.now > r.before).length,
      down: rows.filter((r) => r.now < r.before).length,
      one: same ? { before: first.before, now: first.now } : null,
      each: same || rows.length > NAMED ? [] : rows.map((r) => ({ office: r.officeLabel ?? r.office, before: r.before, now: r.now })),
    };
  });
  const size = (m: PostedMove) => (m.one ? Math.abs(m.one.now - m.one.before) : 0);
  // The employment and family rows are most readers' own, so they come before a form's rarer grounds.
  const usual = (m: PostedMove) => Number(/^(employment|family)-based/i.test(m.label));
  const moved = all.filter((m) => m.up + m.down > 0).sort((a, b) => usual(b) - usual(a) || size(b) - size(a) || b.up + b.down - (a.up + a.down));
  return {
    on: pair.on,
    was: pair.was,
    moved,
    total: all.length,
    longer: moved.filter((m) => m.down === 0).length,
    shorter: moved.filter((m) => m.up === 0).length,
    mixed: moved.filter((m) => m.up > 0 && m.down > 0).length,
  };
}

/** "4 months, up from 3.5", or "unchanged", for one pair of figures. */
const pairWords = (before: number, now: number) =>
  now === before ? `${plainCountWords(now, "month")}, unchanged` : `${plainCountWords(now, "month")}, ${now > before ? "up" : "down"} from ${before}`;

/** "4 months, up from 3.5", or how many of the category's offices went each way. */
export function moveWords(m: PostedMove): string {
  if (m.one) return pairWords(m.one.before, m.one.now);
  if (m.each.length > 0) return m.each.map((o) => `${o.office}: ${pairWords(o.before, o.now)}`).join("; ");
  const parts = [m.up > 0 ? `up at ${m.up}` : null, m.down > 0 ? `down at ${m.down}` : null].filter(Boolean);
  return `${parts.join(", ")} of ${m.offices} offices`;
}

/** The change itself in one short line, for the closed heading over it. */
export function movesLine(m: PostedMoves, day: (iso: string) => string): string {
  const since = `since ${day(m.was)}`;
  if (m.moved.length === 0) return `No time changed ${since}.`;
  const only = m.total === 1 ? m.moved[0]! : null;
  if (only?.one) {
    const by = Math.round(Math.abs(only.one.now - only.one.before) * 10) / 10;
    return `${only.one.now > only.one.before ? "Up" : "Down"} ${plainCountWords(by, "month")} ${since}, to ${plainCountWords(only.one.now, "month")}.`;
  }
  const parts = only
    ? [only.up > 0 ? `up at ${only.up}` : null, only.down > 0 ? `down at ${only.down}` : null]
    : [m.longer > 0 ? `${m.longer} up` : null, m.shorter > 0 ? `${m.shorter} down` : null, m.mixed > 0 ? `${m.mixed} both ways` : null];
  const said = parts.filter(Boolean).join(", ");
  return `${said.charAt(0).toUpperCase()}${said.slice(1)} of ${only ? `${only.offices} offices` : `${m.total} categories`} ${since}.`;
}

/** The answer in one sentence, for the page's text, its FAQ data and anyone quoting it. */
export function movesSentence(form: string, m: PostedMoves, day: (iso: string) => string): string {
  const head = `In its ${day(m.on)} posting, USCIS `;
  if (m.moved.length === 0) return `${head}changed none of its ${form} times from the ${day(m.was)} posting.`;
  const only = m.total === 1 ? m.moved[0]! : null;
  if (only?.one) {
    return `${head}${only.one.now > only.one.before ? "raised" : "lowered"} its ${form} time from ${only.one.before} to ${plainCountWords(only.one.now, "month")}, against the ${day(m.was)} posting.`;
  }
  // One category posted office by office: how many offices went each way.
  if (only) {
    const ways = [only.up > 0 ? `raised its ${form} time at ${only.up}` : null, only.down > 0 ? `lowered ${only.up > 0 ? "it" : `its ${form} time`} at ${only.down}` : null];
    return `${head}${ways.filter(Boolean).join(" and ")} of ${only.offices} offices, against the ${day(m.was)} posting.`;
  }
  const said = [m.longer > 0 ? `raised ${m.longer}` : null, m.shorter > 0 ? `lowered ${m.shorter}` : null].filter((x): x is string => x !== null);
  const mixed = m.mixed > 0 ? `${m.mixed} went up at some offices and down at others` : null;
  if (said.length === 0) return `Of USCIS's ${m.total} ${form} categories, ${mixed} in its ${day(m.on)} posting, against the ${day(m.was)} one.`;
  return `${head}${said.join(" and ")} of its ${m.total} ${form} categories from the ${day(m.was)} posting.${mixed ? ` Another ${mixed}.` : ""}`;
}
