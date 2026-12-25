/**
 * Premium processing on the public pages: how often USCIS meets the clock in our sample, what each premium status
 * means, and what DHS itself counts. The sample's figures are worked out once a night by scripts/lib_premium_clock.py
 * into perm_docs 'uscis_sample_premium' (src/lib/db/uscisSample.ts reads it); the clock itself is the one rule in
 * convex/lib/perm/calculators/premiumClock.ts. Which forms sell premium, for client code, is src/lib/uscisPremium.ts.
 */
import {
  PREMIUM_TITLES,
  premiumBusinessDays,
  premiumClock,
  premiumEventsFromStatuses,
  isPremiumForm,
  isPremiumTitle,
  type PremiumClockState,
  type PremiumForm,
} from "@convex/lib/perm";
import { wilsonInterval } from "@convex/lib/wilson";
import { longDate } from "@convex/lib/months";
import { formatInt, formatShareOf } from "@/lib/format";

export interface PremiumPeriod {
  /** The period's last business day (15, 30 or 45). */
  days: number;
  /** Clocks watched through that day, and how many USCIS had acted on by then. */
  watched: number;
  acted: number;
  /** The 95% range of the share acted on, in percent; null under the floor. */
  low: number | null;
  high: number | null;
  /** Clocks still open past the day at our last look. */
  open_past: number;
  /**
   * What USCIS did on the clocks it acted on by the day: approved, denied, or asked for evidence (with a notice of
   * intent to deny), which meets the clock and decides nothing. They add up to `acted`. Absent from a doc written
   * before they were counted.
   */
  approved?: number;
  denied?: number;
  evidence?: number;
  /** The clocks watched through the day that USCIS hadn't acted on by then, each followed to what came next. */
  missed?: PremiumMissed;
}

/** The clocks missed (watched - acted), and what came after: they split into decided, evidence, closed and waiting. */
export interface PremiumMissed {
  n: number;
  /** How many of them showed "Premium Processing Fee Will Be Refunded". */
  refunded: number;
  decided: number;
  evidence: number;
  closed: number;
  waiting: number;
  /** The middle of the decided ones' business days past the period's last day; null when none is decided. */
  median_days_past: number | null;
}

/**
 * How long a premium case usually takes to be decided: each receipt's first clock watched from its start, timed to
 * its first approval or denial, whatever came between. `days` is the first business day by which half were decided,
 * with the days its 95% range crosses half; null under the floor or while fewer than half are decided.
 */
export interface PremiumDecidedIn {
  cases: number;
  decided: number;
  days: number | null;
  low: number | null;
  high: number | null;
}

export interface PremiumFormFigures {
  form: PremiumForm;
  /** Receipts the sample saw in any premium status. */
  receipts: number;
  /** Every clock start found, and those watched from their start in the window. */
  clocks: number;
  watched: number;
  /** How the watched clocks ended so far. */
  acted: number;
  stopped_for_evidence: number;
  refunded: number;
  set_apart: number;
  open: number;
  ever_stopped: number;
  ever_restarted: number;
  periods: PremiumPeriod[];
  /** Days 5 and 10 of the curve. */
  checks: { days: number; watched: number; acted: number }[];
  /** Receipts whose newest status is the refund, and how long ago USCIS's words dated it. */
  refunds_now: { n: number; oldest: string | null; median_days: number | null; over_a_year: number };
  /** Absent from a doc written before it was counted. */
  decided_in?: PremiumDecidedIn;
}

export interface PremiumClocksDoc {
  as_of: string;
  /** Only clocks begun from this day count. */
  window_from: string;
  /** The fewest clocks watched through a day that show it. */
  floor: number;
  /** A clock counts when we first saw it within this many business days of its start. */
  slack: number;
  forms: PremiumFormFigures[];
}

/** A share of clocks in words with its 95% range ("84%", "78%", "89%"); null under the floor. */
export function clockShare(acted: number, watched: number, floor: number): { share: string; low: string; high: string } | null {
  if (watched < floor || watched <= 0) return null;
  const band = wilsonInterval(acted, watched);
  if (!band) return null;
  const pct = (v: number) => `${Math.round(v)}%`;
  return { share: formatShareOf(acted, watched), low: pct(band.lo), high: pct(band.hi) };
}

/** One form's figures, or null when the doc holds none. */
export function premiumFigures(doc: PremiumClocksDoc | null, form: string): PremiumFormFigures | null {
  return doc?.forms.find((f) => f.form === form) ?? null;
}

/** A count's share of the clocks watched, or "none" for none ("0.0%" reads as a measurement). */
const shareOrNone = (n: number, of: number) => (n > 0 ? formatShareOf(n, of) : "none");

/**
 * The three figures a form's premium section leads with, in this order: how long a premium case usually takes to be
 * decided; how often USCIS met the clock, an approval counted apart from a request for evidence (which meets the
 * clock and decides nothing); and how often it missed, how many of those showed the refund, and how far past the
 * clock those since decided were decided. Each is null when the sample can't support it. Every share is of the clocks
 * watched to the period's last day, so met and missed add up to all of them.
 */
export interface PremiumLead {
  form: PremiumForm;
  /** The period read, in business days (an I-140's is read at 15: USCIS's page never says its class). */
  period: number;
  decidedIn: { days: number; low: number | null; high: number | null; cases: number } | null;
  met: {
    watched: number;
    acted: number;
    share: string;
    low: string;
    high: string;
    /** Each a share of the clocks watched; null in a doc that doesn't split them, or whose parts don't add up. */
    split: { approved: number; denied: number; evidence: number; approvedShare: string; deniedShare: string; evidenceShare: string } | null;
  } | null;
  missed: {
    watched: number;
    n: number;
    share: string;
    /** What came after; null in a doc that doesn't follow them. */
    after: PremiumMissed | null;
  } | null;
}

export function premiumLead(f: PremiumFormFigures | null, floor: number): PremiumLead | null {
  const period = f?.periods[0];
  if (!f || !period) return null;
  const d = f.decided_in;
  const decidedIn = d && d.days !== null && d.days >= 0 ? { days: d.days, low: d.low, high: d.high, cases: d.cases } : null;
  const met = clockShare(period.acted, period.watched, floor);
  const { approved, denied, evidence } = period;
  const parts =
    approved !== undefined && denied !== undefined && evidence !== undefined && approved + denied + evidence === period.acted
      ? { approved, denied, evidence }
      : null;
  const missedN = period.watched - period.acted;
  return {
    form: f.form,
    period: period.days,
    decidedIn,
    met: met
      ? {
          watched: period.watched,
          acted: period.acted,
          ...met,
          split: parts
            ? {
                ...parts,
                approvedShare: shareOrNone(parts.approved, period.watched),
                deniedShare: shareOrNone(parts.denied, period.watched),
                evidenceShare: shareOrNone(parts.evidence, period.watched),
              }
            : null,
        }
      : null,
    missed: met
      ? {
          watched: period.watched,
          n: missedN,
          share: shareOrNone(missedN, period.watched),
          after: period.missed && period.missed.n === missedN ? period.missed : null,
        }
      : null,
  };
}

const plural = (n: number, one: string, many: string) => `${formatInt(n)} ${n === 1 ? one : many}`;

/** "likely 5 to 7 business days", or null when the range is the day itself. */
export function decidedRange(d: NonNullable<PremiumLead["decidedIn"]>): string | null {
  if (d.low === null || d.high === null || (d.low === d.days && d.high === d.days)) return null;
  return `likely ${d.low} to ${d.high} business days`;
}

/** "about 6 business days", with its range when the range is wider than the day. */
export function decidedInWords(d: NonNullable<PremiumLead["decidedIn"]>): string {
  const range = decidedRange(d);
  return `about ${plural(d.days, "business day", "business days")}${range ? ` (${range})` : ""}`;
}

/** What USCIS did on the clocks it met, each a share of all watched: "approved 80%, asked for evidence on 17%". */
export function metSplitWords(split: NonNullable<NonNullable<PremiumLead["met"]>["split"]>): string {
  const denied = split.denied > 0 ? `, denied ${split.deniedShare}` : "";
  return `approved ${split.approvedShare}${denied}, asked for evidence on ${split.evidenceShare} (a request for evidence isn't a decision)`;
}

/** What came of the clocks missed: the refunds shown, the decisions since and how late, and those still waiting. */
export function missedAfterWords(a: PremiumMissed): string {
  const parts = [
    a.refunded > 0 ? `${formatInt(a.refunded)} showed the refund` : "none showed the refund",
    a.decided > 0 && a.median_days_past !== null
      ? `${formatInt(a.decided)} decided since, a median of ${plural(a.median_days_past, "business day", "business days")} past the clock`
      : "none decided yet",
    ...(a.evidence > 0 ? [`${formatInt(a.evidence)} asked for evidence after it`] : []),
    ...(a.closed > 0 ? [`${formatInt(a.closed)} closed`] : []),
    ...(a.waiting > 0 && a.decided > 0 ? [`${formatInt(a.waiting)} still waiting`] : []),
  ];
  return parts.join(", ");
}

/**
 * The lead's three figures in one plain sentence each, for the page's structured data and llms.txt: the same counts
 * the section's cards show, with the window they were measured over. Empty when the sample supports none.
 */
export function premiumLeadSentences(lead: PremiumLead): string[] {
  const out: string[] = [];
  const form = lead.form;
  if (lead.decidedIn) {
    out.push(
      `A premium ${form} is usually decided in ${decidedInWords(lead.decidedIn)} from the premium clock's start: half of the ${formatInt(lead.decidedIn.cases)} our sample watched from their start were approved or denied by then.`,
    );
  }
  if (lead.met) {
    const split = lead.met.split ? `: ${metSplitWords(lead.met.split)}` : "";
    out.push(
      `USCIS met its ${lead.period}-business-day premium clock on ${lead.met.share} of the ${formatInt(lead.met.watched)} premium ${form} clocks our sample watched to their last day${split}.`,
    );
  }
  if (lead.missed) {
    const after = lead.missed.after && lead.missed.n > 0 ? `: ${missedAfterWords(lead.missed.after)}` : "";
    out.push(`It missed ${lead.missed.n > 0 ? `${lead.missed.share} (${formatInt(lead.missed.n)})` : "none of them"}${after}.`);
  }
  return out;
}

/** The forms premium processing is sold on, in the order a page names them. */
const PREMIUM_SOLD_ON = ["I-129", "I-140", "I-539", "I-765"] as const;

/** A form's measured answer for its card: how long a decision usually takes, and how often USCIS acted in time. Null while the sample can't say how long. */
export function premiumMeasured(doc: PremiumClocksDoc | null, form: string): { decided: string; onTime: string | null } | null {
  const lead = doc ? premiumLead(premiumFigures(doc, form), doc.floor) : null;
  return lead?.decidedIn ? { decided: decidedInWords(lead.decidedIn), onTime: lead.met?.share ?? null } : null;
}

/** "How long does premium processing really take?", answered for each form the sample can time; null while it can time none. */
export function premiumReallyTakes(doc: PremiumClocksDoc | null): { q: string; a: string } | null {
  if (!doc) return null;
  const leads = PREMIUM_SOLD_ON.map((f) => premiumLead(premiumFigures(doc, f), doc.floor)).filter((l) => l?.decidedIn);
  if (leads.length === 0) return null;
  return {
    q: "How long does premium processing really take?",
    a: `${leads.flatMap((l) => premiumLeadSentences(l!)).join(" ")} Read ${longDate(doc.as_of)}.`,
  };
}

/**
 * DHS's own count of premium fees refunded because USCIS missed the period, from its proposed rule (Federal Register
 * 2026-25482, filed Dec 14 2026 and published Dec 15 2026), tables 5 and 6: the yearly average of fiscal 2024 and 2025,
 * by form. A typed figure carries its date (the staleness audit reads `asOf`).
 */
export const DHS_PREMIUM_REFUNDS = {
  asOf: "2026-12-15",
  source: "https://www.federalregister.gov/documents/2026/12/15/2026-25482/amending-the-premium-processing-timeframe",
  years: "fiscal 2024 and 2025",
  forms: {
    "I-129": { refunds: 1153, requests: 358647 },
    "I-140": { refunds: 1473, requests: 122136 },
    "I-539": { refunds: 30, requests: 9622 },
    "I-765": { refunds: 580, requests: 68041 },
  } as Record<PremiumForm, { refunds: number; requests: number }>,
  total: { refunds: 3236, requests: 558445 },
} as const;

/** What each premium status means, in plain words, for a receipt's lookup. */
export const PREMIUM_STATUS_MEANS: Readonly<Record<string, string>> = {
  [PREMIUM_TITLES.changed]:
    "USCIS moved the case to premium processing: it has the I-907 and its fee. For an I-129 or most I-140s the clock runs from the day USCIS received the I-907. For an I-539, an I-765, or an I-140 for a national interest waiver or a multinational manager, it waits until every prerequisite, biometrics among them, is in.",
  [PREMIUM_TITLES.requested]:
    "USCIS received the I-907, the request for premium processing. For an I-129 or most I-140s the clock starts that day. For an I-539, an I-765, or a 45-day I-140, it starts once every prerequisite is in.",
  [PREMIUM_TITLES.started]:
    "USCIS has everything it needs, so the premium clock is running. Within the period it must approve, deny, or ask for evidence, or refund the premium fee.",
  [PREMIUM_TITLES.stopped]:
    "USCIS asked for evidence or sent a notice of intent to deny, which stops the clock. A new whole period starts the day USCIS receives the answer.",
  [PREMIUM_TITLES.answerRestarted]:
    "USCIS received the answer to its request, so a new whole premium period began that day.",
  [PREMIUM_TITLES.restarted]: "A new whole premium period began, usually after USCIS received an answer it asked for.",
  [PREMIUM_TITLES.refund]:
    "USCIS will refund the premium fee. It does that when it didn't act within the period, and also when it rejects the I-907 or suspends premium processing. The case keeps going at the regular pace.",
};

const closeUp = (s: string) => s.split(/\s+/).filter(Boolean).join(" ").toLowerCase();
const MEANS_BY = new Map(Object.entries(PREMIUM_STATUS_MEANS).map(([t, m]) => [closeUp(t), m] as const));

/** What a premium status means, or null for any other status. */
export function premiumMeaning(status: string | null | undefined): string | null {
  if (!isPremiumTitle(status)) return null;
  return MEANS_BY.get(closeUp(status ?? "")) ?? null;
}

/**
 * A receipt's premium clock from the statuses USCIS showed it (the lookup's history, or its one newest status): the
 * state on `today` and whether its start was dated by the page's first showing rather than USCIS's words. Null for a
 * form USCIS doesn't offer premium on, or a receipt that never showed a premium status.
 */
export function receiptPremiumClock(
  form: string | null | undefined,
  visits: readonly { status: string; grp: string; firstSeen: string | null; uscOn: string | null }[],
  today: string,
): { state: PremiumClockState; fromFirstLook: boolean; form: PremiumForm } | null {
  if (!isPremiumForm(form) || !visits.some((v) => isPremiumTitle(v.status))) return null;
  const { events, fromFirstLook } = premiumEventsFromStatuses(form, visits);
  // An I-140's class isn't on USCIS's page: the 15-day period is the one most I-140s run, and the card says so.
  return { state: premiumClock(events, premiumBusinessDays(form), today), fromFirstLook, form };
}
