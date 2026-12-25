/**
 * Which edition of a form USCIS takes today: the one we typed from its page (src/lib/uscisFormFacts.ts), or a newer one
 * from USCIS's form updates page, which scripts/ingest_uscis_news.py reads once a day into perm_docs. A pure module:
 * `today` is the Eastern day. A filing on the wrong edition is rejected, so a line is printed only from an entry whose
 * every sentence was read.
 */
import { formatAsOf } from "@/lib/dolFormat";
import type { FormFacts } from "@/lib/uscisFormFacts";
import { daysBetween } from "@/lib/time";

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

export function editionNow(form: string, typed: FormFacts["edition"], doc: EditionsDoc | null, today: string): EditionNow | null {
  if (!typed) return null;
  const entry = doc?.forms[form];
  // An entry posted on or after the day we read the form's page is newer than what we typed.
  const newer = entry && entry.day >= typed.read && entry.edition !== typed.printed ? entry : null;
  const printed = newer ? newer.edition : typed.printed;
  const read = doc && doc.read_on > typed.read ? doc.read_on : typed.read;
  if (newer && (newer.unread || !newer.edition)) {
    return { printed, read, line: `USCIS posted a new edition on ${formatAsOf(newer.day)}. Its page for the form says which editions it takes.` };
  }
  // USCIS's list first; the same rule read on the form's own page where the list has none we could read.
  const rule = entry && entry.edition === printed && !entry.unread && entry.only_from
    ? entry
    : !newer && typed.only
      ? { edition: printed, only_from: typed.only.from, until: typed.only.until, until_prior: false }
      : null;
  return {
    printed,
    read,
    line: rule ? editionLine(rule, today) : null,
    ...(typed.note && !newer ? { note: typed.note } : {}),
  };
}
