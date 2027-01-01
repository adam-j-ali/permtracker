/**
 * The days the person's own passport, I-94 and visa stamp end (../../personalDocDates.ts), as the central deadline
 * list carries them: listed, put on the calendars and reminded exactly as the work permit card's and the travel
 * document's expiries are (./renewalDeadlines.ts), the same reminder days, the same switches.
 *
 * They hold on an open green card case (any basis) until the person is a permanent resident: the I-485 approved, the
 * card received, or the day they entered the US on the immigrant visa. A closed or deleted case has none. A day that
 * has passed stays listed as passed, like a card's expiry, until a new day is entered.
 *
 * With them, the day an answer is due on the person's own I-539 (../../i539.ts), which keeps the stay the I-94 sets:
 * listed from the day its notice prints until the answer is sent or the I-539 is decided, behind its own switch.
 *
 * The passport and the I-94 have one reminder more, months ahead of those days (EARLY_REMINDER_MONTHS).
 *
 * None of them is a step, none counts in a public figure, and none reaches the assistant or a firm's client view
 * (perm/greenCard.ts PERSONAL_ONLY_FIELDS).
 *
 * @module
 */

import { addMonths, format, parseISO } from "date-fns";

import { i539AnswerDue } from "../../i539";
import { PERSONAL_DOC_DATE_FIELDS, type PersonalDocDateField } from "../../personalDocDates";
import { daysBetween } from "../../time";

export const PERSONAL_DOC_DEADLINE_TYPES = ["passport_expiration", "i94_expiration", "visa_stamp_expiration", "i539_rfe_due"] as const;
export type PersonalDocDeadlineType = (typeof PERSONAL_DOC_DEADLINE_TYPES)[number];

/** What each date is called wherever it's listed: the dashboard, the calendars and the reminders. */
export const PERSONAL_DOC_DEADLINE_LABELS: Record<PersonalDocDeadlineType, string> = {
  passport_expiration: "Passport expires",
  i94_expiration: "I-94 expires",
  visa_stamp_expiration: "Visa stamp expires",
  i539_rfe_due: "I-539 request for evidence due",
};

/** The case field each document's end is read from. */
export const PERSONAL_DOC_FIELD_OF: Record<Exclude<PersonalDocDeadlineType, "i539_rfe_due">, PersonalDocDateField> = {
  passport_expiration: "passportExpirationDate",
  i94_expiration: "i94ExpirationDate",
  visa_stamp_expiration: "visaStampExpirationDate",
};

/**
 * What the date means for the person's stay, in one plain line, for the two that need one: shown in the reminder
 * (the notification, the push and the email) and beside the date in the calendars.
 *
 * The I-94's date is the end of the stay the person was admitted for, so it's the one that matters most: DHS's Study in
 * the States, "Student Visa vs. Student Status" (studyinthestates.dhs.gov/2016/01/student-visa-vs-student-status-what-
 * difference): "The Form I-94 includes information about when you were admitted and how long you can stay in the
 * United States"; and 8 CFR 214.1(a)(3)(ii): a nonimmigrant agrees "to depart the United States at the expiration of
 * his or her authorized period of admission".
 *
 * A visa stamp ending inside the US doesn't end the stay: the same DHS page, "Once you are admitted into the United
 * States, your visa may expire. However, you may remain in the country until the departure date that CBP stamped on
 * your passport or Form I-94 as long as you maintain your status"; and State's 9 FAM 403.9-4(A) (fam.state.gov,
 * CT:VISA-1835, Sep 20 2023): a visa's validity "refers to the time in which an applicant may make application to an
 * immigration officer at POE for admittance into the United States. It has no bearing on the length of time for which
 * the individual may be admitted." Read Dec 14 2026. ("Usually": a short trip on an automatically extended visa, 8 CFR
 * 214.1(b)(1), needs no new stamp.)
 */
export const PERSONAL_DOC_DEADLINE_NOTES: Partial<Record<PersonalDocDeadlineType, string>> = {
  i94_expiration: "Your I-94 sets how long you may stay in the US, so this is the date that matters most for your status.",
  visa_stamp_expiration:
    "A visa stamp that ends while you're in the US doesn't end your stay: your I-94 does. You'll usually need a new stamp only to come back in after travel abroad.",
  i539_rfe_due: "USCIS has to have your whole answer by the due date on its notice. It gives no extra time.",
};

/** The documents reminded of once more, months ahead of the person's own reminder days. */
export const EARLY_REMINDER_TYPES = ["passport_expiration", "i94_expiration"] as const;
export type EarlyReminderType = (typeof EARLY_REMINDER_TYPES)[number];

/**
 * How many calendar months before the document ends its early reminder comes. Six of each are the agencies': a passport
 * good for six months past the stay (8 CFR 214.1(a)(3)(i)), and an H petition filed at most six months ahead (8 CFR
 * 214.2(h)(2)(i)(J)). The rest, three months to renew the passport and one to get a petition ready, are this app's own
 * allowance. The quotes and addresses: convex/__tests__/earlyDocReminders.test.ts.
 */
export const EARLY_REMINDER_MONTHS: Record<EarlyReminderType, number> = { passport_expiration: 9, i94_expiration: 7 };

/** What to do now, in the early reminder alone: the notification, the push and the email's row. */
export const EARLY_REMINDER_NOTES: Record<EarlyReminderType, string> = {
  passport_expiration:
    "To enter the US you usually need a passport that's good for six months past your planned stay, so start the renewal now.",
  i94_expiration:
    "To stay past that day on a temporary status, an extension or a change of status has to be filed before the I-94 ends. USCIS recommends at least 45 days before, and an employer can file an H-1B extension from six months before.",
};

/** How long a day saved before this reminder existed can still have it, past its own day: a missed run, never a backlog. */
export const EARLY_REMINDER_GRACE_DAYS = 7;

/** Whether a deadline type has the early reminder. */
export function hasEarlyReminder(type: string): type is EarlyReminderType {
  return (EARLY_REMINDER_TYPES as readonly string[]).includes(type);
}

/** The day the early reminder comes, the shorter month's last day where the day doesn't exist, or null for no real day. */
export function earlyReminderDay(type: EarlyReminderType, ends: string): string | null {
  if (Number.isNaN(daysBetween(ends, ends))) return null;
  return format(addMonths(parseISO(ends), -EARLY_REMINDER_MONTHS[type]), "yyyy-MM-dd");
}

/** What the case keeps once it was told (`noticesTold`): the document and the day it ends, so a new day is new news. */
export const earlyReminderKey = (type: EarlyReminderType, ends: string): string => `early:${type}:${ends}`;

/**
 * Whether the early reminder goes today: from its day until the person's own reminder days take over, once for each day
 * a document ends. A day typed when its window is already open goes on the next run; one saved before this reminder
 * existed (`saved` false) goes only within a week of its own day, so turning it on sends nothing about older dates.
 */
export function earlyReminderDue(d: {
  type: EarlyReminderType;
  ends: string;
  today: string;
  /** The earliest of the person's own reminder days. */
  furthestReminderDay: number;
  /** The day was saved since this reminder existed (the case's `earlyReminderFor`). */
  saved: boolean;
  /** The case's `noticesTold`. */
  told: readonly string[];
}): boolean {
  const opens = earlyReminderDay(d.type, d.ends);
  if (!opens || d.today < opens) return false;
  if (daysBetween(d.today, d.ends) <= Math.max(0, d.furthestReminderDay)) return false;
  if (!d.saved && daysBetween(opens, d.today) > EARLY_REMINDER_GRACE_DAYS) return false;
  return !d.told.includes(earlyReminderKey(d.type, d.ends));
}

/**
 * Which of the two a save gives a day the case didn't hold, added to those it already marks: what `earlyReminderFor`
 * keeps. Undefined when the save adds none.
 */
export function earlyReminderForAfter(
  sent: Partial<Record<PersonalDocDateField, unknown>>,
  held: Partial<Record<PersonalDocDateField, unknown>> & { earlyReminderFor?: readonly EarlyReminderType[] } = {},
): EarlyReminderType[] | undefined {
  const marked = held.earlyReminderFor ?? [];
  const added = EARLY_REMINDER_TYPES.filter((type) => {
    const field = PERSONAL_DOC_FIELD_OF[type];
    return !!sent[field] && sent[field] !== held[field] && !marked.includes(type);
  });
  return added.length > 0 ? [...marked, ...added] : undefined;
}

/** Whether a deadline type is one of the person's own documents'. */
export function isPersonalDocDeadlineType(type: string): type is PersonalDocDeadlineType {
  return (PERSONAL_DOC_DEADLINE_TYPES as readonly string[]).includes(type);
}

/** The case's fields these dates are drawn from: the three days, an I-539's request and decision, and the two days a person becomes a resident besides the I-485's approval. */
export const PERSONAL_DOC_INPUT_FIELDS = [
  ...PERSONAL_DOC_DATE_FIELDS,
  "i539RfeDueDate",
  "i539RfeAnsweredDate",
  "i539ApprovalDate",
  "i539DenialDate",
  "cardReceivedDate",
  "usEntryDate",
] as const;
export type PersonalDocInputField = (typeof PERSONAL_DOC_INPUT_FIELDS)[number];

/** Those fields as a case or a page holds them: each optional, an empty string or a null meaning no date. */
export type PersonalDocDeadlineCase = Partial<Record<PersonalDocInputField | "i485ApprovalDate", string | null>>;

/** Each of those fields the case holds a value in, and nothing else, so a case without them reads as it did. */
export function personalDocFieldsOf(c: PersonalDocDeadlineCase): Partial<Record<PersonalDocInputField, string>> {
  const out: Partial<Record<PersonalDocInputField, string>> = {};
  for (const field of PERSONAL_DOC_INPUT_FIELDS) {
    const value = c[field];
    if (value) out[field] = value;
  }
  return out;
}

/** Whether the person is a permanent resident by the case's dates: the I-485 approved, the card in hand, or entered on the immigrant visa. */
export function isPermanentResident(c: PersonalDocDeadlineCase): boolean {
  return !!(c.i485ApprovalDate || c.cardReceivedDate || c.usEntryDate);
}

/** The day a kind falls on for the case, or undefined while it has none. */
export function personalDocDeadlineDate(type: PersonalDocDeadlineType, c: PersonalDocDeadlineCase): string | undefined {
  return type === "i539_rfe_due" ? i539AnswerDue(c) : c[PERSONAL_DOC_FIELD_OF[type]] || undefined;
}
