/**
 * Immigration court figures, court by court: perm_docs['eoir_courts'], written by scripts/ingest_eoir_courts.py from
 * EOIR's monthly case file (its docstring defines every figure: pending, received, completed, the median days, the
 * outcomes, the in absentia and represented shares, asylum decided and granted). Court level only: no judge, person or
 * case is in the document. Pure, so the pages and their tests share it.
 */
import { longDate } from "@convex/lib/months";
import { slugify } from "@/lib/entitySlug";

export type OutcomeKey = "removal" | "protection" | "relief" | "voluntary_departure" | "terminated" | "other";

/** How long a pending case has waited: the loader's keys (scripts/ingest_eoir_courts.py, WAIT_BANDS), in order. */
export const WAIT_BANDS = [
  { key: "under_1", label: "Under a year" },
  { key: "1_to_2", label: "1 to 2 years" },
  { key: "2_to_3", label: "2 to 3 years" },
  { key: "3_to_5", label: "3 to 5 years" },
  { key: "5_plus", label: "5 years or more" },
] as const;

export type WaitBand = (typeof WAIT_BANDS)[number]["key"];

export type EoirOutcomes = Record<OutcomeKey, number>;

export interface EoirFigures {
  pending: number;
  /** The pending cases by whole years since each began (WAIT_BANDS); absent before the loader counted them, null under
   * its smallest count. */
  pending_by_wait?: Record<WaitBand, number> | null;
  received_by_fy: Record<string, number>;
  completed_by_fy: Record<string, number>;
  /** Null under the loader's smallest count for a median. */
  median_days: number | null;
  outcomes: EoirOutcomes;
  /** Shares 0 to 1; null under the loader's smallest count. */
  in_absentia: number | null;
  represented_share: number | null;
  asylum: { decided: number; granted: number } | null;
}

export interface EoirCourt extends EoirFigures {
  code: string;
  name: string;
  city: string;
  state: string;
  /** The court's own street, ZIP and phone from EOIR's court list; absent in a document loaded before they were read. */
  street?: string | null;
  zip?: string | null;
  phone?: string | null;
}

/** A court's waiting cases by how long each has been open; empty when the loaded document doesn't count them. */
export function waitRows(c: Pick<EoirFigures, "pending_by_wait">): { key: WaitBand; label: string; n: number; share: number }[] {
  const by = c.pending_by_wait;
  if (!by) return [];
  const all = WAIT_BANDS.reduce((a, b) => a + (by[b.key] ?? 0), 0);
  return all > 0 ? WAIT_BANDS.map((b) => ({ key: b.key, label: b.label, n: by[b.key] ?? 0, share: (by[b.key] ?? 0) / all })) : [];
}

/** A court's address on one line, only when it has a street: a city alone would point the map at the city. */
export function courtAddress(c: Pick<EoirCourt, "street" | "city" | "state" | "zip">): string | null {
  if (!c.street || !c.city || !c.state) return null;
  // EOIR fills a missing ZIP+4 with a zero ("22003-0", "75242-0000").
  const zip = c.zip?.replace(/-0*$/, "");
  return `${streetTitle(c.street)}, ${courtTitle(c.city)}, ${c.state}${zip ? ` ${zip}` : ""}`;
}

/** Words of a street that stay as EOIR prints them: a compass point, a PO box, initials, a room's letter and number. */
const STREET_KEPT = /^([NSEW]|N[EW]|S[EW]|PO|CCA|JFK|[A-Z]?\d+[A-Z]?)$/;

/** EOIR's capitals as a street: "7619 LITTLE RIVER TPK., 4TH FL" to "7619 Little River Tpk., 4th Fl". */
export function streetTitle(street: string): string {
  return street
    .replace(/\bPOBOX\b/g, "PO BOX")
    .replace(/\s+/g, " ")
    .replace(/[A-Za-z0-9]+/g, (w) => {
      if (STREET_KEPT.test(w)) return w;
      const mc = /^Mc([A-Z]+)$/.exec(w);
      if (mc) return `Mc${mc[1]!.charAt(0)}${mc[1]!.slice(1).toLowerCase()}`;
      if (/[a-z]/.test(w)) return w;
      return /^\d/.test(w) ? w.toLowerCase() : w.charAt(0) + w.slice(1).toLowerCase();
    });
}

/** Directions to a court: a map search on its address alone, so nothing about a reader goes with it. */
export function directionsHref(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

/** A court's phone as words and, when it's ten digits, as a phone link; null when EOIR lists none. */
export function courtPhone(phone: string | null | undefined): { text: string; href: string | null } | null {
  const raw = (phone ?? "").trim();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 10) return { text: raw, href: null };
  return { text: `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`, href: `tel:+1${digits}` };
}

export interface EoirDoc {
  /** The day EOIR's file is dated. */
  as_of: string;
  source: { page: string; url: string; bytes: number; last_modified: string; folder: string };
  /** The newest full fiscal year the figures cover. */
  fy: number;
  national: EoirFigures & { decisions: number };
  courts: EoirCourt[];
}

/**
 * The courts EOIR closed, by code, each with the court its cases went to. EOIR's case file goes on listing the old
 * address, so a page read from it alone sends people to a closed door. From EOIR's own notices, read on Dec 31 2026
 * (justice.gov/eoir/notices-and-press-releases): a new one is added here.
 */
const CLOSED: Readonly<Record<string, { on: string; to: string; also?: string; notice: string }>> = {
  SFR: {
    on: "2026-09-04",
    to: "CCC",
    also: "Its Sansome Street rooms stay a place for hearings under that court, and some cases are heard remotely.",
    notice: "https://www.justice.gov/eoir/media/1439236/dl?inline",
  },
  BTV: { on: "2026-07-24", to: "BUF", also: "They're heard by video.", notice: "https://www.justice.gov/eoir/media/1453351/dl?inline" },
};

export interface CourtClosure {
  /** Its last day. */
  on: string;
  /** When it closed and where its cases went, in one sentence. */
  words: string;
  /** What else its notice says of them, or null. */
  also: string | null;
  /** The court its cases went to; null when the file no longer lists that one either. */
  movedTo: Omit<ShownCourt, "closed"> | null;
  /** EOIR's notice. */
  notice: string;
}

export interface ShownCourt extends EoirCourt {
  slug: string;
  /** The name it's listed and picked by: its place, with its code note when another court shares the name. */
  title: string;
  /** EOIR's name as words ("Annandale, Virginia"). */
  place: string;
  /** " (court code WAS)" for a court that shares its name with one holding more cases waiting; "" otherwise. EOIR
   * files leftover cases under an old code with the same name, and a list naming both alike can't be told apart. */
  codeNote: string;
  /** 1 for the court with the most cases waiting. */
  rank: number;
  /** Null for a court that's open. */
  closed: CourtClosure | null;
}

export const COURTS_PATH = "/immigration-courts";

/**
 * The six ways a decision ends, in EOIR's own order, each with the colour its meaning takes: a removal order red,
 * protection granted (withholding of removal or torture convention protection, which still carries a removal order,
 * kept apart as EOIR's table keeps it) and relief green, voluntary departure yellow, a case ended without an order blue,
 * anything else orange (never grey in a chart).
 */
export const OUTCOMES: readonly { key: OutcomeKey; label: string; tone: string }[] = [
  { key: "removal", label: "Ordered removed", tone: "bg-chart-red" },
  { key: "protection", label: "Protection granted", tone: "bg-chart-sage" },
  { key: "relief", label: "Relief granted", tone: "bg-chart-green" },
  { key: "voluntary_departure", label: "Voluntary departure", tone: "bg-chart-yellow" },
  { key: "terminated", label: "Terminated or dismissed", tone: "bg-chart-blue" },
  { key: "other", label: "Other", tone: "bg-chart-orange" },
];

/** The two ways the person was granted something, counted together where a line or a chart says how many were. */
export const RELIEF_OR_PROTECTION: ReadonlySet<OutcomeKey> = new Set(["relief", "protection"]);

const STATE_CODE = /^[A-Z]{2}$/;
const NOT_A_COURT = new Set(["", "TST"]);

const KEPT = new Map([["DHS", "DHS"], ["ICE", "ICE"], ["LASALLE", "LaSalle"], ["OF", "of"], ["AND", "and"], ["THE", "the"]]);

/**
 * EOIR's capitals as a name: "MIAMI, FLORIDA" to "Miami, Florida". Two letters stay capitals only after a comma, where
 * they're a state ("Batavia, NY"); anywhere else they're a word ("El Paso", "Bureau of Prisons").
 */
export function courtTitle(name: string): string {
  return name.replace(/[A-Za-z]+/g, (w, at: number) => {
    if (STATE_CODE.test(w) && /,\s*$/.test(name.slice(0, at))) return w;
    const kept = KEPT.get(w.toUpperCase());
    // "The", "of" and "and" are small only inside a name.
    return kept && (at > 0 || kept !== kept.toLowerCase()) ? kept : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  });
}

/**
 * The courts a page lists, most cases waiting first: never the row with no court, EOIR's test court, or a court with
 * nothing waiting and nothing decided in the newest year. When two courts share a name (two sit in Annandale,
 * Virginia), both pages' addresses carry the code, and the one with fewer cases waiting is named by its code too.
 */
export function shownCourts(doc: EoirDoc): ShownCourt[] {
  const fy = String(doc.fy);
  const kept = doc.courts.filter(
    (c) => !NOT_A_COURT.has(c.code.trim()) && c.name.trim() !== "" && (c.pending > 0 || (c.completed_by_fy[fy] ?? 0) > 0),
  );
  const seen = new Map<string, number>();
  for (const c of kept) seen.set(slugify(c.name), (seen.get(slugify(c.name)) ?? 0) + 1);
  const named = new Set<string>();
  const listed = kept
    .slice()
    .sort((a, b) => b.pending - a.pending || a.name.localeCompare(b.name) || a.code.localeCompare(b.code))
    .map((c, i) => {
      const base = slugify(c.name);
      const slug = (seen.get(base) ?? 0) > 1 ? `${base}-${slugify(c.code)}` : base;
      const place = courtTitle(c.name);
      // Sorted by cases waiting, so the first court to take a name is the one that keeps it plain.
      const codeNote = named.has(base) ? ` (court code ${c.code.trim().toUpperCase()})` : "";
      named.add(base);
      return { ...c, slug, place, codeNote, title: place + codeNote, rank: i + 1 };
    });
  return listed.map((c) => ({ ...c, closed: closureOf(c.code, listed) }));
}

function closureOf(code: string, listed: readonly Omit<ShownCourt, "closed">[]): CourtClosure | null {
  const closure = CLOSED[code.trim().toUpperCase()];
  if (!closure) return null;
  const { on, also, notice } = closure;
  const movedTo = listed.find((c) => c.code.trim().toUpperCase() === closure.to) ?? null;
  const went = movedTo ? `, and its cases went to the ${courtHeading(movedTo)}` : "";
  return { on, notice, movedTo, words: `This court closed on ${longDate(on)}${went}.`, also: also ?? null };
}

/** The whole of it, for an answer in lines. */
export const closureText = (c: CourtClosure): string => [c.words, c.also].filter(Boolean).join(" ");

/** Each outcome with its count and its share of the decisions (null when nothing was decided). */
export function outcomeRows(o: EoirOutcomes): { key: OutcomeKey; label: string; tone: string; n: number; share: number | null }[] {
  const total = OUTCOMES.reduce((a, x) => a + (o[x.key] ?? 0), 0);
  return OUTCOMES.map((x) => ({ ...x, n: o[x.key] ?? 0, share: total > 0 ? (o[x.key] ?? 0) / total : null }));
}

/** The fiscal years a series holds, oldest first. */
export function fiscalYears(f: EoirFigures): string[] {
  return [...new Set([...Object.keys(f.received_by_fy), ...Object.keys(f.completed_by_fy)])].sort();
}

/** A name that already says what it is ("500 Jefferson Street Immigration Court", "Atlanta Detained Location"). */
export const COURT_NAMED = /\b(court|location|center|centre)\b/i;

/** The court as its page's heading names it: "Miami, Florida immigration court". */
export function courtHeading(c: Pick<ShownCourt, "place" | "codeNote">): string {
  return (COURT_NAMED.test(c.place) ? c.place : `${c.place} immigration court`) + c.codeNote;
}

export function courtHref(c: Pick<ShownCourt, "slug">): string {
  return `${COURTS_PATH}/${c.slug}`;
}
