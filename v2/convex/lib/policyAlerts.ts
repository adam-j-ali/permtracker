/**
 * What a policy alert follows and what its email says (convex/policyAlerts.ts). The kinds a person picks from are four
 * plain groups over the record's own document types (src/lib/policyFeed.ts); a test holds that every type is in one.
 */
import type { FollowNewsProps } from "../../src/emails/FollowNews";
import { upperFirst } from "./format";
import { SITE_URL } from "./links";
import { longDate } from "./months";
import { I485_COUNT_FOLLOW, isNarrowFollow, isTpsFollow, POLICY_GROUPS, tpsFollow, type NarrowFollow, type PolicyGroup } from "./policyGroups";
import { countriesNamedIn, TPS_COUNTRY_CHOICES } from "./tps";

export { DEFAULT_GROUPS, POLICY_GROUPS, type PolicyGroup } from "./policyGroups";

/** Each of the record's document types: its group, and its name in an email. */
const TYPES: Readonly<Record<string, { group: PolicyGroup; name: string }>> = {
  "Rule": { group: "rules", name: "Final rule" },
  "Proposed Rule": { group: "rules", name: "Proposed rule" },
  "Notice": { group: "rules", name: "Federal Register notice" },
  "Presidential Document": { group: "rules", name: "Presidential document" },
  "Presidential action": { group: "rules", name: "White House action" },
  "OFLC announcement": { group: "agencies", name: "OFLC announcement" },
  "USCIS announcement": { group: "agencies", name: "USCIS announcement" },
  "Policy Manual update": { group: "agencies", name: "USCIS Policy Manual update" },
  "Policy memorandum": { group: "agencies", name: "USCIS policy memo" },
  "Form update": { group: "agencies", name: "USCIS form update" },
  "DOL news release": { group: "agencies", name: "DOL news release" },
  "DOL OIG release": { group: "agencies", name: "DOL Inspector General release" },
  "ICE news release": { group: "agencies", name: "ICE news release" },
  "State Department visa news": { group: "agencies", name: "State Department visa news" },
  "Justice Department action": { group: "agencies", name: "Justice Department action" },
  "Embassy notice": { group: "agencies", name: "Embassy notice" },
  "Bill": { group: "bills", name: "Bill" },
  "Court opinion": { group: "courts", name: "Court opinion" },
  "BALCA decision": { group: "courts", name: "BALCA decision" },
  "Court filing": { group: "courts", name: "Court filing" },
};

export const policyGroupOf = (type: string): PolicyGroup | null => TYPES[type]?.group ?? null;

/** A new count of pending I-485s, as the server sends it (scripts/policy_update.py): no kind holds it, only its own follow. */
const I485_COUNT_TYPE = "I-485 inventory";
const COUNT_WORDS = "USCIS counts of pending I-485s";
/** Whether someone follows the counts alone: no kind of policy change, so nothing they read calls it one. */
const countsAlone = (groups: readonly string[]): boolean => groups.length === 1 && groups[0] === I485_COUNT_FOLLOW;

/** Whether one country's TPS can be followed (the Convex setting TPS_FOLLOW_OPEN): off until the live Privacy Policy names it. */
export function tpsFollowOpen(): boolean {
  return process.env.TPS_FOLLOW_OPEN === "on";
}

/** Whether USCIS's I-485 counts can be followed (the Convex setting I485_FOLLOW_OPEN): off until the live Privacy Policy names it. */
export function i485FollowOpen(): boolean {
  return process.env.I485_FOLLOW_OPEN === "on";
}

const offered = (key: PolicyGroup | NarrowFollow): boolean =>
  key === I485_COUNT_FOLLOW ? i485FollowOpen() : isTpsFollow(key) ? tpsFollowOpen() : true;

/** The kinds and narrow follows of a list that we know, in the list's own order, the narrow ones last. */
function known(keys: readonly unknown[]): (PolicyGroup | NarrowFollow)[] {
  return [...POLICY_GROUPS.map((g) => g.key), I485_COUNT_FOLLOW, ...TPS_COUNTRY_CHOICES.map((c) => tpsFollow(c.value))].filter((k): k is PolicyGroup | NarrowFollow =>
    keys.includes(k),
  );
}

/** What was asked for, checked and in the list's own order, the narrow follows last; null when none is one we offer. */
export function cleanGroups(asked: readonly unknown[]): (PolicyGroup | NarrowFollow)[] | null {
  const picked = known(asked).filter(offered);
  return picked.length > 0 ? picked : null;
}

/**
 * What an address follows once `asked` joins what it already does. An address has one follow and several forms: the
 * policy page's kinds replace its kinds and leave its narrow follows alone, whatever their switches say; a narrow
 * follow joins the rest. `asked` has been through cleanGroups.
 */
export function withFollowed(asked: readonly string[], held: readonly string[]): string[] {
  const kinds = asked.filter((k) => !isNarrowFollow(k));
  return known([...(kinds.length > 0 ? kinds : held.filter((k) => !isNarrowFollow(k))), ...asked.filter(isNarrowFollow), ...held.filter(isNarrowFollow)]);
}

/** Whether an item is one these follows hear about: its kind, a new I-485 count, or a TPS notice naming a country they picked. */
export function followsItem(groups: readonly string[], item: { type: string; title: string }): boolean {
  if (item.type === I485_COUNT_TYPE) return groups.includes(I485_COUNT_FOLLOW);
  if (groups.includes(policyGroupOf(item.type) ?? "")) return true;
  const countries = groups.filter(isTpsFollow);
  if (countries.length === 0 || !/temporary protected status|\bTPS\b/i.test(item.title)) return false;
  return countriesNamedIn(item.title).some((c) => countries.includes(tpsFollow(c)));
}

/** Each followed group's own words, in the order a sentence names them. */
export function groupNames(groups: readonly string[]): string[] {
  const countries = TPS_COUNTRY_CHOICES.filter((c) => groups.includes(tpsFollow(c.value))).map((c) => `TPS notices for ${c.label}`);
  return [...POLICY_GROUPS.filter((g) => groups.includes(g.key)).map((g) => g.words), ...(groups.includes(I485_COUNT_FOLLOW) ? [COUNT_WORDS] : []), ...countries];
}

/** "rules and presidential orders, and bills in Congress": what a follow is about, inside a sentence. */
export function groupWords(groups: readonly string[]): string {
  const words = groupNames(groups);
  if (words.length <= 1) return words[0] ?? "policy changes";
  return `${words.slice(0, -1).join(", ")}, and ${words[words.length - 1]}`;
}

const NEW_COUNT = "a new count of pending I-485s";

/** The confirm page's question. */
export const confirmQuestion = (groups: readonly string[]): string =>
  `Get an email when ${countsAlone(groups) ? `USCIS posts ${NEW_COUNT}` : "a policy change is recorded"}?`;

const STOP_LINK = "Every email has a link to stop it.";
const POLICY_PACE = "at most one email a day, only on a day something is recorded, until you stop";

/** What the confirm page and the page after it say will come, and how often. */
export const followLine = (groups: readonly string[]): string =>
  countsAlone(groups)
    ? `We'll send one email for each new count of pending I-485s, until you stop. ${STOP_LINK}`
    : `We'll email you about ${groupWords(groups)}: ${POLICY_PACE}. ${STOP_LINK}`;

/** The alert offered after this one: a count or one country's TPS notices are followed by someone with a case at USCIS. */
export const offeredAfter = (groups: readonly string[]): "posted" | "policy" => (groups.length > 0 && groups.every(isNarrowFollow) ? "posted" : "policy");

interface ConfirmWords {
  subject: string;
  /** What sets off an email, inside a sentence, and the parts of it the reader chose. */
  when: string;
  picks: string[];
  /** How often, at most. */
  promise: string;
  /** In place of the policy confirmation's own title, line and preview. */
  title?: string;
  line?: string;
  preview?: string;
}

/** The confirmation's words for what's followed: a new count is never called a policy change. */
export function confirmWords(groups: readonly string[]): ConfirmWords {
  if (!countsAlone(groups)) {
    return {
      subject: "Confirm your policy change alerts",
      when: `a policy change is recorded: ${groupWords(groups)}`,
      picks: groupNames(groups),
      promise: `${upperFirst(POLICY_PACE)}. ${STOP_LINK}`,
    };
  }
  const title = "Confirm your I-485 count alert";
  return {
    subject: title,
    when: `USCIS posts ${NEW_COUNT}`,
    picks: [NEW_COUNT],
    promise: `One email for each new count, until you stop. ${STOP_LINK}`,
    title,
    line: "One email for each new count.",
    preview: `Confirm and we'll email you when USCIS posts ${NEW_COUNT}.`,
  };
}

// ---- The server's update (POST /policy-update, scripts/policy_update.py) ----

export interface PolicyNewsItem {
  documentNumber: string;
  type: string;
  title: string;
  url: string;
  /** The day it was published, "YYYY-MM-DD". */
  day: string;
}

const MAX_ITEMS = 200;
const text = (x: unknown, max: number): string => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** The items a well-formed update holds, or null. A type no kind covers, or a link that isn't https, is left out. */
export function parsePolicyUpdate(body: unknown): PolicyNewsItem[] | null {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || items.length > MAX_ITEMS) return null;
  return items.flatMap((x) => {
    const r = (x ?? {}) as Record<string, unknown>;
    const item = {
      documentNumber: text(r.documentNumber, 120),
      type: text(r.type, 60),
      title: text(r.title, 300),
      url: text(r.url, 500),
      day: text(r.day, 10),
    };
    const good = item.documentNumber && item.title && (policyGroupOf(item.type) || item.type === I485_COUNT_TYPE) && /^https:\/\//.test(item.url) && /^\d{4}-\d{2}-\d{2}$/.test(item.day);
    return good ? [item] : [];
  });
}

// ---- The email ----

/** What an email says around its items: about new I-485 counts alone, or about policy changes. */
function framing(counts: boolean, many: number) {
  return counts
    ? {
        subject: `USCIS posted ${many === 1 ? "a new count" : `${many} new counts`} of pending I-485s`,
        opening: "USCIS posted what you follow:",
        page: { href: `${SITE_URL}/tools/i485-queue-position`, label: "See how many are ahead of you" },
        note: "USCIS sets no day for these, so we check its page every day.",
      }
    : {
        subject: `${many} new immigration policy changes`,
        opening: many === 1 ? "A policy change you follow was recorded:" : "The policy changes you follow, recorded since our last email:",
        page: { href: `${SITE_URL}/policy-changes`, label: "See every change" },
        note: "The page says what each one means where we've written it.",
      };
}

/** Items one email writes out; the page holds the rest. */
const WRITTEN = 15;
const SUBJECT_MAX = 78;

/** One email for everything recorded in the kinds a person follows since the last one, newest first. */
export function policyNews(
  items: readonly PolicyNewsItem[],
  groups: readonly string[],
  links: { stop: string; prefs: string },
  legalLine: string,
): { subject: string; text: string; mail: FollowNewsProps } {
  // A court can file two opinions in one case on one day: they read as one line, linked to the first.
  const seen = new Set<string>();
  const each = [...items]
    .sort((a, b) => b.day.localeCompare(a.day) || a.title.localeCompare(b.title))
    .filter((i) => {
      const key = `${i.type}|${i.day}|${i.title}`;
      return seen.has(key) ? false : Boolean(seen.add(key));
    });
  const name = (i: PolicyNewsItem) => TYPES[i.type]?.name ?? i.type;
  const only = each.length === 1 ? each[0]! : null;
  const counts = each.every((i) => i.type === I485_COUNT_TYPE);
  const frame = framing(counts, each.length);
  const subject = only && !counts ? `${name(only)}: ${only.title}` : frame.subject;
  const lines = [
    frame.opening,
    "",
    ...each.slice(0, WRITTEN).flatMap((i) => [`${name(i)}, ${longDate(i.day) ?? i.day}`, i.title, i.url, ""]),
    ...(each.length > WRITTEN ? [`${each.length - WRITTEN} more are on the page below.`, ""] : []),
    ...(groups.some(isTpsFollow) ? [`Where each country's TPS stands, and its re-registration window: ${SITE_URL}/tps`] : []),
    `${frame.page.label}: ${frame.page.href}`,
    frame.note,
    "",
    `You follow ${groupWords(groups)}.`,
    `Stop these emails: ${links.stop}`,
    `All your email settings: ${links.prefs}`,
    legalLine,
  ];
  const more = each.length - WRITTEN;
  const mail: FollowNewsProps = {
    preview: subject,
    title: only && !counts ? "A policy change you follow was recorded" : subject,
    line: only ? undefined : "Recorded since our last email.",
    parts: [{ items: each.slice(0, WRITTEN).map((i) => ({ over: `${name(i)}, ${longDate(i.day) ?? i.day}`, title: i.title, href: i.url })) }],
    button: frame.page,
    small: [...(more > 0 ? [`${more} more are on that page.`] : []), frame.note],
    next: groups.some(isTpsFollow) ? [{ href: `${SITE_URL}/tps`, label: "Where each country's TPS stands, and its re-registration window" }] : [],
    why: `You follow ${groupWords(groups)}.`,
    stops: [{ href: links.stop, label: "Stop these emails" }],
    prefsUrl: links.prefs,
  };
  return { subject: subject.length > SUBJECT_MAX ? `${subject.slice(0, SUBJECT_MAX - 1).trimEnd()}…` : subject, text: lines.join("\n"), mail };
}
