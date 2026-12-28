import { addDays, format, parseISO } from 'date-fns';

import { PREMIUM_I140_BUSINESS_DAYS, PREMIUM_I140_E13_E21_BUSINESS_DAYS } from '../constants';
import { federalOfficesOpen } from '../dates/closings';
import { validateISODate } from '../dates';
import { longDate } from '../../months';
import { petitionFormOf, type EbCategory } from '../greenCard';
import closed from '../../../../scripts/data/federal_closings.json' with { type: 'json' };

/**
 * The premium processing clock: the site's one rule for it, read by the public pages, the waiting side's road and case
 * page, and the attorney side's case page, deadlines and calendar. scripts/lib_premium_clock.py is its Python half,
 * held to the same answers by scripts/fixtures/premium_clock.json.
 *
 * 8 CFR 106.4 (eCFR as of Dec 10 2026, read Dec 14 2026):
 * - (e): the period in business days: 15 for the I-129 and most I-140 classes, 45 for an I-140 for a multinational
 *   executive or manager (E13) or a national interest waiver (E21), 30 for the I-539 and the I-765. A business day is
 *   one the federal government is open ((e)(22)).
 * - (f)(1): within it USCIS approves, denies, or sends a request for evidence or a notice of intent to deny.
 * - (f)(2): it begins when USCIS receives the I-907 and its fee, or, for the E13 and E21 I-140, the I-539 and the I-765,
 *   when USCIS has every prerequisite for adjudication (biometrics among them).
 * - (f)(3): a request for evidence or a notice of intent to deny stops it, and a new whole period begins the day USCIS
 *   receives the response.
 * - (f)(4): past the period with no such action, USCIS refunds the premium fee and keeps working the case; (f)(5): it
 *   may keep the fee, and say nothing, when it opens a fraud investigation.
 * USCIS, "How Do I Request Premium Processing?" (last reviewed Nov 10 2026) says the same, and to call 866-315-5718 about
 * a filed I-907.
 *
 * Business days leave out weekends, federal holidays and the whole days an executive order closed the government
 * (scripts/data/federal_closings.json, isPremiumBusinessDay). A day federal offices close for weather doesn't count
 * either, and no calculator can know one in advance: every page says so. PERM's own counts are addBusinessDays, which
 * keeps those closing days.
 *
 * DHS proposed on Dec 15 2026 (Federal Register 2026-25482) a 30-day period for EB-1A and EB-1B (E11, E12), a
 * biometrics or interview notice as another stop, and more cases where USCIS keeps the fee. That's a proposal: today's
 * rule drives the clock until a final rule takes effect.
 */
export const I140_PREMIUM_BUSINESS_DAYS = {
  standard: PREMIUM_I140_BUSINESS_DAYS,
  e13OrNiw: PREMIUM_I140_E13_E21_BUSINESS_DAYS,
} as const;

export type I140PremiumClass = keyof typeof I140_PREMIUM_BUSINESS_DAYS;

/** 8 CFR 106.4(e): each form's period in business days (an I-140's class can lengthen it, premiumBusinessDays). */
export const PREMIUM_BUSINESS_DAYS = {
  'I-129': 15,
  'I-140': PREMIUM_I140_BUSINESS_DAYS,
  'I-539': 30,
  'I-765': 30,
} as const;

export type PremiumForm = keyof typeof PREMIUM_BUSINESS_DAYS;

export const PREMIUM_FORMS = Object.keys(PREMIUM_BUSINESS_DAYS) as PremiumForm[];

export function isPremiumForm(form: string | null | undefined): form is PremiumForm {
  return typeof form === 'string' && form in PREMIUM_BUSINESS_DAYS;
}

/** 106.4(f)(2)(ii): these forms' period waits for every prerequisite, so the I-907's day doesn't start it. */
export const PREMIUM_FROM_PREREQUISITES: ReadonlySet<PremiumForm> = new Set<PremiumForm>(['I-539', 'I-765']);

/** The period for a form, an I-140 by its class. */
export function premiumBusinessDays(form: PremiumForm, i140Class: I140PremiumClass = 'standard'): number {
  return form === 'I-140' ? I140_PREMIUM_BUSINESS_DAYS[i140Class] : PREMIUM_BUSINESS_DAYS[form];
}

/**
 * An I-140's class from its category: EB-1C (E13) and a national interest waiver (E21) wait 45 business days, every
 * other class 15. A case naming neither subclass reads as the standard one.
 */
export function i140PremiumClassOf(c: { ebCategory?: string | null; i140Category?: string | null }): I140PremiumClass {
  return c.ebCategory === 'EB-1C' || c.ebCategory === 'EB-2-NIW' || c.i140Category === 'EB-2-NIW' ? 'e13OrNiw' : 'standard';
}

/** A day the premium clock counts: 8 CFR 106.4(e)(22) leaves out weekends, federal holidays and days the government is closed. */
export function isPremiumBusinessDay(day: string): boolean {
  return federalOfficesOpen(day);
}

/** The newest closing in a reader's words, for every place that says what a business day is. */
export const CLOSED_BY_ORDER_LINE = (() => {
  const { order } = closed.closings[closed.closings.length - 1]!;
  const days = closed.closings.filter((c) => c.order === order).map((c) => longDate(c.day));
  return `Under Executive Order ${order}, ${days.join(' and ')} ${days.length === 1 ? "doesn't" : "don't"} count either.`;
})();

/** The last business day of the period that began on `receivedOn` (the I-907, or the answer to an RFE or NOID). */
export function premiumActionDeadline(receivedOn: string, cls: I140PremiumClass): string {
  validateISODate(receivedOn, 'receivedOn');
  return premiumDeadline(receivedOn, I140_PREMIUM_BUSINESS_DAYS[cls]);
}

/** The last business day of a period of `days` business days that began on `start`. */
export function premiumDeadline(start: string, days: number): string {
  validateISODate(start, 'start');
  let day = start;
  for (let left = days; left > 0; ) {
    day = nextDay(day);
    if (isPremiumBusinessDay(day)) left--;
  }
  return day;
}

/** Business days after `today`, up to and including `deadline` (0 on the last day and after it). */
export function businessDaysLeft(today: string, deadline: string): number {
  let n = 0;
  for (let d = nextDay(today); d <= deadline; d = nextDay(d)) if (isPremiumBusinessDay(d)) n++;
  return n;
}

function nextDay(day: string): string {
  return format(addDays(parseISO(day), 1), 'yyyy-MM-dd');
}

/**
 * What happened to a premium case, each on its day: `start` the period began (the I-907, or every prerequisite in);
 * `stop` USCIS asked for evidence or sent a notice of intent to deny; `restart` USCIS received the answer, so a new
 * period began; `decided` an approval or a denial; `refund` USCIS said it refunds the premium fee.
 */
export type PremiumEventKind = 'start' | 'stop' | 'restart' | 'decided' | 'refund';

export interface PremiumEvent {
  kind: PremiumEventKind;
  on: string;
}

/**
 * Where a premium clock stands on `today`:
 * - `none`: nothing starts it yet (premium not asked for, or no day known);
 * - `running`: a period is counting toward `deadline`;
 * - `stopped`: USCIS asked for evidence and waits for the answer (no clock runs);
 * - `owed`: the period's last day passed with no action, so USCIS owes the premium fee back (106.4(f)(4));
 * - `refunded`: USCIS said it refunds the fee;
 * - `decided`: approved or denied.
 * `late` is true when any period ran out before USCIS acted, so the fee was owed back even if the case moved on since.
 */
export interface PremiumClockState {
  phase: 'none' | 'running' | 'stopped' | 'owed' | 'refunded' | 'decided';
  days: number;
  /** The current (or last) period's first day and last day. */
  periodStart: string | null;
  deadline: string | null;
  /** Business days left after today, while `running`. */
  daysLeft: number | null;
  /** How many new periods began after an answer. */
  restarts: number;
  /** The day USCIS last stopped the clock for evidence. */
  stoppedOn: string | null;
  late: boolean;
  /** The last day of the newest period that ran out before USCIS acted: never a later period's, which it may have met. */
  missed: string | null;
  /** The day that period began. */
  missedStart: string | null;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: string | null | undefined): string | null => (v && ISO.test(v) ? v : null);

/** The case fields the I-140's clock reads. */
export interface PremiumI140Dates {
  i140PremiumProcessing?: boolean | null;
  /** Premium asked for after filing: the day USCIS received the I-907. */
  i140I907ReceivedDate?: string | null;
  i140ReceiptDate?: string | null;
  i140FilingDate?: string | null;
  i140ApprovalDate?: string | null;
  i140DenialDate?: string | null;
  ebCategory?: string | null;
  i140Category?: string | null;
  rfeEntries?: readonly { receivedDate: string; responseSubmittedDate?: string | null; form?: string | null }[] | null;
}

/**
 * Whether the case's petition counts as premium: marked so, and an I-140. 8 CFR 106.4(c) and (e) (eCFR as of Dec 1 2026)
 * list INA 203(b)(1), (2) and (3) and no paragraph for 203(b)(4) or (5), and USCIS's I-907 page (updated Dec 1 2026) names
 * the I-129, I-140, I-765 and I-539: an EB-4's I-360 and an EB-5's I-526 or I-526E can't have it. A mark saved on one of
 * those is kept and never counted. Everything that dates, shows or asks by premium reads this, never the field alone.
 */
export function i140PremiumCounts(c: { i140PremiumProcessing?: unknown; ebCategory?: unknown }): boolean {
  return c.i140PremiumProcessing === true && petitionFormOf({ ebCategory: c.ebCategory as EbCategory | undefined }) === 'I-140';
}

/**
 * A premium I-140's events from the case's own dates: its period from the day USCIS received the I-907 when premium
 * was asked for after filing (106.4(f)(2)), else from the receipt date (the filing day when there's none), each request
 * for evidence on the I-140 a stop and the day the answer went back a restart, and the approval or denial. Every place
 * that shows the clock says which day it counts from.
 *
 * A request for evidence from before the I-907 was regular processing's: answered by then, it never touches this clock;
 * still waiting for its answer, it holds the clock from its first day until the answer goes back (106.4(f)(3)).
 */
export function premiumEventsFromCase(c: PremiumI140Dates): PremiumEvent[] {
  if (!i140PremiumCounts(c)) return [];
  return premiumEvents(
    day(c.i140I907ReceivedDate) ?? day(c.i140ReceiptDate) ?? day(c.i140FilingDate),
    premiumRequestsOn((c.rfeEntries ?? []).filter((r) => (r.form ?? 'I-140') === 'I-140')),
    day(c.i140ApprovalDate) ?? day(c.i140DenialDate),
  );
}

/** One request for evidence as a clock reads it: the day USCIS asked and the day the answer went back. */
export interface PremiumRequest {
  asked: string | null | undefined;
  answered?: string | null;
}

/** A case's request entries, already kept to the one form, as a clock reads them. */
export function premiumRequestsOn(
  entries: readonly { receivedDate?: string | null; responseSubmittedDate?: string | null }[],
): PremiumRequest[] {
  return entries.map((e) => ({ asked: e.receivedDate, answered: e.responseSubmittedDate }));
}

/**
 * Any form's premium events from the day its period began, its requests for evidence and its decision: the one place a
 * case's dates become a clock's events (premiumEventsFromCase for the I-140, casePremium.ts for the other forms).
 */
export function premiumEvents(start: string | null, requests: readonly PremiumRequest[], decided: string | null): PremiumEvent[] {
  const out: PremiumEvent[] = [];
  if (start) out.push({ kind: 'start', on: start });
  for (const r of requests) {
    let asked = day(r.asked);
    const answered = day(r.answered);
    if (start && (!asked || asked < start)) {
      if (answered && answered <= start) continue;
      if (asked) asked = start;
    }
    if (asked) out.push({ kind: 'stop', on: asked });
    if (answered) out.push({ kind: 'restart', on: answered });
  }
  if (decided) out.push({ kind: 'decided', on: decided });
  return out;
}

/** The I-140's clock on `today` from the case's own dates (premiumEventsFromCase), its class from its category. */
export function i140PremiumClock(c: PremiumI140Dates, today: string | null): PremiumClockState | null {
  const events = premiumEventsFromCase(c);
  if (events.length === 0) return null;
  return premiumClock(events, premiumBusinessDays('I-140', i140PremiumClassOf(c)), today);
}

/** USCIS's premium status titles, in its words (closed up: it prints one restart with two spaces). */
export const PREMIUM_TITLES = {
  changed: 'Case Was Changed To A Premium Processing Case',
  requested: 'Request For Premium Processing Services Was Received',
  started: 'Premium Processing Clock Started for My Case',
  stopped: 'Premium Processing Clock Was Stopped For My Case',
  answerRestarted: 'Response Was Received And My Premium Processing Clock Was Restarted',
  restarted: 'Premium Processing Clock Was Restarted for My Case',
  refund: 'Premium Processing Fee Will Be Refunded',
} as const;

const norm = (s: string) => s.split(/\s+/).filter(Boolean).join(' ').toLowerCase();
const T = Object.fromEntries(Object.entries(PREMIUM_TITLES).map(([k, v]) => [k, norm(v)])) as Record<keyof typeof PREMIUM_TITLES, string>;

/** Whether a USCIS status title is one of the premium ones. */
export function isPremiumTitle(status: string | null | undefined): boolean {
  const s = norm(status ?? '');
  return Object.values(T).includes(s);
}

/**
 * What a USCIS status is to a clock (scripts/lib_premium_clock.py kind_of): a premium start, a restart, a stop (an
 * evidence request, a notice of intent to deny, or USCIS's own "stopped"), a decision, the refund, or nothing. For the
 * I-539 and the I-765 the period waits for every prerequisite, so only "Clock Started" starts it.
 */
export function premiumEventKind(form: PremiumForm, status: string, grp: string): PremiumEventKind | null {
  const s = norm(status);
  if (s === T.started) return 'start';
  if (s === T.changed || s === T.requested) return PREMIUM_FROM_PREREQUISITES.has(form) ? null : 'start';
  if (s === T.answerRestarted || s === T.restarted) return 'restart';
  if (s === T.stopped || s.includes('evidence was sent') || s.includes('intent to deny')) return 'stop';
  if (s === T.refund) return 'refund';
  if (grp === 'approved' || grp === 'denied' || grp === 'decided' || /^card (was|is)/.test(s)) return 'decided';
  return null;
}

/**
 * A receipt's premium events from the statuses USCIS showed it (a lookup's history, or a watched receipt's): each on
 * USCIS's own day when its words give one, otherwise the day the page first showed it, which is never earlier than
 * the real day. A clock started from such a day gives a last day that's the latest it can be (`fromFirstLook`).
 */
export function premiumEventsFromStatuses(
  form: PremiumForm,
  visits: readonly { status: string; grp: string; firstSeen: string | null; uscOn: string | null }[],
): { events: PremiumEvent[]; fromFirstLook: boolean } {
  const events: PremiumEvent[] = [];
  let fromFirstLook = false;
  for (const v of visits) {
    const kind = premiumEventKind(form, v.status, v.grp);
    const on = day(v.uscOn) ?? day(v.firstSeen);
    if (!kind || !on) continue;
    if (kind === 'start' || kind === 'restart') fromFirstLook = !day(v.uscOn);
    events.push({ kind, on });
  }
  return { events, fromFirstLook };
}

const ORDER: Record<PremiumEventKind, number> = { start: 0, stop: 1, restart: 2, decided: 3, refund: 4 };

/**
 * The clock over a case's premium events (any order; a day may hold several), on `today`. With `today` null it reads
 * the events alone: a period still counting is `running` whatever the day, with no days left worked out (a deadline
 * list counts those from its own today).
 */
export function premiumClock(events: readonly PremiumEvent[], days: number, today: string | null): PremiumClockState {
  const state: PremiumClockState = {
    phase: 'none',
    days,
    periodStart: null,
    deadline: null,
    daysLeft: null,
    restarts: 0,
    stoppedOn: null,
    late: false,
    missed: null,
    missedStart: null,
  };
  const ranOut = () => {
    state.late = true;
    state.missed = state.deadline;
    state.missedStart = state.periodStart;
  };
  const dated = events
    .filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.on))
    .slice()
    .sort((a, b) => (a.on === b.on ? ORDER[a.kind] - ORDER[b.kind] : a.on < b.on ? -1 : 1));
  const begin = (on: string) => {
    state.periodStart = on;
    state.deadline = premiumDeadline(on, days);
    state.phase = 'running';
  };
  for (const e of dated) {
    if (state.phase === 'decided' || state.phase === 'refunded') {
      if (e.kind === 'decided') state.phase = 'decided';
      continue;
    }
    switch (e.kind) {
      case 'start':
        // A second word for the same period ("Changed to premium", then "Clock started") keeps the first.
        if (state.phase === 'none') begin(e.on);
        break;
      case 'restart':
        if (state.phase === 'running' && state.deadline && e.on > state.deadline) ranOut();
        state.restarts += 1;
        begin(e.on);
        break;
      case 'stop':
      case 'decided':
        if (state.phase === 'running' && state.deadline && e.on > state.deadline) ranOut();
        if (e.kind === 'stop') state.stoppedOn = e.on;
        state.phase = e.kind === 'stop' ? 'stopped' : 'decided';
        break;
      case 'refund':
        state.phase = 'refunded';
        ranOut();
        break;
    }
  }
  if (state.phase === 'running' && state.deadline && today !== null) {
    if (today > state.deadline) {
      state.phase = 'owed';
      ranOut();
    } else {
      state.daysLeft = businessDaysLeft(today, state.deadline);
    }
  }
  return state;
}
