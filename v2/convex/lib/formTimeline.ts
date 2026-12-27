/**
 * A USCIS form shared on its own: which forms can be, the days each may hold, the order they go in, and what a public row
 * says. A form joins by its entry in FORM_TIMELINES. The save rules are `validateTimeline`'s (./communityTimeline.ts),
 * which reads these. The stored fields begin with `after` because an I-751 and an N-400, the first two, come after the
 * green card.
 *
 * PRIVACY. Each day has a field of its own, so no green card list, count, office page or export can read one. A row
 * gives days from filing, never a date, a month or a country, and its USCIS office only as AFTER_CARD_OFFICE_OPEN says. A
 * step waits until it would be past even had the filing been its month's last day (`countable`), the rule every listed timeline
 * follows. No name, A-number, case or receipt number is asked for, and a save keeps none that's sent.
 */

import { USCIS_OFFICES } from "../../src/lib/uscisOffices";
import { AFTER_CARD_OFFICE_OPEN, AFTER_CARD_TIMELINES_OPEN } from "./formTimelineSwitches";
import { countable } from "./months";
import { firstOutOfOrder } from "./stepOrder";
import { daysBetweenOrNull, easternDay } from "./time";

/** How many people's listed timelines have to name a thing before any row does. */
export const ROW_NAMES_AT = 5;

/**
 * The days, in the order a case meets them. `after` names the days each can't come before: the case form's own rules
 * (V-N400-02 to V-N400-04, V-I751-02 and V-I751-03), and a decision never before the interview it follows. Fingerprints
 * can be taken again after an interview, so those two aren't held to an order.
 */
export const FORM_DATES = [
  { id: "afterFiledOn", label: "Filed", short: "Filed", after: [] },
  { id: "afterBiometricsOn", label: "Biometrics taken", short: "Biometrics", after: ["afterFiledOn"] },
  { id: "afterInterviewOn", label: "Interview held", short: "Interview", after: ["afterFiledOn"] },
  { id: "afterApprovedOn", label: "Approved", short: "Approved", after: ["afterFiledOn", "afterInterviewOn"] },
  { id: "afterDeniedOn", label: "Denied", short: "Denied", after: ["afterFiledOn", "afterInterviewOn"] },
  { id: "afterOathOn", label: "Oath of citizenship", short: "Oath", after: ["afterFiledOn", "afterInterviewOn", "afterApprovedOn"] },
] as const satisfies readonly { id: string; label: string; short: string; after: readonly string[] }[];
export type FormDateId = (typeof FORM_DATES)[number]["id"];

/** Every field such a timeline can have beside its category. */
export type FormTimelineField = FormDateId | "afterOffice";

interface FormTimeline {
  /** Both the category a timeline stores and its basis. */
  id: string;
  /** The form's number, which its page's address and title carry. */
  form: string;
  label: string;
  /** What a person files it to do: "To become a US citizen". */
  what: string;
  /** Its own days, of FORM_DATES. */
  dates: readonly FormDateId[];
  /** What it holds beside its days. */
  asks: readonly Exclude<FormTimelineField, FormDateId>[];
  /** Whether it can be shared now. A call, so a test that turns the switch turns every reader. */
  open: () => boolean;
}

const TO_THE_DECISION = ["afterFiledOn", "afterBiometricsOn", "afterInterviewOn", "afterApprovedOn", "afterDeniedOn"] as const;

/** The forms, each a group of its own. */
export const FORM_TIMELINES = [
  { id: "i751", form: "I-751", label: "Form I-751", what: "remove the conditions on a green card", dates: TO_THE_DECISION, asks: ["afterOffice"], open: () => AFTER_CARD_TIMELINES_OPEN },
  { id: "n400", form: "N-400", label: "Form N-400", what: "become a US citizen", dates: [...TO_THE_DECISION, "afterOathOn"], asks: ["afterOffice"], open: () => AFTER_CARD_TIMELINES_OPEN },
] as const satisfies readonly FormTimeline[];
export type FormTimelineId = (typeof FORM_TIMELINES)[number]["id"];

/** One form's entry, by the category or basis a timeline has; undefined for a green card or asylum one. */
export const formTimeline = (id: string | null | undefined) => FORM_TIMELINES.find((f) => f.id === id);
export const isFormTimeline = (id: string | null | undefined): id is FormTimelineId => formTimeline(id) !== undefined;

/** The forms that can be shared now. Every save, list, export and page asks this. */
export const openForms = () => FORM_TIMELINES.filter((f) => f.open());

/** The days one form has, in order. */
export const formDates = (id: FormTimelineId) => {
  const own: readonly string[] = formTimeline(id)!.dates;
  return FORM_DATES.filter((d) => own.includes(d.id));
};

/** Every field these forms hold, once each. */
export const formFields = (forms: readonly Pick<FormTimeline, "dates" | "asks">[] = FORM_TIMELINES): FormTimelineField[] => [
  ...new Set(forms.flatMap((f) => [...f.dates, ...f.asks])),
];

/** Whether a save from this form was told its office can join the row. */
export const tellsFormOffice = (t: { category?: string | null; afterOffice?: string | null }): boolean =>
  AFTER_CARD_OFFICE_OPEN && isFormTimeline(t.category) && Boolean(t.afterOffice);

/** The USCIS offices it can name, by USCIS's own code. */
export const FORM_OFFICES: readonly { id: string }[] = USCIS_OFFICES.map((o) => ({ id: o.code }));

export type FormDays = Partial<Record<FormDateId, string>>;

/** Why the days can't stand together: one before a day it follows, or a denial beside an approval or an oath. Null when they can. */
export function formDaysProblem(t: FormDays): { field: FormDateId; message: string } | null {
  const order = firstOutOfOrder<FormDateId>(FORM_DATES, t);
  if (order) return order;
  if (t.afterDeniedOn !== undefined && (t.afterApprovedOn !== undefined || t.afterOathOn !== undefined)) {
    return { field: "afterDeniedOn", message: "Give the day it was approved or the day it was denied, not both." };
  }
  return null;
}

/** One listed row: the days from filing to each step that shows, in the order a case meets them, and its office's code once enough people's rows name it. */
export interface FormRow {
  steps: { id: FormDateId; day: number }[];
  office?: string;
}

/**
 * A listed timeline as its row may be drawn on `today` (an Eastern day), or null when nothing on it may show yet.
 * `showOffice`: the caller has checked that enough people's listed timelines name its office.
 */
export function toFormRow(t: FormDays & { category?: string; afterOffice?: string }, today: string = easternDay(), showOffice = false): FormRow | null {
  const filed = t.afterFiledOn;
  if (!isFormTimeline(t.category) || !filed || !countable(filed, filed, today)) return null;
  const steps = formDates(t.category).flatMap(({ id }) => {
    const on = t[id];
    if (id === "afterFiledOn" || !on || !countable(filed, on, today)) return [];
    const day = daysBetweenOrNull(filed, on);
    return day !== null && day >= 0 ? [{ id, day }] : [];
  });
  return steps.length > 0 ? { steps, ...(showOffice && t.afterOffice ? { office: t.afterOffice } : {}) } : null;
}

/**
 * The rows as a list sends them: the furthest along first, and among those the quickest. Only by what a row says, so the
 * order tells nobody when one was filed or saved.
 */
export function inFormOrder(rows: readonly FormRow[]): FormRow[] {
  const dayOf = (row: FormRow, id: FormDateId) => row.steps.find((s) => s.id === id)?.day ?? Number.MAX_SAFE_INTEGER;
  return [...rows].sort((a, b) => FURTHEST_FIRST.map((id) => dayOf(a, id) - dayOf(b, id)).find((x) => x !== 0) ?? (a.office ?? "").localeCompare(b.office ?? ""));
}
const FURTHEST_FIRST: readonly FormDateId[] = ["afterOathOn", "afterApprovedOn", "afterDeniedOn", "afterInterviewOn", "afterBiometricsOn"];
