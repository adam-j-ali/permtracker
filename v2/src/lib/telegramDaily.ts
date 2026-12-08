/**
 * The Telegram bot's evening message (/daily): the day's figures from every source, each part a chat can switch on or
 * off. The words are made here, on the site, from the same readings the pages print (the change feed's day summary,
 * DOL's queue line, the USCIS sample's decisions, the newest bulletin), and Convex only delivers them
 * (convex/telegramDaily.ts reads them from /api/telegram-daily). The green card timelines part is counted in Convex,
 * where the timelines are kept.
 *
 * Plain module: the unit project tests it, and the route and Convex's copy of the part names read it.
 */

import { monthYear } from "@convex/lib/months";
import { SITE_URL } from "@/lib/constants/site";
import type { DecisionRow } from "@/lib/uscisDecisions";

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

/** A day's moves for one program, as the change feed's day summary counts them. */
export interface DayCounts {
  certified: number;
  denied: number;
  withdrawn: number;
}

export interface DailyInputs {
  /** The Eastern day, YYYY-MM-DD. */
  day: string;
  perm: DayCounts | null;
  pwd: DayCounts | null;
  lca: DayCounts | null;
  seasonal: DayCounts | null;
  /** DOL's PERM queue line (`queueLine`), or null when DOL's figures weren't read. */
  permQueue: string | null;
  /** DOL's wage-request line (`pwdLine`). */
  pwdQueue: string | null;
  /** The USCIS sample's decisions dated today (`getDayDecisions`). */
  uscis: DecisionRow[] | null;
  /** The newest visa bulletin's month, YYYY-MM. */
  bulletinMonth: string | null;
}

export interface DailyPartText {
  part: DailyPart;
  text: string;
  url: string;
  /** For a part sent only when it changes (the bulletin): what it is now, so the sender tells each chat once. */
  key?: string;
}

const n = (x: number) => x.toLocaleString("en-US");
const decided = (c: DayCounts) => c.certified + c.denied + c.withdrawn;

export function composeDailyParts(i: DailyInputs): DailyPartText[] {
  const out: DailyPartText[] = [];
  if (i.perm && decided(i.perm) > 0) {
    const p = i.perm;
    const head = `PERM: DOL decided ${n(decided(p))} cases today: ${n(p.certified)} certified, ${n(p.denied)} denied, ${n(p.withdrawn)} withdrawn.`;
    out.push({ part: "perm", text: i.permQueue ? `${head}\n${i.permQueue}` : head, url: `${SITE_URL}/perm-updates/${i.day}` });
  }
  if (i.pwd && i.pwd.certified > 0) {
    const head = `Wage requests: DOL issued ${n(i.pwd.certified)} wage determinations today.`;
    out.push({ part: "pwd", text: i.pwdQueue ? `${head}\n${i.pwdQueue}` : head, url: `${SITE_URL}/pwd-cases` });
  }
  if (i.lca && decided(i.lca) > 0) {
    out.push({ part: "lca", text: `H-1B and other LCAs: ${n(decided(i.lca))} decided today, ${n(i.lca.certified)} certified.`, url: `${SITE_URL}/lca-cases` });
  }
  if (i.seasonal && decided(i.seasonal) > 0) {
    out.push({
      part: "seasonal",
      text: `H-2A, H-2B and CW-1: ${n(decided(i.seasonal))} decided today, ${n(i.seasonal.certified)} certified.`,
      url: `${SITE_URL}/seasonal-cases`,
    });
  }
  if (i.uscis && i.uscis.length > 0) {
    const approved = i.uscis.filter((r) => r.grp === "approved").length;
    const byForm = new Map<string, number>();
    for (const r of i.uscis) if (r.form) byForm.set(r.form, (byForm.get(r.form) ?? 0) + 1);
    const forms = [...byForm.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([f, c]) => `${f} ${n(c)}`);
    const tail = forms.length ? ` By form: ${forms.join(", ")}.` : "";
    out.push({
      part: "uscis",
      text: `USCIS, in our sample: ${n(i.uscis.length)} decisions dated today, ${n(approved)} approved.${tail}`,
      url: `${SITE_URL}/uscis-decisions`,
    });
  }
  const month = monthYear(i.bulletinMonth);
  if (i.bulletinMonth && month) {
    out.push({ part: "bulletin", text: `Visa bulletin: the ${month} bulletin is out.`, url: `${SITE_URL}/visa-bulletin`, key: i.bulletinMonth });
  }
  return out;
}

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
