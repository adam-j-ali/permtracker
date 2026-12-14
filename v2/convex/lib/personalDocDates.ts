/**
 * The day the person's own passport, I-94 and visa stamp end, kept on their own case for their road, their calendar
 * and their reminders alone (the work permit card's and the travel document's expiry are reminded the same way,
 * perm/deadlines/renewalDeadlines.ts). Never a passport or I-94 number: only the three days.
 *
 * Closed until the Privacy Policy names them: the switch is the Convex env var PERSONAL_DOC_DATES_OPEN, set with
 * `npx convex env set PERSONAL_DOC_DATES_OPEN on`; anything but "on" is off. While off, every save refuses them
 * (convex/cases.ts), nothing reminds about them or sends them to a calendar (withPersonalDocDatesWhileOpen), and the
 * pages ask personalDocDates.isOpen before offering them. They're personal-only (perm/greenCard.ts
 * PERSONAL_ONLY_FIELDS): never read by the assistant, a firm's client view or a public figure.
 *
 * @module
 */

/** The three days, as the case keeps them: ISO days, each optional. */
export const PERSONAL_DOC_DATE_FIELDS = ["passportExpirationDate", "i94ExpirationDate", "visaStampExpirationDate"] as const;
export type PersonalDocDateField = (typeof PERSONAL_DOC_DATE_FIELDS)[number];

/** What a save that sends one of the three is told while the switch is off. */
export const PERSONAL_DOC_DATES_CLOSED = "The days your passport, I-94 and visa stamp end can't be kept yet.";

/** Whether this deployment keeps the three: only "on" opens it. Read from its env var, server side. */
export function personalDocDatesOpen(): boolean {
  return process.env.PERSONAL_DOC_DATES_OPEN === "on";
}

/**
 * Why a save can't keep what it sends, or null: one of the three with a value while the switch is off. A clear (null
 * or an empty string) or an absent field is always taken, so a save that leaves them alone never fails on them.
 */
export function personalDocDatesRefused(sent: Partial<Record<PersonalDocDateField, unknown>>, open: boolean): string | null {
  if (open) return null;
  const held = PERSONAL_DOC_DATE_FIELDS.some((f) => typeof sent[f] === "string" && sent[f] !== "");
  return held ? PERSONAL_DOC_DATES_CLOSED : null;
}

/** The three a case or a save holds a value in, and nothing else. */
export function personalDocDatesOf(c: Partial<Record<PersonalDocDateField, string | null | undefined>>): Partial<Record<PersonalDocDateField, string>> {
  const out: Partial<Record<PersonalDocDateField, string>> = {};
  for (const f of PERSONAL_DOC_DATE_FIELDS) {
    const value = c[f];
    if (value) out[f] = value;
  }
  return out;
}

/** A case without the three. */
export function withoutPersonalDocDates<T extends object>(c: T): T {
  const out = { ...c } as Record<string, unknown>;
  for (const f of PERSONAL_DOC_DATE_FIELDS) delete out[f];
  return out as T;
}

/**
 * The case as a reminder or a calendar reads it: whole while the switch is on, without the three while it's off, so a
 * day kept before the switch went off never reaches an email or a calendar.
 */
export function withPersonalDocDatesWhileOpen<T extends object>(c: T, open: boolean = personalDocDatesOpen()): T {
  return open ? c : withoutPersonalDocDates(c);
}
