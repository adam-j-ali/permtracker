/**
 * The Telegram bot's evening message (/daily): its parts, the defaults, and the words a chat changes them with. One
 * list for both sides: the site words each part (src/lib/telegramDaily.ts) and Convex keeps each chat's choice and
 * sends (convex/telegramDaily.ts).
 */

/** On while the Privacy Policy's Telegram section names the evening message (policy-covers-switches.test.ts). */
export const TELEGRAM_DAILY_ON = true;

export const DAILY_PARTS = ["perm", "pwd", "lca", "seasonal", "uscis", "bulletin", "timelines"] as const;
export type DailyPart = (typeof DAILY_PARTS)[number];

/** What a chat gets when it never picks: the figures most people here follow. */
export const DAILY_DEFAULTS: DailyPart[] = ["perm", "pwd", "uscis", "bulletin", "timelines"];

/** The words people type for a part, beside its own name. */
const ALIASES: Record<string, DailyPart> = {
  perm: "perm", dol: "perm", queue: "perm",
  pwd: "pwd", wage: "pwd", wages: "pwd", prevailing: "pwd",
  lca: "lca", lcas: "lca", h1b: "lca", "h-1b": "lca",
  seasonal: "seasonal", h2a: "seasonal", "h-2a": "seasonal", h2b: "seasonal", "h-2b": "seasonal", cw1: "seasonal", "cw-1": "seasonal",
  uscis: "uscis", i485: "uscis", "i-485": "uscis", i140: "uscis", "i-140": "uscis", i765: "uscis", "i-765": "uscis",
  i131: "uscis", "i-131": "uscis", receipts: "uscis", blocks: "uscis",
  bulletin: "bulletin", vb: "bulletin",
  timelines: "timelines", timeline: "timelines", community: "timelines", consulate: "timelines", consulates: "timelines",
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
  if (words.length === 1 && (words[0] === "off" || words[0] === "stop")) return { on: false, parts: current ? [...current] : [] };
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
  perm: "PERM decisions and DOL's queue (perm)",
  pwd: "Wage determinations (pwd)",
  lca: "H-1B and other LCAs (lca)",
  seasonal: "H-2A, H-2B and CW-1 (seasonal)",
  uscis: "USCIS decisions in our sample: I-485, I-140, I-765, I-131 (uscis)",
  bulletin: "A new visa bulletin (bulletin)",
  timelines: "Green card timelines and consulate reports people shared (timelines)",
};

/** The bot's answer to /daily: what the chat will get, and how to change it. */
export function dailyReply(on: boolean, parts: readonly DailyPart[]): string {
  if (!on) return "The evening message is off. Send /daily to turn it back on. /today still sends the figures so far today.";
  const list = DAILY_PARTS.map((p) => `${parts.includes(p) ? "On" : "Off"}: ${DAILY_PART_NAMES[p]}`).join("\n");
  return (
    "Each evening you'll get the day's figures:\n" +
    list +
    "\n\nChange it with /daily +lca or /daily -pwd, /daily only uscis perm, /daily all or /daily defaults. /daily off stops it." +
    "\n\n/today (or /daily now) sends the figures so far today, and /today uscis perm just those parts. Neither changes what you get each evening."
  );
}

/** /today's answer when the figures couldn't be read: never half a message. */
export const DAILY_NOW_UNREAD_REPLY = "The figures couldn't be read just now; try again in a few minutes.";

/** /today's answer once the day's pool for it is spent. */
export const DAILY_NOW_PAUSED_REPLY = "Figures on request are paused for today. Try again tomorrow.";

/** /today's answer past the chat's hourly share: when it can ask again. */
export function dailyNowLimitReply(limit: number, resetInMs: number): string {
  const minutes = Math.max(1, Math.ceil(resetInMs / 60_000));
  return `You've asked for the figures ${limit} times in the last hour. You can ask again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

/** /today's answer when nothing in the parts asked for has come in yet today. */
export function dailyNowNothingReply(parts: readonly string[]): string {
  const names = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : (parts[0] ?? "those parts");
  return `Nothing so far today for ${names}. Ask again later, or try /today all.`;
}
