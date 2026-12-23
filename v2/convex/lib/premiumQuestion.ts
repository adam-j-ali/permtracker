/**
 * "When is my premium deadline, I-140 received Dec 1": the last day USCIS has to act, from the one day and the form a
 * line names. The rule is the premium clock's (perm/calculators/premiumClock.ts); this file only reads the line.
 *
 * It answers only what the line settles. Two days, two forms, no form, or a request for evidence (which stops the clock,
 * and the answer's day starts a new one) gets no date: the question still opens the page with the calculator. Every
 * answer says the day it counted from and what that day has to be, so a day that was something else is plain to see.
 * Pure: no reads.
 */
import { isValidISODate } from "./perm/dates";
import { I140_PREMIUM_BUSINESS_DAYS, PREMIUM_BUSINESS_DAYS, PREMIUM_FROM_PREREQUISITES, premiumDeadline, type PremiumForm } from "./perm/calculators/premiumClock";
import { longDate, MONTH_ABBR, weekdayName } from "./months";
import { daysBetween, easternDay } from "./time";

/** What the answer says: one line for a list's row, and the whole of it for a reply. */
export interface SaidAnswer {
  question: string;
  short: string;
  full: string;
}

const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const YEAR = "(?:,? (20\\d\\d))?";
/** The ways a day is typed, each with where its year, month and day sit. Slashes are month first, as USCIS prints them. */
const DAYS: readonly { re: RegExp; read: (m: RegExpMatchArray) => [string | undefined, string, string] }[] = [
  { re: /(?<![\d/-])(20\d\d)-(\d{1,2})-(\d{1,2})(?![\d/-])/g, read: (m) => [m[1], m[2]!, m[3]!] },
  { re: /(?<![\d/-])(\d{1,2})\/(\d{1,2})(?:\/(20\d\d))?(?![\d/-])/g, read: (m) => [m[3], m[1]!, m[2]!] },
  { re: new RegExp(`\\b${MONTH} (\\d{1,2})(?:st|nd|rd|th)?\\b${YEAR}`, "g"), read: (m) => [m[3], m[1]!, m[2]!] },
  { re: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${MONTH}\\b${YEAR}`, "g"), read: (m) => [m[3], m[2]!, m[1]!] },
];
/** A day further back or ahead than this is a typing slip, or about something else. */
const OLDEST_DAYS = 730;
const NEWEST_DAYS = 60;

/** The one day a line names, or null for none, two, or one that isn't real. With no year it's the newest that has come. */
export function dayNamed(line: string, today: string): string | null {
  let rest = line.toLowerCase().replace(/\s+/g, " ");
  const found = new Set<string>();
  for (const { re, read } of DAYS) {
    for (const m of rest.matchAll(re)) {
      const [year, monthWord, dayWord] = read(m);
      const named = MONTH_ABBR.findIndex((a) => monthWord.startsWith(a.toLowerCase())) + 1;
      const tail = `${String(named || Number(monthWord)).padStart(2, "0")}-${dayWord.padStart(2, "0")}`;
      const thisYear = Number(today.slice(0, 4));
      const day = year ? `${year}-${tail}` : `${thisYear}-${tail}` <= today ? `${thisYear}-${tail}` : `${thisYear - 1}-${tail}`;
      found.add(day);
    }
    // Read once: "1 dec 2026" isn't also "dec 20".
    rest = rest.replace(re, " ");
  }
  const [day] = found;
  if (found.size !== 1 || !day || !isValidISODate(day)) return null;
  const ago = daysBetween(day, today);
  return ago <= OLDEST_DAYS && ago >= -NEWEST_DAYS ? day : null;
}

/** Whether a text opens with a day, in any of the ways one is typed. */
export function dayOpens(text: string): boolean {
  const said = text.toLowerCase().replace(/\s+/g, " ");
  return DAYS.some(({ re }) => [...said.matchAll(re)].some((m) => m.index === 0));
}

const PREMIUM = / (premium|pp|i907|907) /;
/** A request for evidence stops the clock, and a certification has a day of its own: the line's day may not be the one it counts from. */
const CLOCK_MOVED = / (certif|rfe|noid|evidence|respon|answer|refund)/;
const FORMS: readonly { form: PremiumForm; re: RegExp }[] = [
  { form: "I-140", re: / (i140s?|niw|e13|e21|eb1[abc]?|eb2|eb3) / },
  { form: "I-129", re: / (i129s?|h1b|h2b|o1|l1[ab]?) / },
  { form: "I-539", re: / i539s? / },
  { form: "I-765", re: / (i765s?|opt) / },
];
/** "E21" alone settles nothing: it's the class of a PERM-based EB-2 (15 business days) and of the waiver (45). */
const LONG_I140 = / (niw|e13|eb1c) /;
const STANDARD_I140 = / (eb1[ab]|eb3) /;

const by = (from: string, days: number) => {
  const last = premiumDeadline(from, days);
  return { last, words: `${weekdayName(last)}, ${longDate(last)}` };
};

/**
 * The answer for a line about premium that names one form and one day, or null. `text` is the line as questions.ts reads
 * it (lowercase, no punctuation, "I-140" as "i140", a space at each end); `line` is it as typed, for the day.
 */
export function premiumDeadlineSaid(line: string, text: string, now: Date): SaidAnswer | null {
  if (!PREMIUM.test(text) || CLOCK_MOVED.test(text)) return null;
  const forms = FORMS.filter((f) => f.re.test(text)).map((f) => f.form);
  const form = forms.length === 1 ? forms[0]! : null;
  const day = form ? dayNamed(line, easternDay(now)) : null;
  if (!form || !day) return null;

  const long = form === "I-140" && LONG_I140.test(text);
  const days = long ? I140_PREMIUM_BUSINESS_DAYS.e13OrNiw : PREMIUM_BUSINESS_DAYS[form];
  const { last, words } = by(day, days);
  const on = longDate(day)!;
  const complete = long || PREMIUM_FROM_PREREQUISITES.has(form);
  const other =
    form === "I-140" && !long && !STANDARD_I140.test(text)
      ? ` An EB-1C or a national interest waiver has ${I140_PREMIUM_BUSINESS_DAYS.e13OrNiw} business days instead, to ${by(day, I140_PREMIUM_BUSINESS_DAYS.e13OrNiw).words}.`
      : "";
  return {
    question: `When must USCIS act on a premium ${form} it received ${on}?`,
    short: `USCIS must act by ${longDate(last)} on a premium ${form} received ${on}${other ? " (later for an EB-1C or NIW)" : ""}`,
    full:
      `By ${words}: ${days} business days after ${on}, if that's the day USCIS ${complete ? "had the I-907 and everything else it needs" : "received the I-907"}.${other}` +
      " By then it approves, denies or asks for more evidence, or it refunds the premium fee. A request for evidence stops the count, and a new one starts when USCIS gets the answer.",
  };
}
