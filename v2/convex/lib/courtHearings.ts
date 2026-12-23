/**
 * An immigration court case's hearings on a saved case: the court, picked from the courts the site's
 * /immigration-courts pages list and kept as that page's address segment, and each hearing's date and kind.
 *
 * They're private to the account. The daily reminder run reminds the person before each hearing (scheduledJobs.ts,
 * through the same reminder email, notification and push as a deadline), and the calendar has them when the person
 * asks (extractCalendarEvents, read by the Google sync and the case's private calendar address). They never reach a
 * public page, a public figure, the chat or a second reminder recipient. No field asks for an A-number, and a hearing
 * holds no free text that could carry one.
 */
import { v } from "convex/values";

import { isValidISODate } from "./dateValidation";
import { daysBetween } from "./time";

/**
 * Whether a case may keep its immigration court and hearings. On only while the Privacy Policy's Case Data list names
 * them (since Dec 7 2026; policy-covers-switches.test.ts holds this to that text). While off, the form shows neither,
 * the calendar and the reminders leave them out, and every save refuses them (courtDetailsRefused).
 */
export const HEARING_DATES_OPEN = true;

/**
 * The kinds of case whose own page and form offer an immigration court, by the step the card sits under. An asylum
 * case's page draws its own, beside its clock; an employment or family case's court is in its green card section.
 */
export const COURT_CARD_STEPS: Readonly<Record<string, "tps" | "daca" | "opt">> = { tpsFiled: "tps", dacaFiled: "daca", optFiled: "opt" };
export const COURT_FORM_BASES: ReadonlySet<string> = new Set(["asylum", "tps", "daca", "opt"]);

/** The two fields the switch holds. */
export const COURT_DETAIL_FIELDS = ["immigrationCourt", "courtHearings"] as const;

export const HEARING_KINDS = ["master", "individual", "other"] as const;
export type HearingKind = (typeof HEARING_KINDS)[number];

export const hearingKindValidator = v.union(v.literal("master"), v.literal("individual"), v.literal("other"));
export const courtHearingValidator = v.object({
  id: v.string(),
  date: v.string(),
  kind: hearingKindValidator,
  adjournment: v.optional(v.string()),
});

export interface CourtHearing {
  /** newEntryId("hearing"): the calendar's event id is made from it. */
  id: string;
  /** YYYY-MM-DD. */
  date: string;
  kind: HearingKind;
  /** What the court recorded for a hearing that was held or moved (lib/asylumCourt.ts ADJOURNMENT_CODES). */
  adjournment?: string;
}

/** What each kind is called in the form and on the case page. */
export const HEARING_KIND_LABELS: Record<HearingKind, string> = {
  master: "Master calendar hearing",
  individual: "Individual hearing (merits)",
  other: "Other hearing",
};

/** What a hearing's reminder is called: the notification, the reminder email's row, the push. */
export const HEARING_REMINDER_LABEL = "Immigration court hearing";

/** The reminder type a hearing's reminder is filed under (notifications.deadlineType). */
export const HEARING_REMINDER_TYPE = "court_hearing";

/** A hearing's name on a calendar event: an other one is named for the court. */
export function hearingTitle(kind: HearingKind | undefined): string {
  if (kind === "master") return "Master calendar hearing";
  if (kind === "individual") return "Individual hearing";
  return HEARING_REMINDER_LABEL;
}

/** A court page's address segment (src/lib/eoirCourts.ts shownCourts). */
export const COURT_SLUG = /^[a-z0-9-]{2,80}$/;

/** The most hearings one case keeps. */
export const HEARINGS_MAX = 30;

/** newEntryId("hearing"): letters and digits only, so an id never carries text into a calendar file. */
const HEARING_ID = /^hearing-\d{1,15}-[a-z0-9]{1,12}$/;

type CourtDetailsSent = {
  immigrationCourt?: string | null;
  courtHearings?: readonly CourtHearing[] | null;
};

/** Why a save can't keep the court or a hearing while the switch is off, or null. A clear or an absent field is taken. */
export function courtDetailsRefused(sent: CourtDetailsSent, open: boolean = HEARING_DATES_OPEN): string | null {
  if (open) return null;
  const held: string[] = [];
  if (sent.immigrationCourt) held.push("an immigration court");
  if (sent.courtHearings && sent.courtHearings.length > 0) held.push("immigration court hearings");
  return held.length > 0 ? `A case can't keep ${held.join(" or ")} yet.` : null;
}

/** What's wrong with the court or the hearings a save sends, in a sentence, or null. */
export function courtHearingsProblem(sent: CourtDetailsSent): string | null {
  if (sent.immigrationCourt && !COURT_SLUG.test(sent.immigrationCourt)) return "Pick the immigration court from the list.";
  const list = sent.courtHearings ?? [];
  if (list.length > HEARINGS_MAX) return `A case keeps at most ${HEARINGS_MAX} hearings.`;
  const ids = new Set<string>();
  for (const h of list) {
    if (!HEARING_ID.test(h.id)) return "A hearing's id isn't one this app made.";
    if (ids.has(h.id)) return "The same hearing is listed twice.";
    ids.add(h.id);
    if (!isValidISODate(h.date)) return "Each hearing needs a real day (YYYY-MM-DD).";
  }
  return null;
}

const byDate = (a: CourtHearing, b: CourtHearing) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind);

/** The hearings on `today` or later, soonest first. */
export function upcomingHearings(list: readonly CourtHearing[] | undefined, today: string): CourtHearing[] {
  return (list ?? []).filter((h) => h.date >= today).sort(byDate);
}

/**
 * The hearings a reminder goes for today: each one exactly a reminder day away (the person's own, Settings), or on
 * its day. Never after: a hearing that passed has nothing left to remind about.
 */
export function hearingRemindersDue(
  list: readonly CourtHearing[] | undefined,
  today: string,
  reminderDays: readonly number[],
): { hearing: CourtHearing; daysUntil: number }[] {
  const days = new Set([0, ...reminderDays.map(Number)]);
  const out: { hearing: CourtHearing; daysUntil: number }[] = [];
  for (const h of upcomingHearings(list, today)) {
    const daysUntil = daysBetween(today, h.date);
    if (days.has(daysUntil)) out.push({ hearing: h, daysUntil });
  }
  return out;
}

/** A case without its court and hearings: what the chat and anything past the reminder and the calendar read. */
export function withoutCourtDetails<T extends object>(c: T): Omit<T, (typeof COURT_DETAIL_FIELDS)[number]> {
  const { immigrationCourt: _court, courtHearings: _hearings, ...rest } = c as T & {
    immigrationCourt?: unknown;
    courtHearings?: unknown;
  };
  return rest as Omit<T, (typeof COURT_DETAIL_FIELDS)[number]>;
}
