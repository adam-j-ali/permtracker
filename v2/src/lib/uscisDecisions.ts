/**
 * USCIS decisions by day (/uscis-decisions): every case our sample saw USCIS approve, deny or send an evidence request,
 * on the day USCIS's own notice gives (the sample's sighting day when it gives none), by form, service center and the
 * month its receipt was issued. The rows come from the sample's moves
 * (uscis_sample_events, src/lib/db/uscisDecisions.ts); this module reads the page's address, filters, counts and pages
 * them. Pure, so the page and its tests share it.
 *
 * A receipt number is shown as its block and four stars ("IOE091234****"): its block page has the rest. The full
 * numbers are listed only on the block pages, which are kept out of search engines.
 */
import { MONTH_NAMES, weekdayName } from "@convex/lib/months";
import { federalHolidayName } from "@convex/lib/perm/dates/holidays";
import { receiptBlock } from "@convex/lib/receiptBlocks";
import { dayFromNumber, dayNumber, daysBetween } from "@convex/lib/time";

/** The moves that are a decision, or a step toward one the reader acts on: an evidence request. */
export const DECISION_GROUPS = ["approved", "denied", "rfe", "withdrawn", "closed", "revoked", "rejected"] as const;
export type DecisionGroup = (typeof DECISION_GROUPS)[number];

/**
 * A decision is a move INTO its group. A later notice inside the same group ("Card Was Mailed To Me" after "Case Was
 * Approved") is no new decision: on Dec 5 2026 such moves were 3,325 of the 8,063 the page first counted as approved.
 */
export function isDecisionMove(from: string | null, to: string): boolean {
  return !from || from !== to;
}

/** Rows a page shows, the first the default. */
export const DECISIONS_PER = [25, 50, 100] as const;

export const DECISIONS_PATH = "/uscis-decisions";

/** One move as the database gives it. */
export interface DecisionRow {
  receipt: string;
  grp: string;
  status: string;
  form: string | null;
}

/** A row as the page shows it: never the whole receipt number. */
export interface ShownDecision {
  shown: string;
  block: string | null;
  grp: string;
  status: string;
  form: string | null;
  /** The days the block's cases were received (online blocks); null for a paper number. */
  receivedFrom: string | null;
  receivedTo: string | null;
}

/** What the address asks for, read and checked. */
export interface DecisionsAsk {
  day: string;
  group: DecisionGroup | "all";
  form: string | null;
  center: string | null;
  month: string | null;
  page: number;
  per: number;
}

type Spans = Readonly<Record<string, { _received_from?: unknown; _received_to?: unknown }>>;

export function maskReceipt(receipt: string): string {
  return `${receipt.slice(0, 9)}****`;
}

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] ?? "" : v ?? "").trim();

/** The page's address read: an unknown day, group, form or center is the default, never an error. */
export function readDecisionsAsk(q: Readonly<Record<string, string | string[] | undefined>>, days: readonly string[]): DecisionsAsk {
  const day = days.includes(one(q.day)) ? one(q.day) : days[0] ?? "";
  const g = one(q.group).toLowerCase();
  const group = g === "all" || (DECISION_GROUPS as readonly string[]).includes(g) ? (g as DecisionGroup | "all") : "approved";
  const f = one(q.form).toUpperCase();
  const form = /^(?:I|N|G)-\d{2,4}[A-Z]?$/.test(f) ? f : null;
  const c = one(q.center).toUpperCase();
  const center = /^[A-Z]{3}$/.test(c) ? c : null;
  const m = one(q.month);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : null;
  const per = DECISIONS_PER.find((n) => String(n) === one(q.per)) ?? DECISIONS_PER[0];
  const p = Number.parseInt(one(q.page), 10);
  return { day, group, form, center, month, page: Number.isFinite(p) && p > 0 ? p : 1, per };
}

const spanOf = (spans: Spans, block: string | null): [string, string] | null => {
  const s = block ? spans[block] : undefined;
  const from = s?._received_from;
  const to = s?._received_to;
  return typeof from === "string" && typeof to === "string" ? [from, to] : null;
};

const inMonth = (span: [string, string] | null, month: string) => !!span && span[0] <= `${month}-31` && span[1] >= `${month}-01`;

type Filter = "group" | "form" | "center" | "month";

function keeps(r: DecisionRow, ask: DecisionsAsk, spans: Spans, skip?: Filter): boolean {
  if (skip !== "group" && ask.group !== "all" && r.grp !== ask.group) return false;
  if (skip !== "form" && ask.form && r.form !== ask.form) return false;
  if (skip !== "center" && ask.center && r.receipt.slice(0, 3) !== ask.center) return false;
  if (skip !== "month" && ask.month && !inMonth(spanOf(spans, receiptBlock(r.receipt)), ask.month)) return false;
  return true;
}

const tally = (rows: readonly DecisionRow[], key: (r: DecisionRow) => string | null): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const r of rows) {
    const k = key(r);
    if (k) out[k] = (out[k] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
};

/**
 * The day's rows the address picks, a page of them as shown, and each filter's choices counted with the other filters
 * applied (so a choice's count is what picking it lists). Rows in receipt order, so a block's cases sit together.
 */
export function pickDecisions(rows: readonly DecisionRow[], ask: DecisionsAsk, spans: Spans) {
  const picked = rows.filter((r) => keeps(r, ask, spans)).sort((a, b) => (a.receipt < b.receipt ? -1 : a.receipt > b.receipt ? 1 : 0));
  const pages = Math.max(1, Math.ceil(picked.length / ask.per));
  const page = Math.min(ask.page, pages);
  const shown: ShownDecision[] = picked.slice((page - 1) * ask.per, page * ask.per).map((r) => {
    const block = receiptBlock(r.receipt);
    const span = spanOf(spans, block);
    return { shown: maskReceipt(r.receipt), block, grp: r.grp, status: r.status, form: r.form, receivedFrom: span?.[0] ?? null, receivedTo: span?.[1] ?? null };
  });
  const without = (skip: Filter) => rows.filter((r) => keeps(r, ask, spans, skip));
  const monthsOf = (r: DecisionRow) => spanOf(spans, receiptBlock(r.receipt))?.[0].slice(0, 7) ?? null;
  return {
    total: picked.length,
    page,
    pages,
    rows: shown,
    counts: {
      group: tally(without("group"), (r) => r.grp),
      all: without("group").length,
      form: tally(without("form"), (r) => r.form),
      center: tally(without("center"), (r) => r.receipt.slice(0, 3)),
      month: tally(without("month"), monthsOf),
    },
  };
}

/** The page's address with `change` applied: only what differs from the defaults, and a new filter at page 1. */
export function decisionsHref(ask: DecisionsAsk, change: Partial<DecisionsAsk>, days: readonly string[]): string {
  const next = { ...ask, ...change };
  if (!("page" in change)) next.page = 1;
  const p = new URLSearchParams();
  if (next.day && next.day !== days[0]) p.set("day", next.day);
  if (next.group !== "approved") p.set("group", next.group);
  if (next.form) p.set("form", next.form);
  if (next.center) p.set("center", next.center);
  if (next.month) p.set("month", next.month);
  if (next.per !== DECISIONS_PER[0]) p.set("per", String(next.per));
  if (next.page > 1) p.set("page", String(next.page));
  const s = p.toString();
  return s ? `${DECISIONS_PATH}?${s}` : DECISIONS_PATH;
}

/**
 * The choices other than the month as hidden fields, for the form that picks any receipt month (the chips show the six
 * busiest): read from the address decisionsHref writes, so the form and the links never disagree. Page 1, as any new
 * filter.
 */
export function decisionsFormFields(ask: DecisionsAsk, days: readonly string[]): [string, string][] {
  const query = decisionsHref(ask, { month: null }, days).split("?")[1] ?? "";
  return [...new URLSearchParams(query)];
}

/** Every receipt month with a decision, newest first. */
export function monthsNewestFirst(counts: Record<string, number>): string[] {
  return Object.keys(counts).sort((a, b) => b.localeCompare(a));
}

/** A run of days between two listed days with no decision dated on them, and how it reads. */
export interface QuietRun {
  days: string[];
  words: string;
}

/**
 * A day's count grows for about two days after it, as the sample comes round to its cases (src/lib/db/uscisDecisions.ts),
 * so a day closer to today than this may still fill and is never called empty.
 */
const SETTLED_DAYS = 3;

/** "December 5", from an ISO day. */
const monthAndDay = (iso: string) => `${MONTH_NAMES[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;

/**
 * The days between the newest and oldest listed days that had no decision, newest first. The day picker lists only
 * days with a decision, so without this a weekend or a federal holiday between two days would vanish without a word.
 * A Saturday and the Sunday after it read as one weekend; a federal holiday reads by its name; any other day by its
 * date alone, with no reason given, since the sample can't say why a weekday had none.
 */
export function quietDays(days: readonly string[], today: string): QuietRun[] {
  if (days.length < 2) return [];
  const listed = new Set(days);
  const sorted = [...listed].sort();
  const first = dayNumber(sorted[0]!);
  const last = dayNumber(sorted[sorted.length - 1]!);
  const quiet: string[] = [];
  for (let n = last - 1; n > first; n--) {
    const day = dayFromNumber(n);
    if (!listed.has(day) && daysBetween(day, today) >= SETTLED_DAYS) quiet.push(day);
  }
  const runs: QuietRun[] = [];
  for (let i = 0; i < quiet.length; i++) {
    const day = quiet[i]!;
    const weekday = weekdayName(day);
    const saturday = quiet[i + 1];
    if (weekday === "Sunday" && saturday && daysBetween(saturday, day) === 1) {
      runs.push({ days: [saturday, day], words: weekendWords(saturday, day) });
      i += 1;
      continue;
    }
    const holiday = federalHolidayName(day);
    const why = holiday ?? (weekday === "Saturday" || weekday === "Sunday" ? `a ${weekday}` : null);
    runs.push({ days: [day], words: why ? `${monthAndDay(day)} (${why})` : monthAndDay(day) });
  }
  return runs;
}

/** "the weekend of December 5 and 6", or across two months "the weekend of October 31 and November 1". */
function weekendWords(saturday: string, sunday: string): string {
  const sameMonth = saturday.slice(0, 7) === sunday.slice(0, 7);
  return `the weekend of ${monthAndDay(saturday)} and ${sameMonth ? Number(sunday.slice(8, 10)) : monthAndDay(sunday)}`;
}

/** The quiet days as one sentence under the day picker, or null when there are none. */
export function quietDaysSentence(runs: readonly QuietRun[]): string | null {
  if (!runs.length) return null;
  const words = runs.map((r) => r.words);
  const list = words.length === 1 ? words[0]! : `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`;
  return `No decision in the sample was dated ${list}.`;
}
