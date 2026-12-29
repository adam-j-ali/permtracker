/**
 * Which edition of a form USCIS takes today: the one we typed from its page (src/lib/uscisFormFacts.ts), or a newer one
 * from USCIS's form updates page, which scripts/ingest_uscis_news.py reads once a day into perm_docs; and whether it
 * takes the one somebody holds. A pure module: `today` is the Eastern day. A filing on the wrong edition can be rejected,
 * so a line, a yes or a no comes only from words that were read.
 */
import { formatAsOf } from "@/lib/dolFormat";
import type { FormFacts } from "@/lib/uscisFormFacts";
import { dayFromNumber, dayNumber, daysBetween } from "@/lib/time";

/** One form's newest entry on USCIS's page. */
export interface EditionEntry {
  title: string;
  href: string;
  /** The Eastern day USCIS posted it. */
  day: string;
  /** mm/dd/yy as printed; null when the entry's own date couldn't be read. */
  edition: string | null;
  /** The first day USCIS takes only this edition. */
  only_from: string | null;
  /** The older editions it takes until then. */
  until: readonly string[];
  /** It says only "prior edition(s)". */
  until_prior: boolean;
  /** Some of its words weren't understood, so none of its days are used. */
  unread: boolean;
}

export interface EditionsDoc {
  /** The Eastern day of the last good read. */
  read_on: string;
  forms: Readonly<Record<string, EditionEntry>>;
}

/** The form as the address names it: "G-845 Supplement" is #g-845-supplement. */
export const formAnchor = (form: string) => form.toLowerCase().replace(/\s+/g, "-");

/** How long a page says "only this edition" once it's so; scripts/ingest_uscis_news.py refreshes the page on both days. */
const ONLY_DAYS = 60;

export interface EditionNow {
  /** Null when USCIS posted a newer edition whose date we couldn't read. */
  printed: string | null;
  /** The last day USCIS's word on it was read. */
  read: string;
  /** What a filer has to know about older editions today. */
  line: string | null;
  note?: string;
}

const listed = (parts: readonly string[]) =>
  parts.length < 3 ? parts.join(" and ") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

/** The older editions, while USCIS still takes them; then this one alone, for ONLY_DAYS days; then nothing. */
export function editionLine(e: Pick<EditionEntry, "edition" | "only_from" | "until" | "until_prior">, today: string): string | null {
  if (!e.edition || !e.only_from) return null;
  const since = daysBetween(e.only_from, today);
  if (since >= ONLY_DAYS) return null;
  if (since >= 0) return `USCIS takes only the ${e.edition} edition.`;
  const until = e.until.length > 0
    ? ` Until then the ${listed(e.until)} edition${e.until.length === 1 ? " also works" : "s also work"}.`
    : e.until_prior ? " Until then earlier editions also work." : "";
  return `From ${formatAsOf(e.only_from)}, USCIS takes only the ${e.edition} edition.${until}`;
}

/** What USCIS's words say today about one form's editions, from the form's own page and its updates list together. */
export interface EditionState {
  /** The newest edition; null when USCIS posted a newer one whose date we couldn't read. */
  printed: string | null;
  /** The last day USCIS's word on it was read. */
  read: string;
  /** The first day USCIS takes only `printed`, and the older editions it takes until then, where its words say so. */
  only: { from: string; until: readonly string[]; until_prior: boolean } | null;
  /** USCIS's words show that `printed` is taken: the form's page printed it, or its updates entry was fully read. */
  sure: boolean;
  /** The updates list's entry that is newer than what was read on the form's page. */
  newer: EditionEntry | null;
}

export function editionState(form: string, typed: FormFacts["edition"], doc: EditionsDoc | null): EditionState | null {
  const entry = doc?.forms[form];
  if (!typed && !entry) return null;
  // An entry posted on or after the day we read the form's page is newer than what we typed.
  const newer = entry && (!typed || (entry.day >= typed.read && entry.edition !== typed.printed)) ? entry : null;
  const printed = newer ? newer.edition : typed!.printed;
  const read = doc && (!typed || doc.read_on > typed.read) ? doc.read_on : typed!.read;
  // USCIS's list first; the same rule read on the form's own page where the list has none we could read.
  const only = entry && entry.edition === printed && !entry.unread && entry.only_from
    ? { from: entry.only_from, until: entry.until, until_prior: entry.until_prior }
    : !newer && typed?.only
      ? { from: typed.only.from, until: typed.only.until, until_prior: false }
      : null;
  return { printed, read, only, sure: !!printed && (!newer || !newer.unread), newer };
}

export function editionNow(form: string, typed: FormFacts["edition"], doc: EditionsDoc | null, today: string): EditionNow | null {
  if (!typed) return null;
  const { printed, read, only, newer } = editionState(form, typed, doc)!;
  if (newer && (newer.unread || !newer.edition)) {
    return { printed, read, line: `USCIS posted a new edition on ${formatAsOf(newer.day)}. Its page for the form says which editions it takes.` };
  }
  return {
    printed,
    read,
    line: only ? editionLine({ edition: printed, only_from: only.from, until: only.until, until_prior: only.until_prior }, today) : null,
    ...(typed.note && !newer ? { note: typed.note } : {}),
  };
}

/** The date as a form prints it (mm/dd/yy), from what somebody typed: 4/1/24, 04-01-2024, 040124. Null when it isn't a date. */
export function readEditionDate(typed: string): string | null {
  const m = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|20\d{2})\s*$/.exec(typed) ?? /^\s*(\d{2})(\d{2})(\d{2}|20\d{2})\s*$/.exec(typed);
  if (!m) return null;
  const [month, day, year] = [Number(m[1]), Number(m[2]), Number(m[3]!.slice(-2))];
  const real = new Date(Date.UTC(2000 + year, month - 1, day));
  if (real.getUTCMonth() !== month - 1 || real.getUTCDate() !== day) return null;
  return [month, day, year].map((n) => String(n).padStart(2, "0")).join("/");
}

/** mm/dd/yy as YYYY-MM-DD, so two editions compare. */
export const editionIso = (printed: string) => `20${printed.slice(6)}-${printed.slice(0, 2)}-${printed.slice(3, 5)}`;

export interface EditionVerdict {
  tone: "yes" | "no" | "unknown";
  /** The answer's first words, then the sentence that says why. */
  head: string;
  body: string;
}

const cantTell = (body: string): EditionVerdict => ({ tone: "unknown", head: "We can't tell.", body });

/**
 * Whether USCIS takes the edition somebody holds (`held`, mm/dd/yy) on `today`, the Eastern day. A yes or a no is given
 * only where USCIS's own words say it: an entry that names no day to stop says which edition is newest and nothing about
 * the older ones.
 */
export function editionVerdict(held: string, state: Pick<EditionState, "printed" | "only" | "sure">, today: string): EditionVerdict {
  const { printed, only, sure } = state;
  if (!printed) return cantTell("USCIS posted a newer edition and we couldn't read its date. Its page for the form says which editions it takes.");
  if (held === printed) {
    return sure
      ? { tone: "yes", head: "Yes.", body: `USCIS takes the ${printed} edition.` }
      : cantTell(`${printed} is the newest edition USCIS posted, but we couldn't read all of its note. Check USCIS's page before you file.`);
  }
  if (editionIso(held) > editionIso(printed)) {
    return cantTell(`${held} is newer than the newest edition we've read, ${printed}. Check USCIS's page.`);
  }
  if (!only) return cantTell(`The newest edition is ${printed}. USCIS's page says which older ones it still takes.`);
  const onlyFrom = formatAsOf(only.from);
  if (today >= only.from) return { tone: "no", head: "No.", body: `USCIS takes only the ${printed} edition from ${onlyFrom}.` };
  if (only.until.includes(held) || only.until_prior) {
    return { tone: "yes", head: "Yes, for now.", body: `USCIS takes the ${held} edition until ${formatAsOf(dayFromNumber(dayNumber(only.from) - 1))}. From ${onlyFrom} it takes only ${printed}. If you're mailing it, look on the form's page at USCIS for whether it goes by the postmark or the day it arrives.` };
  }
  return cantTell(
    only.until.length > 0
      ? `USCIS names only ${listed([...only.until, printed])} as editions it takes before ${onlyFrom}.`
      : `From ${onlyFrom}, USCIS takes only ${printed}. Its page for the form says which older ones it takes until then.`,
  );
}
