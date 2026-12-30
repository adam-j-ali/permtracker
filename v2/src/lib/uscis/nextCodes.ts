/**
 * What came next in other people's USCIS accounts after a code: our own count, from the updates people shared
 * (scripts/data/account_next_codes.json, each person once per form and pair of codes). It says only what the count
 * holds: a form, or a code, with too few people has no line, and a code nothing in particular follows says so.
 */
import { formatInt } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";
import table from "../../../scripts/data/account_next_codes.json";

interface CodeCount {
  /** The people who saw the code on this form, and those it was still the newest code for. */
  people: number;
  newest: number;
  /** The codes that followed it, the most common first, each with its people and the typical days between the two. */
  next: { code: string; people: number; days: number }[];
}
const FORMS = table.forms as Record<string, { people: number; codes: Record<string, CodeCount> }>;

export const NEXT_CODES_DAY = table.asOf;
export const NEXT_CODES_AS_OF = longDate(table.asOf) ?? table.asOf;

/** Our reading of the code that comes with an approval: people post most when it lands, so the count holds too many. */
const OVERCOUNTED = "H008";

export interface NextCode {
  /** The answer in a few words. */
  lead: string;
  /** The people who shared the code on this form, and what came after it for how many of them, the most common first. */
  people: number;
  rows: { label: string; when?: string; people: number }[];
  /** The same followers as counted: each code, its people and the typical days between the two. */
  after: CodeCount["next"];
  /** The people whose newest code is still this one. */
  stillNewest: number;
  /** Whether the approval code is among them, which people share more than the rest. */
  overcounted: boolean;
}

const later = (days: number): string => (days === 0 ? "the same day" : `typically ${formatInt(days)} ${days === 1 ? "day" : "days"} later`);

/** What came next after a code on a form, or null where too few people shared it to say. */
export function nextCode(form: string | null | undefined, code: string | null | undefined): NextCode | null {
  const c = form && code ? FORMS[form]?.codes[code] : undefined;
  if (!c || !code) return null;
  const named = (b: string) => (b === code ? `another ${b}` : b);
  const top = c.next[0];
  const waiting = c.newest * 2 > c.people;
  if (!waiting && !top) return null;
  const rows = c.next.map((n) => ({ label: n.code === code ? `Another ${n.code}` : n.code, when: later(n.days), people: n.people }));
  return {
    lead: waiting ? "Often nothing yet" : top!.people * 2 > c.people ? `Usually ${named(top!.code)}, ${later(top!.days)}` : "It varies",
    people: c.people,
    rows: waiting ? [{ label: "Nothing newer yet", people: c.newest }, ...rows] : rows,
    after: c.next,
    stillNewest: c.newest,
    overcounted: c.next.some((n) => n.code === OVERCOUNTED),
  };
}

/** Every code the count can speak for, the forms and codes most people shared first. */
export const NEXT_CODE_ROWS: readonly (NextCode & { form: string; code: string })[] = Object.entries(FORMS)
  .sort(([, a], [, b]) => b.people - a.people)
  .flatMap(([form, { codes }]) =>
    Object.keys(codes)
      .flatMap((code) => {
        const next = nextCode(form, code);
        return next ? [{ ...next, form, code }] : [];
      })
      .sort((a, b) => b.people - a.people),
  );
