/**
 * One immigration court's figures for an answer away from its page (the Telegram bot's /court, the extension's popup),
 * with the figures and rounding /immigration-courts/<court> prints. A figure EOIR's file holds too few cases for is
 * left out. The court is found through the bot's one place matcher (telegramLookup.ts, pickPlace).
 */
import { formatInt, formatShare } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";
import type { LookupAnswer } from "@convex/lib/telegramLookup";
import { closureText, courtHeading, courtHref, COURTS_PATH, courtTitle, shownCourts, type EoirDoc, type ShownCourt } from "@/lib/eoirCourts";
import { ordinal } from "@/lib/firmRanks";
import { choicesAnswer, pickPlace, type Picked, type Place } from "@/lib/telegramLookup";
import { US_STATE_NAMES } from "@/lib/usStateNames";

/** "immigration court", which every name shares; a building's name that holds it is matched without it too. */
const plain = (s: string): string => s.replace(/\b(?:immigration )?courts?\b/gi, " ").replace(/\s+/g, " ").trim() || s;

/**
 * Every court the page lists, as the words may name it: its listed name, its city, its code; its state holds several.
 * Of two courts with one name, the listed name carries the second one's code, so each choice reads back as one court.
 */
function courtPlaces(doc: EoirDoc): Place<ShownCourt>[] {
  return shownCourts(doc).map((c) => ({
    item: c,
    names: [plain(c.title), plain(c.place.split(",")[0]!), ...(c.city.trim() ? [courtTitle(c.city.trim())] : [])],
    areas: [c.state.trim(), US_STATE_NAMES[c.state.trim()] ?? ""].filter(Boolean),
    code: c.code.trim().toUpperCase(),
  }));
}

export const matchCourt = (asked: string, doc: EoirDoc): Picked<ShownCourt> => pickPlace(plain(asked), courtPlaces(doc));

export interface CourtRow {
  label: string;
  value: string;
  note?: string;
}

/** Where a court's cases waiting stand among every court's: the two ends are named, the rest numbered. */
export const courtRankWords = (rank: number, courts: number, ofAll = `${courts} courts`) =>
  rank === 1 ? `the most of ${ofAll}` : rank === courts ? `the fewest of ${ofAll}` : `the ${ordinal(rank)} most of ${courts} courts`;

/** The court's figures, each with every court's beside it where its page has one. */
export function courtRows(c: ShownCourt, doc: EoirDoc): CourtRow[] {
  const n = doc.national;
  const courts = shownCourts(doc).length;
  const everyCourt = (figure: string | null) => (figure === null ? {} : { note: `${figure} at every court` });
  const asylum = c.asylum && c.asylum.decided > 0 ? c.asylum : null;
  return [
    { label: "Cases waiting", value: formatInt(c.pending), note: courtRankWords(c.rank, courts) },
    { label: `Cases decided in FY${doc.fy}`, value: formatInt(c.completed_by_fy[String(doc.fy)] ?? 0) },
    ...(c.median_days !== null
      ? [{ label: "Typical wait for a decision", value: `${formatInt(c.median_days)} days`, ...everyCourt(n.median_days === null ? null : formatInt(n.median_days)) }]
      : []),
    ...(asylum
      ? [{ label: "Asylum granted", value: formatShare(asylum.granted / asylum.decided), note: `${formatInt(asylum.granted)} of ${formatInt(asylum.decided)} asylum decisions` }]
      : []),
    ...(c.represented_share !== null
      ? [{ label: "Had a representative", value: formatShare(c.represented_share), ...everyCourt(n.represented_share === null ? null : formatShare(n.represented_share)) }]
      : []),
  ];
}

/** /court: the court the words name with its figures, or the courts they could be. */
export function lookUpCourt(asked: string, doc: EoirDoc): LookupAnswer {
  const picked = matchCourt(asked, doc);
  if (!("one" in picked)) return choicesAnswer(picked, asked, (c) => c.title, { label: "Immigration courts", path: COURTS_PATH });
  const c = picked.one;
  return {
    found: true,
    title: courtHeading(c),
    lines: [
      ...(c.closed ? [closureText(c.closed)] : []),
      ...courtRows(c, doc).map((r) => `${r.label}: ${r.value}${r.note ? ` (${r.note})` : ""}.`),
      `From the Justice Department's immigration court case file, as of ${longDate(doc.as_of) ?? doc.as_of}.`,
    ],
    link: { label: courtHeading(c), path: courtHref(c) },
  };
}
