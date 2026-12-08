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

export type DailyArgs = { on: boolean; parts: DailyPart[] } | { error: string };

/** The words after /daily: nothing (on, with the chat's parts or the defaults), off, all, defaults, only ..., +x, -x. */
export function parseDailyArgs(text: string, current: readonly DailyPart[] | null): DailyArgs {
  const words = text.trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
  const order = (set: Set<DailyPart>) => DAILY_PARTS.filter((p) => set.has(p));
  if (words.length === 0) return { on: true, parts: current && current.length ? [...current] : [...DAILY_DEFAULTS] };
  if (words.length === 1 && (words[0] === "off" || words[0] === "stop")) return { on: false, parts: current ? [...current] : [] };
  if (words.length === 1 && words[0] === "all") return { on: true, parts: [...DAILY_PARTS] };
  if (words.length === 1 && (words[0] === "defaults" || words[0] === "default")) return { on: true, parts: [...DAILY_DEFAULTS] };
  const only = words[0] === "only";
  const set = new Set<DailyPart>(only ? [] : current ?? DAILY_DEFAULTS);
  for (const w of only ? words.slice(1) : words) {
    const sign = w.startsWith("-") ? "-" : "+";
    const name = w.replace(/^[+-]/, "");
    const part = ALIASES[name];
    if (!part) return { error: `I don't know "${name}". The parts are: ${DAILY_PARTS.join(", ")}.` };
    if (sign === "-" && !only) set.delete(part);
    else set.add(part);
  }
  return { on: true, parts: order(set) };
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
  if (!on) return "The evening message is off. Send /daily to turn it back on.";
  const list = DAILY_PARTS.map((p) => `${parts.includes(p) ? "On" : "Off"}: ${DAILY_PART_NAMES[p]}`).join("\n");
  return (
    "Each evening you'll get the day's figures:\n" +
    list +
    "\n\nChange it with /daily +lca or /daily -pwd, /daily only uscis perm, /daily all or /daily defaults. /daily off stops it."
  );
}
