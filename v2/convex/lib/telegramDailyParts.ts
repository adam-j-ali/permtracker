/**
 * The Telegram bot's evening message (/daily): its parts, the defaults, and the words a chat changes them with. One
 * list for both sides: the site words each part (src/lib/telegramDaily.ts) and Convex keeps each chat's choice and
 * sends (convex/telegramDaily.ts).
 */

import { underlineFigures } from "./telegramFigures";

/** On while the Privacy Policy's Telegram section names the evening message (policy-covers-switches.test.ts). */
export const TELEGRAM_DAILY_ON = true;

/** In the order of the road to a green card: DOL's steps, USCIS's, the bulletin, then the news and the people. */
export const DAILY_PARTS = ["pwd", "perm", "lca", "seasonal", "uscis", "bulletin", "nvc", "consulate", "policy", "employers", "timelines"] as const;
export type DailyPart = (typeof DAILY_PARTS)[number];

/** What a chat gets when it never picks: the figures most people here follow. */
export const DAILY_DEFAULTS: DailyPart[] = ["pwd", "perm", "uscis", "bulletin", "policy", "timelines"];

/** The words people type for a part, beside its own name. */
const ALIASES: Record<string, DailyPart> = {
  perm: "perm", dol: "perm", queue: "perm",
  pwd: "pwd", wage: "pwd", wages: "pwd", prevailing: "pwd",
  lca: "lca", lcas: "lca", h1b: "lca", "h-1b": "lca",
  seasonal: "seasonal", h2a: "seasonal", "h-2a": "seasonal", h2b: "seasonal", "h-2b": "seasonal", cw1: "seasonal", "cw-1": "seasonal",
  uscis: "uscis", i485: "uscis", "i-485": "uscis", i140: "uscis", "i-140": "uscis", i765: "uscis", "i-765": "uscis",
  i131: "uscis", "i-131": "uscis", receipts: "uscis", blocks: "uscis",
  bulletin: "bulletin", vb: "bulletin",
  nvc: "nvc",
  consulate: "consulate", consulates: "consulate",
  policy: "policy", news: "policy", rules: "policy", courts: "policy", balca: "policy", oig: "policy", embassies: "policy",
  employers: "employers", employer: "employers", sponsors: "employers", sponsor: "employers", companies: "employers",
  timelines: "timelines", timeline: "timelines", community: "timelines",
};

/**
 * What the words after /daily ask for: the evening message on (with its parts) or off, or the day's figures at once
 * (`now`, which /today sends), or a word the bot doesn't know.
 */
export type DailyArgs = { on: boolean; parts: DailyPart[] } | { now: true; parts: DailyPart[] } | { error: string };

/** The words that ask for the figures at once instead of changing the evening message. */
const NOW_WORDS = new Set(["now", "today"]);

/** A word's part, by its name or an alias; an own key only, so "constructor" is a word the bot doesn't know. */
const partFor = (name: string): DailyPart | null => (Object.prototype.hasOwnProperty.call(ALIASES, name) ? ALIASES[name]! : null);
const known = `The parts are: ${DAILY_PARTS.join(", ")}.`;
const unknown = (name: string): DailyArgs => ({ error: `I don't know "${name}". ${known}` });
const order = (set: Set<DailyPart>) => DAILY_PARTS.filter((p) => set.has(p));

/**
 * The words after /daily: nothing (on, with the chat's parts or the defaults), off, all, defaults, only ..., +x, -x.
 * With `now` (or `today`) anywhere, the day's figures at once and nothing changed (`parseNow`). `current` is the chat's
 * saved parts, kept by a closed row too; `on` says whether its evening message is on now.
 */
export function parseDailyArgs(text: string, current: readonly DailyPart[] | null, on = true): DailyArgs {
  const words = text.trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (words.some((w) => NOW_WORDS.has(w))) return parseNow(words.filter((w) => !NOW_WORDS.has(w)), on && current && current.length ? current : null);
  if (words.length === 0) return { on: true, parts: current && current.length ? [...current] : [...DAILY_DEFAULTS] };
  if (words.length === 1 && (words[0] === "off" || words[0] === "stop" || words[0] === "none")) return { on: false, parts: current ? [...current] : [] };
  if (words.length === 1 && words[0] === "all") return { on: true, parts: [...DAILY_PARTS] };
  if (words.length === 1 && (words[0] === "defaults" || words[0] === "default")) return { on: true, parts: [...DAILY_DEFAULTS] };
  const only = words[0] === "only";
  const set = new Set<DailyPart>(only ? [] : current ?? DAILY_DEFAULTS);
  for (const w of only ? words.slice(1) : words) {
    const sign = w.startsWith("-") ? "-" : "+";
    const name = w.replace(/^[+-]/, "");
    const part = partFor(name);
    if (!part) return unknown(name);
    if (sign === "-" && !only) set.delete(part);
    else set.add(part);
  }
  return { on: true, parts: order(set) };
}

/**
 * The parts `/daily now` (or /today) reads: none named, the chat's own (`mine`, an open evening message's) or the
 * defaults; all or defaults; parts named, just those; every part named with a + or a -, the chat's own changed by
 * them. Nothing is kept.
 */
function parseNow(words: string[], mine: readonly DailyPart[] | null): DailyArgs {
  const base = mine ? [...mine] : [...DAILY_DEFAULTS];
  if (words.length === 0) return { now: true, parts: base };
  if (words.length === 1 && words[0] === "all") return { now: true, parts: [...DAILY_PARTS] };
  if (words.length === 1 && (words[0] === "defaults" || words[0] === "default")) return { now: true, parts: [...DAILY_DEFAULTS] };
  const named = words[0] === "only" ? words.slice(1) : words;
  const relative = named.length > 0 && named.every((w) => w.startsWith("+") || w.startsWith("-"));
  const set = new Set<DailyPart>(relative ? base : []);
  for (const w of named) {
    const name = w.replace(/^[+-]/, "");
    const part = partFor(name);
    if (!part) return unknown(name);
    if (relative && w.startsWith("-")) set.delete(part);
    else set.add(part);
  }
  const parts = order(set);
  return parts.length ? { now: true, parts } : { error: `That leaves no parts. ${known}` };
}

/** Each part as a chat reads it in a reply. */
export const DAILY_PART_NAMES: Record<DailyPart, string> = {
  pwd: "Wage determinations (pwd)",
  perm: "PERM decisions, RFIs, audits, appeals and DOL's queue (perm)",
  lca: "H-1B and other LCAs (lca)",
  seasonal: "H-2A, H-2B and CW-1 (seasonal)",
  uscis: "USCIS decisions and evidence requests on the receipts we check: I-485, I-140, I-765, I-131 and more (uscis)",
  bulletin: "A new visa bulletin (bulletin)",
  nvc: "Where the National Visa Center is, when it moves (nvc)",
  consulate: "Where consulates' interview scheduling moved (consulate)",
  policy: "New rules, court and BALCA decisions, agency and embassy notices (policy)",
  employers: "The employers DOL certified the most PERM cases for (employers)",
  timelines: "Green card timelines and consulate reports people shared (timelines)",
};

/** Each part's heading in a message. */
export const DAILY_PART_TITLES: Record<DailyPart, string> = {
  pwd: "Wage requests",
  perm: "PERM",
  lca: "H-1B and other LCAs",
  seasonal: "H-2A, H-2B and CW-1",
  uscis: "USCIS, on the receipts we check",
  bulletin: "Visa bulletin",
  nvc: "National Visa Center",
  consulate: "Consulate scheduling",
  policy: "Rules, courts and notices",
  employers: "Sponsors today",
  timelines: "From people waiting",
};

/** One part of a message as the site words it: a heading, a few lines and its pages by name, never a bare address. */
export interface DailyPartWords {
  part: DailyPart;
  title: string;
  lines: string[];
  links: { label: string; url: string }[];
  /** True when the part has nothing today: /today says so, the evening message leaves it out. */
  empty?: boolean;
  /** Each page on its own line (a list of notices or employers) instead of one line of links. */
  linksOnLines?: boolean;
}

/** Text for Telegram's HTML mode: the three characters it reads as markup. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** A page's address inside an <a href>: only our own site or an https page, quotes escaped. */
function href(url: string): string | null {
  return /^https:\/\/[^\s"<>]+$/.test(url) ? url.replace(/&/g, "&amp;") : null;
}

/** One part in Telegram's HTML: the heading in bold, its lines with their figures underlined, then its pages by name. A lookup's answer too. */
export function partHtml(p: Omit<DailyPartWords, "part"> & { part?: DailyPart }): string {
  const links = p.links
    .map((l) => {
      const at = href(l.url);
      return at ? `<a href="${at}">${escapeHtml(l.label)}</a>` : null;
    })
    .filter((l): l is string => l !== null);
  const body = [...p.lines.map((l) => underlineFigures(escapeHtml(l))), ...(p.linksOnLines ? links : links.length ? [links.join("  ·  ")] : [])];
  return [`<b>${escapeHtml(p.title)}</b>`, ...body].join("\n");
}

/** The end of an answer to /today: how to pick what it shows, and the evening message. */
export const DAILY_NOW_HELP =
  "<b>Pick what shows</b>\n" +
  "Everything: /today all\n" +
  "Just some: <code>/today perm uscis</code>\n" +
  "Add or drop: <code>/today +lca -pwd</code>\n" +
  `Parts: ${DAILY_PARTS.join(", ")}\n` +
  "Each evening: /daily, picked the same way. /stop stops every message.";

/** The end of the evening message. */
export const DAILY_EVENING_HELP =
  "Change what comes each evening with /daily, like <code>/daily +lca -pwd</code> or /daily all. /today sends it any time. /stop stops every message.";

/** The bot's answer to /daily: what the chat will get, and how to change it. */
export function dailyReply(on: boolean, parts: readonly DailyPart[]): string {
  if (!on) return "The evening message is off. Send /daily to turn it back on, or /daily perm uscis for just those. /today still sends the figures so far today.";
  const list = DAILY_PARTS.map((p) => `${parts.includes(p) ? "On" : "Off"}: ${DAILY_PART_NAMES[p]}`).join("\n");
  return (
    "Each evening you'll get the day's figures:\n" +
    list +
    "\n\nChange it:\n" +
    "Add or drop a part: /daily +lca or /daily -pwd\n" +
    "Just the parts you name: /daily only perm uscis\n" +
    "Everything: /daily all. The usual set: /daily defaults. Nothing: /daily off\n" +
    "\n/today sends the figures so far today the same way (/today all, /today perm uscis, /today +lca), and never changes what comes each evening."
  );
}

/** /today's last answer when every try to read the figures failed: never half a message. */
export const DAILY_NOW_UNREAD_REPLY = "The figures still couldn't be read. Try /today again later.";

/** /today's first answer when the figures couldn't be read: they follow once they can (telegramSend.sendDailyNow). */
export const DAILY_NOW_RETRY_REPLY = "The figures can't be read just now. I'll send them here as soon as they can be, within the hour.";

/**
 * The waits between tries, in minutes, for /today and the evening send alike. Every failed read on Dec 11 to 13 2026
 * fell inside the site's automatic Cloudflare defense window (about 40 minutes), so a few tries over the hour reach
 * past one, and only the last failure is recorded as an error: a passing window never raises an alarm.
 */
export const DAILY_NOW_RETRY_MINUTES: readonly number[] = [5, 10, 15, 15];

/** The Eastern hour the evening message goes in (8:50 PM, after the 8 PM and 8:10 PM evening sweeps). */
export const EVENING_HOUR = 20;

/** /today's answer once the day's pool for it is spent. */
export const DAILY_NOW_PAUSED_REPLY = "Figures on request are paused for today. Try again tomorrow.";

/** /today's answer past the chat's hourly share: when it can ask again. */
export function dailyNowLimitReply(limit: number, resetInMs: number): string {
  const minutes = Math.max(1, Math.ceil(resetInMs / 60_000));
  return `You've asked for the figures ${limit} times in the last hour. You can ask again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

