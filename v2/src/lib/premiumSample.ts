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
import { formatShareOf } from "@/lib/format";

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

/**
 * DHS's own count of premium fees refunded because USCIS missed the period, from its proposed rule (Federal Register
 * 2026-25482, filed Dec 14 2026 and published Dec 15 2026), tables 5 and 6: the yearly average of fiscal 2024 and 2025,
 * by form. A typed figure carries its date (the staleness audit reads `asOf`).
 */
export const DHS_PREMIUM_REFUNDS = {
  asOf: "2026-12-15",
  source: "https://www.federalregister.gov/public-inspection/2026-25482/premium-processing-timeframe",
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
