/**
 * The Telegram bot's lookups that name no office or consulate (/api/telegram-lookup reads the figures):
 *
 * - /wages <job> in <place>: DOL's four prevailing wage levels for a job in one wage area, as /tools/wage-levels shows
 *   them, from our copy of DOL's published wage file for the wage year now.
 * - /premium <form>: the premium processing period 8 CFR 106.4(e) gives the form, how often USCIS meets it in our
 *   sample, and, with the day the period began, its last day. The one clock works it out.
 *
 * Plain module: the unit project tests it.
 */
import { formatDollars, formatInt } from "@convex/lib/format";
import { premiumDeadline } from "@convex/lib/perm";
import { isValidISODate } from "@convex/lib/perm/dates";
import { longDate } from "@convex/lib/months";
import type { LookupAnswer, LookupFound } from "@convex/lib/telegramLookup";
import { lotteryLine } from "@/lib/h1bLottery";
import { PREMIUM_ROWS, type PremiumRow } from "@/lib/premiumPage";
import { premiumFigures, premiumLead, premiumLeadSentences, type PremiumClocksDoc } from "@/lib/premiumSample";
import { choicesAnswer, pickPlace, type Place } from "@/lib/telegramLookup";
import type { WageLevel } from "@/lib/wageLevels";

// ---------------------------------------------------------------------------------------------------------------------
// The four wage levels
// ---------------------------------------------------------------------------------------------------------------------

export const WAGES_LINK = { label: "Prevailing wage levels", path: "/tools/wage-levels" } as const;

export interface WageArea {
  area: string;
  /** DOL's own name for it: "Austin-Round Rock-San Marcos, TX". */
  name: string;
  /** Every state it's in, by name and by its two letters. */
  states: string[];
}

/** "software developer in Austin" as its job and its place: the last " in " splits them. */
export function wagesAsked(words: string): { job: string; place: string } | null {
  const at = words.toLowerCase().lastIndexOf(" in ");
  if (at < 1) return null;
  const [job, place] = [words.slice(0, at).trim(), words.slice(at + 4).trim()];
  return job && place ? { job, place } : null;
}

/** Every wage area, as the words may name it: DOL's name, each city in it (alone or with its state), its state. */
export function wageAreaPlaces(areas: readonly WageArea[]): Place<WageArea>[] {
  return areas.map((a) => {
    const [cities = a.name, state] = a.name.split(/,\s*/);
    const each = cities.split(/--?|\//).map((c) => c.trim()).filter(Boolean);
    const alone = state ? each.flatMap((c) => [c, `${c} ${state}`]) : [];
    return { item: a, names: [...new Set([a.name, ...alone])], areas: a.states };
  });
}

/** A job and place with no answer here: said in words, with the page that searches both. */
const wagesNote = (line: string): LookupFound => ({ found: true, title: WAGES_LINK.label, lines: [line], link: WAGES_LINK });

/**
 * The four levels for the words. `job` finds DOL's code for a title (null when none matches) and `levels` reads one
 * code's levels in one area for the wage year (null when DOL publishes none there).
 */
export async function lookUpWages(
  words: string,
  read: {
    areas: () => Promise<WageArea[]>;
    job: (title: string) => Promise<{ soc: string; title: string } | null>;
    levels: (soc: string, area: string) => Promise<readonly WageLevel[] | null>;
    /** The July that opened the wage year now. */
    seriesYear: number;
  },
): Promise<LookupAnswer> {
  const asked = wagesAsked(words);
  if (!asked) return wagesNote("Send a job and a place, such as /wages software developer in Austin.");
  const job = await read.job(asked.job);
  if (!job) return wagesNote(`No job code matches "${asked.job}". Try a common title, or the code itself, such as 15-1252.`);
  const picked = pickPlace(asked.place, wageAreaPlaces(await read.areas()));
  if (!("one" in picked)) return choicesAnswer(picked, asked.place, (a) => `${asked.job} in ${a.name}`, WAGES_LINK);
  const area = picked.one;
  const levels = await read.levels(job.soc, area.area);
  if (!levels) return wagesNote(`DOL's file has no four levels for ${job.title} (${job.soc}) in ${area.name}.`);
  return {
    found: true,
    title: `${job.title} (${job.soc}) in ${area.name}`,
    lines: [
      ...levels.map((l) => `Level ${l.level}: ${formatDollars(Math.round(l.yearly))} a year, ${`$${l.hourly.toFixed(2)}`} an hour`),
      `DOL's wage file for July ${read.seriesYear} to June ${read.seriesYear + 1}. DOL picks the code and the level for each request.`,
      lotteryLine(),
    ],
    link: WAGES_LINK,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The premium clock
// ---------------------------------------------------------------------------------------------------------------------

export const PREMIUM_LINK = { label: "Premium processing", path: "/premium-processing" } as const;

/** What people call a premium filing, by the rows it can be. */
const PREMIUM_WORDS: readonly [RegExp, readonly string[]][] = [
  [/^(?:niw|eb-?1c|eb-?2-?niw|national interest waiver)$/, ["i140-long"]],
  [/^(?:eb-?1a|eb-?1b|eb-?2|eb-?3)$/, ["i140"]],
  [/^(?:h-?2b|r-?1)$/, ["i129-h2b"]],
  [/^(?:h-?1b1?|l-?1[ab]?|o-?1[ab]?|p-?[123]|q-?1|e-?[123]|h-?3|tn)$/, ["i129"]],
  [/^(?:f-?[12]|j-?[12]|m-?[12])$/, ["i539"]],
  [/^(?:opt|stem|stem opt)$/, ["i765"]],
];

/** The rows the words name, and the day after them when one is given. */
export function premiumAsked(words: string): { rows: PremiumRow[]; day: string | null; badDay: boolean } {
  const said = words.trim();
  const day = /\s(\d{4}-\d{2}-\d{2})$/.exec(said)?.[1] ?? null;
  const name = (day ? said.slice(0, -day.length) : said).trim().toLowerCase();
  const form = name.replace(/[\s-]+/g, "");
  const byForm = PREMIUM_ROWS.filter((r) => r.form.toLowerCase().replace("-", "") === form);
  const keys = PREMIUM_WORDS.find(([re]) => re.test(name))?.[1] ?? [];
  return { rows: byForm.length ? byForm : PREMIUM_ROWS.filter((r) => keys.includes(r.key)), day, badDay: day !== null && !isValidISODate(day) };
}

export function premiumAnswer(words: string, doc: PremiumClocksDoc | null): LookupFound {
  const { rows, day, badDay } = premiumAsked(words);
  if (rows.length === 0) {
    return {
      found: true,
      title: PREMIUM_LINK.label,
      lines: ["USCIS sells premium processing for the I-129, the I-140, and some I-539s and I-765s. Send one, such as /premium I-140."],
      link: PREMIUM_LINK,
    };
  }
  // The same days on two rows (an H-1B's and an H-2B's I-129) are one line.
  const seen = new Map<number, PremiumRow[]>();
  for (const r of rows) seen.set(r.days, [...(seen.get(r.days) ?? []), r]);
  const lines = [...seen].map(([days, rs]) => {
    const what = seen.size > 1 ? `${rs[0]!.name}: ` : "";
    const last = day && !badDay ? `, so a clock begun ${longDate(day)} ends ${longDate(premiumDeadline(day, days))}` : "";
    return `${what}${formatInt(days)} business days for USCIS to approve, deny or ask for more evidence${last}.`;
  });
  if (badDay) lines.push(`${day} isn't a day on the calendar. Send the day the clock began like 2026-12-01.`);
  lines.push(
    rows.every((r) => r.fromPrerequisites)
      ? "The clock begins once USCIS has everything it needs, biometrics among them."
      : rows.some((r) => r.fromPrerequisites)
        ? "The clock begins the day USCIS receives the I-907. For an EB-1C or NIW it begins once USCIS has everything it needs."
        : "The clock begins the day USCIS receives the I-907. A request for evidence stops it, and a new one begins when USCIS gets the answer.",
  );
  // The sample can't tell an I-140's class, so its figures are the 15-day period's and never sit beside a 45-day answer.
  if (!rows.every((r) => r.key === "i140-long") && doc) {
    const lead = premiumLead(premiumFigures(doc, rows[0]!.form), doc.floor);
    if (lead) lines.push(...premiumLeadSentences(lead).slice(0, 2));
  }
  return { found: true, title: `Premium processing for the ${rows[0]!.form}`, lines, link: PREMIUM_LINK };
}
