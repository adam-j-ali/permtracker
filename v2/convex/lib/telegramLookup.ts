/**
 * The Telegram bot's lookups: /office (a USCIS office's I-485 and citizenship times), /nvc (where the National Visa
 * Center is this week), /consulate (where NVC is scheduling at one consulate), /wages (DOL's four wage levels for a job
 * in a place), /premium (a form's premium processing clock), /approvals (how many of a form's cases USCIS approved, and
 * the months they were filed: convex/lib/telegramApprovals.ts) /court (an immigration court's cases waiting) and /h1b
 * (the H-1B six-year limit from the chat's dates), /tps (TPS applications waiting), /refusals (the grounds State refuses visas on) and /records (a month of ICE detention, border encounters or layoff
 * notices, or a year of the immigration courts). A form
 * and a filing month sent with no command ("I-485 November 2025") ask "month": where that month's cases stand. One list for both sides, as the day's figures are
 * (convex/lib/telegramDailyParts.ts): the site matches the name and words the answer from the same readings its
 * pages print (src/lib/telegramLookup.ts, /api/telegram-lookup), and Convex checks the words, charges the chat and
 * the day's pool, and sends (convex/telegramLookup.ts, `sendLookup` in convex/telegramSend.ts).
 *
 * Nothing a chat types here is kept: the words go to the site once and the answer comes back.
 */

import { SITE_URL } from "./links";
import { isMonthForm } from "./monthAlerts";
import { ISO_MONTH_RE } from "./months";
import { APPROVALS_WORDS_MAX, readApprovalsAsk } from "./telegramApprovals";
import { escapeHtml, partHtml } from "./telegramDailyParts";
import { readRecordsAsk } from "./telegramRecords";
import { easternDay } from "./time";

export const LOOKUP_KINDS = ["office", "nvc", "consulate", "wages", "premium", "approvals", "court", "month", "h1b", "records", "tps", "refusals"] as const;
export type LookupKind = (typeof LOOKUP_KINDS)[number];

/** The longest place name a chat may ask for: the longest office or consulate name is under 30 letters. */
export const LOOKUP_WORDS_MAX = 60;
/** /wages holds a job title and DOL's name for an area ("Riverside-San Bernardino-Ontario, CA"), so it may be longer. */
export const lookupWordsMax = (kind: LookupKind): number => (kind === "approvals" ? APPROVALS_WORDS_MAX : kind === "wages" ? 2 * LOOKUP_WORDS_MAX : LOOKUP_WORDS_MAX);

/** A page on the site, by its path: Convex puts its own address in front, so an answer can only link the site. */
export interface LookupLink {
  label: string;
  path: string;
}

/** One place found: its name, the figures in the site's words (the first line is the answer), and its page. */
export interface LookupFound {
  found: true;
  title: string;
  lines: string[];
  link: LookupLink;
}

/**
 * No one place: `several` when the words name more than one exactly ("Portland"), `near` when none exactly and some
 * are close ("Hartfrod" beside two that are), `none` when nothing is close. `choices` are names the command takes as
 * they are; `more` counts the close ones left out; `index` lists every one.
 */
export interface LookupChoices {
  found: false;
  why: "several" | "near" | "none";
  asked: string;
  choices: string[];
  more: number;
  index: LookupLink;
}

export type LookupAnswer = LookupFound | LookupChoices;

/** How to ask, when the words after the command aren't a place. */
export const LOOKUP_HOW: Record<LookupKind, string> = {
  office:
    "Send /office and a USCIS field office or service center: its city, its name or its code, such as /office Hartford, /office Santa Ana or /office Nebraska Service Center.",
  nvc: "Send /nvc for where the National Visa Center is this week.",
  consulate: "Send /consulate and the consulate's city or its country, such as /consulate Mumbai or /consulate Ciudad Juarez.",
  wages: "Send /wages, a job and a place, such as /wages software developer in Austin.",
  premium: "Send /premium and a form, such as /premium I-140. Add the day the clock began for its last day: /premium I-140 2026-12-01.",
  approvals: "Send /approvals and one form, such as /approvals I-485. Add a month or a range for another time: /approvals I-140 October, or /approvals I-765 2026-10 to 2026-11.",
  court: "Send /court and an immigration court's city or state, such as /court Miami or /court San Francisco.",
  month: "Send a USCIS form and the month you filed it, such as I-485 November 2025.",
  h1b: "Send /h1b and your first day in H-1B status, such as /h1b 2023-03-01. Add your days outside the U.S. and the day the PERM was filed if you have them: /h1b 2023-03-01 45 2028-01-15.",
  tps: "Send /tps for how many TPS applications are waiting.",
  refusals: "Send /refusals for the grounds State refused visas on.",
  records: "Send /records and one list: detention, border, layoffs or courts. Add a month for another time, such as /records layoffs October 2026, or a fiscal year for the courts: /records courts 2025.",
};

/** What a chat asked about, in a sentence. */
const NOUN: Record<LookupKind, string> = { office: "USCIS office", nvc: "place", consulate: "consulate", wages: "wage area", premium: "form", approvals: "form", court: "immigration court", month: "filing month", h1b: "date", records: "list", tps: "TPS figure", refusals: "refusal figure" };

export const LOOKUP_UNREAD_REPLY = "That couldn't be read just now. Ask again in a few minutes.";
export const LOOKUP_PAUSED_REPLY = "Lookups are paused for today. Try again tomorrow.";

/** A lookup past the chat's hourly share: when it can ask again. */
export function lookupLimitReply(limit: number, resetInMs: number): string {
  const minutes = Math.max(1, Math.ceil(resetInMs / 60_000));
  return `You've looked up ${limit} things in the last hour. You can ask again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

/** A form and its filing month out of a "month" lookup's words, or null for any other shape. */
export function readMonthWords(words: string): { form: string; month: string } | null {
  const [form, month, ...rest] = words.split(" ");
  return form && month && rest.length === 0 && isMonthForm(form) && ISO_MONTH_RE.test(month) ? { form, month } : null;
}

/** /nvc, /tps and /refusals answer for the whole country: there's nothing to name. */
export const takesNoWords = (kind: LookupKind): boolean => kind === "nvc" || kind === "tps" || kind === "refusals";

/**
 * The words after the command, tidied, or null when they can't name a place: none, too long, or no letter in them
 * (a case number sent to /office). /nvc, /tps and /refusals name no place, so their words are never needed.
 */
export function readLookupWords(kind: LookupKind, text: string): string | null {
  if (takesNoWords(kind)) return "";
  const words = text.replace(/\s+/g, " ").trim();
  // Dates, which may have no letter in them; the site reads them (src/lib/h1bSixYear.ts).
  if (kind === "h1b") return words.length <= lookupWordsMax(kind) && /\d/.test(words) ? words : null;
  if (!words || words.length > lookupWordsMax(kind) || !/\p{L}/u.test(words)) return null;
  if (kind === "wages" && !/\S in \S/i.test(words)) return null;
  if (kind === "records" && !readRecordsAsk(words, easternDay())) return null;
  // The reader made these (convex/telegramAlerts.ts monthAsked): a form and a month, "I-485 2025-11".
  if (kind === "month" && !readMonthWords(words)) return null;
  // A form must be named, whatever the day is.
  if (kind === "approvals" && !readApprovalsAsk(words, easternDay())) return null;
  return words;
}

const LINES_MAX = 8;
const LINE_MAX = 500;
const CHOICES_MAX = 8;
const PATH_RE = /^\/[A-Za-z0-9/_#.-]{0,200}$/;

const text = (x: unknown, max: number): x is string => typeof x === "string" && x.length > 0 && x.length <= max;
const strings = (x: unknown, most: number, max: number): x is string[] => Array.isArray(x) && x.length <= most && x.every((s) => text(s, max));
const link = (x: unknown): x is LookupLink => {
  const l = x as Partial<LookupLink> | null;
  return typeof l === "object" && l !== null && text(l.label, 120) && text(l.path, 201) && PATH_RE.test(l.path);
};

/** The site's answer, checked field by field, or null when it isn't one: nothing unchecked reaches a message. */
export function readLookupAnswer(body: unknown): LookupAnswer | null {
  const a = (typeof body === "object" && body !== null ? (body as { answer?: unknown }).answer : null) as Record<string, unknown> | null;
  if (typeof a !== "object" || a === null) return null;
  if (a.found === true) {
    if (!text(a.title, 120) || !strings(a.lines, LINES_MAX, LINE_MAX) || a.lines.length === 0 || !link(a.link)) return null;
    return { found: true, title: a.title, lines: a.lines, link: { label: a.link.label, path: a.link.path } };
  }
  if (a.found !== false || (a.why !== "several" && a.why !== "near" && a.why !== "none")) return null;
  if (!text(a.asked, 2 * LOOKUP_WORDS_MAX) || !strings(a.choices, CHOICES_MAX, 120) || !link(a.index)) return null;
  const more = typeof a.more === "number" && Number.isSafeInteger(a.more) && a.more >= 0 ? a.more : 0;
  return { found: false, why: a.why, asked: a.asked, choices: a.choices, more, index: { label: a.index.label, path: a.index.path } };
}

const anchor = (l: LookupLink) => `<a href="${`${SITE_URL}${l.path}`.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">${escapeHtml(l.label)}</a>`;

/**
 * The bot's answer in Telegram's HTML: a place found is its name in bold, the figures, and its page; otherwise the
 * names it could be, each a command to tap and copy, and where every one is listed.
 */
export function lookupMessage(kind: LookupKind, answer: LookupAnswer): string {
  if (answer.found) {
    return partHtml({ title: answer.title, lines: answer.lines, links: [{ label: answer.link.label, url: `${SITE_URL}${answer.link.path}` }] });
  }
  const noun = NOUN[kind];
  const asked = escapeHtml(answer.asked);
  const head =
    answer.why === "several"
      ? `"${asked}" could be more than one ${noun}. Which one?`
      : answer.why === "near"
        ? `I don't know a ${noun} called "${asked}". Did you mean one of these?`
        : `I don't know a ${noun} called "${asked}".`;
  const choices = answer.choices.map((c) => `<code>/${kind} ${escapeHtml(c)}</code>`);
  const foot =
    answer.why === "none" || answer.choices.length === 0
      ? `Every ${noun} is listed on ${anchor(answer.index)}.`
      : answer.more > 0
        ? `${answer.more.toLocaleString("en-US")} more on ${anchor(answer.index)}.`
        : null;
  return [head, ...choices, ...(foot ? [foot] : [])].join("\n");
}
