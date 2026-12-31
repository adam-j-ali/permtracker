/**
 * The Telegram bot's day message: /today at once and /daily each evening. Every part a chat can switch on or off, in
 * the order of the road to a green card, worded here on the site from the same readings the pages print (the change
 * feed's day for each DOL program, our check of DOL's queue, the USCIS sample's decisions, the newest bulletin, the
 * policy feed) and delivered by Convex (convex/telegramDaily.ts reads /api/telegram-daily). The green card timelines
 * part is counted in Convex, where the timelines are kept.
 *
 * Every wait is measured from the day's own decisions (the middle filing day of the cases decided), never DOL's posted
 * average: that's what the cases decided today actually waited. DOL's posted figure is used only when nothing was
 * decided to measure.
 *
 * Plain module: the unit project tests it, and the route and Convex's copy of the part names read it.
 */

import { daysBetween } from "@convex/lib/time";
import { longDate, monthYear } from "@convex/lib/months";
import { DAILY_PART_TITLES, type DailyPart, type DailyPartWords } from "@convex/lib/telegramDailyParts";
import { SITE_URL } from "@/lib/constants/site";
import { isLcaWorkday } from "@/lib/perm";
import { closedLine } from "@/lib/todaySoFar";
import type { DecisionRow } from "@/lib/uscisDecisions";
import { IV_CATEGORIES, IV_CATEGORY_LABEL, type SchedulingMoves } from "@/lib/consular/scheduling";
import { nvcAnswer, type NvcReadingLike } from "@/lib/telegramLookup";

export { DAILY_DEFAULTS, DAILY_PARTS, parseDailyArgs, type DailyArgs, type DailyPart } from "@convex/lib/telegramDailyParts";

/** A program's day, as the change feed's day summary counts it (summariseDay). */
export interface DayCounts {
  certified: number;
  denied: number;
  withdrawn: number;
  /** Certifications by filing month (YYYY-MM). */
  certifiedByMonth?: { month: string; n: number }[];
  /** The middle filing day of the day's certifications. */
  certifiedMedian?: string | null;
}

/** The day's PERM letters and appeals, by DOL's own status words. */
export interface PermSteps {
  rfi: number;
  audit: number;
  supervised: number;
  onHold: number;
  appeals: number;
}

export interface DailyInputs {
  /** The Eastern day, YYYY-MM-DD. */
  day: string;
  perm: DayCounts | null;
  pwd: DayCounts | null;
  lca: DayCounts | null;
  seasonal: DayCounts | null;
  permSteps?: PermSteps | null;
  /** Where DOL's PERM queue is now: the filing month, and whose reading ("our check of December 8, 2026"). */
  permFront?: { month: string; by: string } | null;
  /** DOL's own wage-request line, for a day with no determination to measure. */
  pwdQueue: string | null;
  /** DOL's own PERM line; kept for a site older than permFront, unused when permFront is read. */
  permQueue?: string | null;
  /** The USCIS sample's decisions dated `uscisDay`, the newest working day that's fully counted. */
  uscis: DecisionRow[] | null;
  /**
   * The day each once-a-day part's counts are for, when it isn't `day` (Dec 8 2026): DOL's LCA and H-2 decisions are
   * checked once, before 7 AM, so they count to the DOL day before, and a USCIS day is whole once its cases have been checked again.
   * The part names that day and says when today's come, never "none today" for a day that can't be read yet.
   */
  lcaDay?: string | null;
  seasonalDay?: string | null;
  uscisDay?: string | null;
  /** The day's USCIS approvals by the month their block was received (YYYY-MM). */
  uscisReceived?: Record<string, number> | null;
  /** The newest visa bulletin's month, YYYY-MM. */
  bulletinMonth: string | null;
  /** New in the policy feed today: its kind, its title and our page for it. */
  policy?: { type: string; title: string; url: string }[] | null;
  /** State's weekly NVC Timeframes readings, newest first; null when they couldn't be read. */
  nvc: readonly NvcReadingLike[] | null;
  /** Consulates' moves at State's newest update; null before two are held or when they couldn't be read. */
  consulate: SchedulingMoves | null;
  /** The employers with the most PERM certifications today, names as the site prints them. */
  employers?: { name: string; url: string; n: number }[] | null;
}

/** A part as the site sends it: the words (DailyPartWords), plus a plain copy for a bot older than the words. */
export interface DailyPartText extends DailyPartWords {
  text: string;
  url: string;
  /** For a part sent only when it changes (the bulletin): what it is now, so the evening tells each chat once. */
  key?: string;
}

const n = (x: number) => x.toLocaleString("en-US");
const decided = (c: DayCounts) => c.certified + c.denied + c.withdrawn;
const plural = (k: number, one: string, many = `${one}s`) => `${n(k)} ${k === 1 ? one : many}`;

/** "32 certified, 4 denied, 1 withdrawn", or "all certified": the outcomes a day had, nothing that didn't happen. */
function outcomes(c: DayCounts, certifiedWord = "certified"): string {
  const parts = [c.certified ? `${n(c.certified)} ${certifiedWord}` : null, c.denied ? `${n(c.denied)} denied` : null, c.withdrawn ? `${n(c.withdrawn)} withdrawn` : null];
  const shown = parts.filter((x): x is string => x !== null);
  if (shown.length === 1 && c.certified) return `all ${certifiedWord}`;
  return shown.join(", ");
}

/**
 * The two busiest filing months of the day's certifications, and how many came from the rest: "Most were filed in
 * April 2026 (21) and March 2026 (9)", or "All were filed in April 2026" when every certification carries that month.
 */
function monthsLine(c: DayCounts, most: string, all: string): string | null {
  const months = [...(c.certifiedByMonth ?? [])].sort((a, b) => b.n - a.n || (a.month < b.month ? 1 : -1));
  if (months.length === 0) return null;
  if (months.length === 1) return `${months[0]!.n === c.certified ? all : most} ${monthYear(months[0]!.month) ?? months[0]!.month}.`;
  const top = months.slice(0, 2).map((m) => `${monthYear(m.month) ?? m.month} (${n(m.n)})`);
  const rest = months.slice(2).reduce((a, m) => a + m.n, 0);
  return `${most} ${top.join(" and ")}${rest ? `, and ${n(rest)} from other months` : ""}.`;
}

/** The measured wait: days from the middle filing day of today's certifications to today. */
function waitLine(c: DayCounts, day: string, from: string, who: string): string | null {
  if (!c.certifiedMedian) return null;
  const days = daysBetween(c.certifiedMedian, day);
  return days >= 0 ? `${who} typically waited ${plural(days, "day")} from ${from}.` : null;
}

function part(p: DailyPart, lines: string[], links: { label: string; url: string }[], extra: Partial<DailyPartText> = {}): DailyPartText {
  const title = DAILY_PART_TITLES[p];
  return { part: p, title, lines, links, text: `${title}: ${lines.join(" ")}`, url: links[0]?.url ?? SITE_URL, ...extra };
}

const PERM_STEPS: [keyof PermSteps, (k: number) => string][] = [
  ["rfi", (k) => plural(k, "RFI")],
  ["audit", (k) => plural(k, "audit letter")],
  ["supervised", (k) => `${plural(k, "case")} into supervised recruitment`],
  ["onHold", (k) => `${plural(k, "case")} put on hold`],
  ["appeals", (k) => plural(k, "appeal", "appeals") + " (reconsideration, review or BALCA)"],
];

/** "DOL is closed today, Saturday.", in place of a count of none on a day nobody was at work. */
const closedToday = (day: string, works?: (iso: string) => boolean) => closedLine(day, 0, Date.parse(`${day}T17:00:00Z`), works);

function permPart(i: DailyInputs): DailyPartText | null {
  if (!i.perm) return null;
  const p = i.perm;
  const lines: string[] = [];
  const total = decided(p);
  if (total > 0) {
    lines.push(`DOL decided ${plural(total, "case")} today: ${outcomes(p)}.`);
    const months = p.certified === total ? monthsLine(p, "Most were filed in", "All were filed in") : monthsLine(p, "Most certified were filed in", "All certified were filed in");
    if (months) lines.push(months);
    const wait = waitLine(p, i.day, "filing", p.certified === total ? "They" : "The certified cases");
    if (wait) lines.push(wait);
  } else lines.push(closedToday(i.day) ?? "No PERM decisions yet today.");
  const steps = i.permSteps ? PERM_STEPS.filter(([k]) => i.permSteps![k] > 0).map(([k, word]) => word(i.permSteps![k])) : [];
  if (steps.length) lines.push(`Also today: ${steps.join(", ")}.`);
  if (i.permFront) lines.push(`DOL is now deciding cases filed in ${i.permFront.month}, by ${i.permFront.by}.`);
  else if (total === 0 && i.permQueue) lines.push(i.permQueue);
  return part("perm", lines, [
    { label: "Today's PERM decisions", url: `${SITE_URL}/perm-updates/${i.day}` },
    { label: "Check a case", url: `${SITE_URL}/perm-case-status` },
  ], { empty: total === 0 && steps.length === 0 });
}

function pwdPart(i: DailyInputs): DailyPartText | null {
  if (!i.pwd) return null;
  const c = i.pwd;
  const lines: string[] = [];
  if (c.certified > 0) {
    lines.push(`DOL issued ${plural(c.certified, "wage determination")} today.`);
    const months = monthsLine(c, "Most were for requests filed in", "All were for requests filed in");
    if (months) lines.push(months);
    const wait = waitLine(c, i.day, "the request", "They");
    if (wait) lines.push(wait);
  } else {
    lines.push(closedToday(i.day) ?? "No wage determinations yet today.");
    if (i.pwdQueue) lines.push(i.pwdQueue);
  }
  return part("pwd", lines, [{ label: "Wage requests", url: `${SITE_URL}/pwd-cases` }], { empty: c.certified === 0 });
}

/** "Sunday, December 6": a day the message names instead of "today". */
function dayWords(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
}

/** A part's counts are for another day than the message's. */
const otherDay = (on: string | null | undefined, day: string): on is string => !!on && on !== day;

const COMES_TOMORROW = "Today's come tomorrow.";

function lcaLike(
  which: "lca" | "seasonal",
  c: DayCounts | null,
  day: string,
  on: string | null | undefined,
  url: string,
  label: string,
): DailyPartText | null {
  if (!c) return null;
  const total = decided(c);
  const lines: string[] = [];
  const earlier = otherDay(on, day);
  const counted = earlier ? on : day;
  if (total > 0) {
    lines.push(
      earlier
        ? `${dayWords(on)}: ${plural(total, "application")} decided: ${outcomes(c)}.`
        : `${plural(total, "application")} decided today: ${outcomes(c)}.`,
    );
    const wait = waitLine(c, counted, "filing", c.certified === total ? "They" : "The certified ones");
    if (wait) lines.push(wait);
  } else if (earlier) lines.push(`None decided on ${dayWords(on)}.`);
  else lines.push(closedToday(day, which === "lca" ? isLcaWorkday : undefined) ?? "None decided yet today.");
  if (earlier) lines.push(COMES_TOMORROW);
  return part(which, lines, [{ label, url }], { empty: total === 0 });
}

/** The USCIS outcomes, in the order a reader looks for them. */
const USCIS_OUTCOMES: [string, (k: number) => string][] = [
  ["approved", (k) => `${n(k)} approved`],
  ["rfe", (k) => plural(k, "evidence request")],
  ["denied", (k) => `${n(k)} denied`],
  ["withdrawn", (k) => `${n(k)} withdrawn`],
  ["closed", (k) => `${n(k)} closed`],
  ["revoked", (k) => `${n(k)} revoked`],
  ["rejected", (k) => `${n(k)} rejected`],
];

function uscisPart(i: DailyInputs): DailyPartText | null {
  if (!i.uscis) return null;
  const rows = i.uscis;
  const lines: string[] = [];
  if (rows.length > 0) {
    const by = (g: string) => rows.filter((r) => r.grp === g).length;
    const said = USCIS_OUTCOMES.filter(([g]) => by(g) > 0).map(([g, word]) => word(by(g)));
    lines.push(`${plural(rows.length, "decision")} dated ${otherDay(i.uscisDay, i.day) ? dayWords(i.uscisDay) : "today"}: ${said.join(", ")}.`);
    const forms = new Map<string, number>();
    for (const r of rows) if (r.grp === "approved" && r.form) forms.set(r.form, (forms.get(r.form) ?? 0) + 1);
    const top = [...forms.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5);
    if (top.length) lines.push(`Approved by form: ${top.map(([f, k]) => `${f} ${n(k)}`).join(", ")}.`);
    const received = Object.entries(i.uscisReceived ?? {}).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1));
    if (received.length) {
      const named = received.slice(0, 2).map(([m, k]) => `${monthYear(m) ?? m} (${n(k)})`);
      lines.push(`Most approvals were received in ${named.join(" and ")}.`);
    }
  } else lines.push("No decisions dated today yet on the receipts we check.");
  if (otherDay(i.uscisDay, i.day)) lines.push("Later days are still filling in.");
  return part("uscis", lines, [
    { label: "USCIS decisions by day", url: `${SITE_URL}/uscis-decisions` },
    { label: "Receipt blocks", url: `${SITE_URL}/uscis-receipt-blocks` },
  ], { empty: rows.length === 0 });
}

function bulletinPart(i: DailyInputs): DailyPartText | null {
  const month = monthYear(i.bulletinMonth);
  if (!i.bulletinMonth || !month) return null;
  return part("bulletin", [`The ${month} bulletin is out.`], [{ label: "Its cutoffs", url: `${SITE_URL}/visa-bulletin` }], { key: i.bulletinMonth });
}

/** NVC's newest reading, worded as /nvc words it; nothing moved since the week before leaves it out of the evening. */
function nvcPart(i: DailyInputs): DailyPartText | null {
  const [now, before] = i.nvc ?? [];
  if (!now) return null;
  const moved =
    !!before &&
    (now.createdThrough !== before.createdThrough || now.reviewedThrough !== before.reviewedThrough || now.inquiriesThrough !== before.inquiriesThrough);
  const answer = nvcAnswer(now);
  return part("nvc", answer.lines, [{ label: answer.link.label, url: `${SITE_URL}${answer.link.path}` }], { key: now.asOf, empty: !moved });
}

/** Where consulates' scheduling moved at State's newest update. */
function consulatePart(i: DailyInputs): DailyPartText | null {
  const m = i.consulate;
  if (!m) return null;
  const lines = IV_CATEGORIES.flatMap((c) => {
    const { forward, back } = m.moved[c];
    const said = [forward ? `forward at ${plural(forward, "consulate")}` : null, back ? `back at ${plural(back, "consulate")}` : null].filter(Boolean);
    return said.length ? [`${IV_CATEGORY_LABEL[c]} cases moved ${said.join(" and ")}.`] : [];
  });
  const when = longDate(m.asOf) ?? m.asOf;
  return part(
    "consulate",
    [`State's update of ${when}:`, ...(lines.length ? lines : ["No consulate's month moved."])],
    [{ label: "Consulates", url: `${SITE_URL}/consular-posts` }],
    { key: m.asOf, empty: lines.length === 0 },
  );
}

const POLICY_SHOWN = 6;

function policyPart(i: DailyInputs): DailyPartText | null {
  if (!i.policy) return null;
  const items = i.policy;
  if (items.length === 0) {
    return part("policy", ["Nothing new today."], [{ label: "Every change", url: `${SITE_URL}/policy-changes` }], { empty: true });
  }
  const shown = items.slice(0, POLICY_SHOWN);
  const more = items.length - shown.length;
  const links = shown.map((x) => ({ label: `${x.type}: ${x.title.length > 110 ? `${x.title.slice(0, 107).trimEnd()}...` : x.title}`, url: x.url }));
  links.push({ label: more > 0 ? `${n(more)} more, and every change` : "Every change", url: `${SITE_URL}/policy-changes` });
  return part("policy", [`${plural(items.length, "new item")} today:`], links, { linksOnLines: true });
}

function employersPart(i: DailyInputs): DailyPartText | null {
  if (!i.employers) return null;
  if (i.employers.length === 0) {
    return part("employers", ["No PERM certifications yet today."], [{ label: "Sponsors", url: `${SITE_URL}/perm-employers` }], { empty: true });
  }
  const links = i.employers.map((e) => ({ label: `${e.name}: ${n(e.n)}`, url: e.url }));
  return part("employers", ["The most PERM certifications today:"], links, { linksOnLines: true });
}

/** Every part the day's readings support, in the road's order. A reading that failed gives no part (the route names it). */
export function composeDailyParts(i: DailyInputs): DailyPartText[] {
  return [
    pwdPart(i),
    permPart(i),
    lcaLike("lca", i.lca, i.day, i.lcaDay, `${SITE_URL}/lca-cases`, "LCA cases"),
    lcaLike("seasonal", i.seasonal, i.day, i.seasonalDay, `${SITE_URL}/seasonal-cases`, "H-2A, H-2B and CW-1 cases"),
    uscisPart(i),
    bulletinPart(i),
    nvcPart(i),
    consulatePart(i),
    policyPart(i),
    employersPart(i),
  ].filter((p): p is DailyPartText => p !== null);
}

