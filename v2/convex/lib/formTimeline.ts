/**
 * A USCIS form shared on its own: which forms can be, the days each may hold, the order they go in, and what a public row
 * says. A form joins by its entry in FORM_TIMELINES. The save rules are `validateTimeline`'s (./communityTimeline.ts),
 * which reads these. The stored fields begin with `after` because an I-751 and an N-400, the first two, come after the
 * green card.
 *
 * PRIVACY. Each day has a field of its own, so no green card list, count, office page or export can read one. A row
 * gives days from filing, never a date, a month or a country. It says its USCIS office (as AFTER_CARD_OFFICE_OPEN allows), its
 * visa class or whether it's a first request only once ROW_NAMES_AT people's listed timelines say the same. A form with
 * `listed: false` (the waivers and the I-730) is never listed, whatever a save asks. A
 * step waits until it would be past even had the filing been its month's last day (`countable`), the rule every listed timeline
 * follows. No name, A-number, case or receipt number is asked for, and a save keeps none that's sent.
 */

import otherForms from "../../scripts/data/other_forms.json";
import { USCIS_OFFICES } from "../../src/lib/uscisOffices";
import { AFTER_CARD_OFFICE_OPEN, AFTER_CARD_TIMELINES_OPEN, OTHER_FORM_TIMELINES_OPEN, STATUS_TIMELINES_OPEN } from "./formTimelineSwitches";
import { countable } from "./months";
import { firstOutOfOrder } from "./stepOrder";
import { daysBetweenOrNull, easternDay } from "./time";
import { TPS_COUNTRY_CHOICES } from "./tps";

/** How many people's listed timelines have to name a thing before any row does. */
export const ROW_NAMES_AT = 5;

/**
 * The days, in the order a case meets them. `after` names the days each can't come before: the case form's own rules
 * (V-N400-02 to V-N400-04, V-I751-02 and V-I751-03), and a decision never before the interview it follows. Fingerprints
 * can be taken again after an interview, so those two aren't held to an order. Nor are a TPS work permit and the TPS decision:
 * USCIS can give a first-time applicant the permit while the case is pending.
 */
export const FORM_DATES = [
  { id: "afterFiledOn", label: "Filed", short: "Filed", after: [] },
  { id: "afterBiometricsOn", label: "Biometrics taken", short: "Biometrics", after: ["afterFiledOn"] },
  { id: "afterRfeOn", label: "Request for evidence dated", short: "Request for evidence", after: ["afterFiledOn"] },
  { id: "afterInterviewOn", label: "Interview held", short: "Interview", after: ["afterFiledOn"] },
  { id: "afterPermitFiledOn", label: "Work permit filed (I-765)", short: "Work permit filed", after: ["afterFiledOn"] },
  { id: "afterPermitApprovedOn", label: "Work permit approved", short: "Work permit", after: ["afterFiledOn", "afterPermitFiledOn"] },
  { id: "afterApprovedOn", label: "Approved", short: "Approved", after: ["afterFiledOn", "afterRfeOn", "afterInterviewOn"] },
  { id: "afterDeniedOn", label: "Denied", short: "Denied", after: ["afterFiledOn", "afterRfeOn", "afterInterviewOn"] },
  { id: "afterOathOn", label: "Oath of citizenship", short: "Oath", after: ["afterFiledOn", "afterInterviewOn", "afterApprovedOn"] },
] as const satisfies readonly { id: string; label: string; short: string; after: readonly string[] }[];
export type FormDateId = (typeof FORM_DATES)[number]["id"];

/** A TPS or DACA case's first time, or one after it. */
const FORM_ROUNDS = [{ id: "first" }, { id: "renewal" }] as const;
type FormRoundId = (typeof FORM_ROUNDS)[number]["id"];

/** What a timeline holds beside its days, each picked from its own list. `name`: how a refusal calls it. */
export const FORM_ASKS = {
  afterRound: { choices: FORM_ROUNDS, name: "answer about a first time or a renewal" },
  afterCountry: { choices: TPS_COUNTRY_CHOICES.map((c) => ({ id: c.value, label: c.label })), name: "country" },
  afterOffice: { choices: USCIS_OFFICES.map((o) => ({ id: o.code })), name: "USCIS office" },
  afterPetition: { choices: otherForms.classes.i129, name: "visa class" },
  afterStatus: { choices: otherForms.classes.i539, name: "visa class" },
  afterPremium: { choices: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }], name: "answer about premium processing" },
} as const satisfies Record<string, { choices: readonly { id: string; label?: string }[]; name: string }>;
export type FormAskId = keyof typeof FORM_ASKS;

/** Every field such a timeline can have beside its category. */
export type FormTimelineField = FormDateId | FormAskId;

interface FormTimeline {
  /** Both the category a timeline stores and its basis. */
  id: string;
  /** The form's number, which its page's address and title carry. */
  form: string;
  label: string;
  /** One of them, in a sentence: "Waiting on an I-751?" */
  one: string;
  /** What a person files it to do: "To become a US citizen". */
  what: string;
  /** Its own days, of FORM_DATES, in the order the form asks them. */
  dates: readonly FormDateId[];
  /** What it holds beside its days. */
  asks: readonly FormAskId[];
  /** An approval fewer days than this after the filing waits for a person's look (`reviewFlags`). */
  soonest: number;
  /** False for a form that counts only in totals and is never listed. */
  listed?: false;
  /** Whether it can be shared now. A call, so a test that turns the switch turns every reader. */
  open: () => boolean;
}

const TO_THE_DECISION = ["afterFiledOn", "afterBiometricsOn", "afterInterviewOn", "afterApprovedOn", "afterDeniedOn"] as const;
const STATUS_TO_THE_DECISION = ["afterFiledOn", "afterBiometricsOn", "afterRfeOn", "afterApprovedOn", "afterDeniedOn"] as const;

/** The days one of the other forms asks, from the one list of them (scripts/data/other_forms.json). */
const otherDays = (id: string) => otherForms.forms.find((f) => f.id === id)!.dates as readonly FormDateId[];
const otherOpen = () => OTHER_FORM_TIMELINES_OPEN;

/**
 * The forms, each a group of its own. A TPS work permit has a filing day too, since its I-765 can go in after the I-821; a DACA one is
 * filed with the I-821D. DACA's `soonest` is lower because 30 days would hold more than one honest approval in five for a look: 26,836
 * of the 119,048 in the site's receipt sample to Dec 21 2026 came that fast, and 13,431 came within 15.
 */
export const FORM_TIMELINES = [
  { id: "i751", form: "I-751", label: "Form I-751", one: "an I-751", what: "remove the conditions on a green card", dates: TO_THE_DECISION, asks: ["afterOffice"], soonest: 30, open: () => AFTER_CARD_TIMELINES_OPEN },
  { id: "n400", form: "N-400", label: "Form N-400", one: "an N-400", what: "become a US citizen", dates: [...TO_THE_DECISION, "afterOathOn"], asks: ["afterOffice"], soonest: 30, open: () => AFTER_CARD_TIMELINES_OPEN },
  { id: "tps", form: "I-821", label: "TPS (Form I-821)", one: "a TPS case (I-821)", what: "get or keep Temporary Protected Status", dates: [...STATUS_TO_THE_DECISION, "afterPermitFiledOn", "afterPermitApprovedOn"], asks: ["afterRound", "afterCountry"], soonest: 30, open: () => STATUS_TIMELINES_OPEN },
  { id: "daca", form: "I-821D", label: "DACA (Form I-821D)", one: "a DACA case (I-821D)", what: "ask for or renew deferred action for childhood arrivals", dates: [...STATUS_TO_THE_DECISION, "afterPermitApprovedOn"], asks: ["afterRound"], soonest: 15, open: () => STATUS_TIMELINES_OPEN },
  { id: "i90", form: "I-90", label: "Form I-90", one: "an I-90", what: "renew or replace a green card", dates: otherDays("i90"), asks: ["afterOffice"], soonest: 7, open: otherOpen },
  { id: "i129", form: "I-129", label: "Form I-129", one: "an I-129", what: "hire or keep a temporary worker", dates: otherDays("i129"), asks: ["afterPetition", "afterPremium", "afterOffice"], soonest: 1, open: otherOpen },
  { id: "i129f", form: "I-129F", label: "Form I-129F", one: "an I-129F", what: "bring a fiancé(e) to the US", dates: otherDays("i129f"), asks: ["afterOffice"], soonest: 30, open: otherOpen },
  { id: "i131", form: "I-131", label: "Form I-131", one: "an I-131", what: "get a travel document or a reentry permit", dates: otherDays("i131"), asks: ["afterOffice"], soonest: 15, open: otherOpen },
  { id: "i290b", form: "I-290B", label: "Form I-290B", one: "an I-290B", what: "appeal a decision or ask to reopen a case", dates: otherDays("i290b"), asks: ["afterOffice"], soonest: 30, open: otherOpen },
  { id: "i526e", form: "I-526E", label: "Form I-526E", one: "an I-526E", what: "petition as a regional center investor", dates: otherDays("i526e"), asks: ["afterOffice"], soonest: 30, open: otherOpen },
  { id: "i539", form: "I-539", label: "Form I-539", one: "an I-539", what: "extend or change a visa status", dates: otherDays("i539"), asks: ["afterStatus", "afterPremium", "afterOffice"], soonest: 5, open: otherOpen },
  { id: "i601", form: "I-601", label: "Form I-601", one: "an I-601", what: "waive a ground of inadmissibility", dates: otherDays("i601"), asks: ["afterOffice"], soonest: 30, listed: false, open: otherOpen },
  { id: "i601a", form: "I-601A", label: "Form I-601A", one: "an I-601A", what: "waive unlawful presence before leaving", dates: otherDays("i601a"), asks: ["afterOffice"], soonest: 30, listed: false, open: otherOpen },
  { id: "i730", form: "I-730", label: "Form I-730", one: "an I-730", what: "bring a refugee's or asylee's spouse or child", dates: otherDays("i730"), asks: ["afterOffice"], soonest: 30, listed: false, open: otherOpen },
  { id: "i824", form: "I-824", label: "Form I-824", one: "an I-824", what: "act on an approved application or petition", dates: otherDays("i824"), asks: ["afterOffice"], soonest: 30, open: otherOpen },
  { id: "i829", form: "I-829", label: "Form I-829", one: "an I-829", what: "remove the conditions on an investor's green card", dates: otherDays("i829"), asks: ["afterOffice"], soonest: 30, open: otherOpen },
  { id: "n336", form: "N-336", label: "Form N-336", one: "an N-336", what: "ask for a hearing on a denied N-400", dates: otherDays("n336"), asks: ["afterOffice"], soonest: 30, open: otherOpen },
  { id: "n565", form: "N-565", label: "Form N-565", one: "an N-565", what: "replace a naturalization or citizenship certificate", dates: otherDays("n565"), asks: ["afterOffice"], soonest: 30, open: otherOpen },
  { id: "n600", form: "N-600", label: "Form N-600", one: "an N-600", what: "get a certificate of citizenship", dates: otherDays("n600"), asks: ["afterOffice"], soonest: 30, open: otherOpen },
  { id: "n600k", form: "N-600K", label: "Form N-600K", one: "an N-600K", what: "get citizenship for a child living abroad", dates: otherDays("n600k"), asks: ["afterOffice"], soonest: 30, open: otherOpen },
] as const satisfies readonly FormTimeline[];
export type FormTimelineId = (typeof FORM_TIMELINES)[number]["id"];

/** One form's entry, by the category or basis a timeline has; undefined for a green card or asylum one. */
export const formTimeline = (id: string | null | undefined) => FORM_TIMELINES.find((f) => f.id === id);
/** How each form that asks says a first time and one after it: TPS is re-registered, DACA renewed. */
export const ROUND_WORDS: Readonly<Partial<Record<FormTimelineId, Readonly<Record<FormRoundId, string>>>>> = {
  tps: { first: "First time", renewal: "Re-registration" },
  daca: { first: "First request", renewal: "Renewal" },
};
export const isFormTimeline = (id: string | null | undefined): id is FormTimelineId => formTimeline(id) !== undefined;

/** Whether a form is one of the sixteen of scripts/data/other_forms.json, which a sentence naming what can be shared calls "another USCIS form". */
export const isOtherForm = (id: FormTimelineId): boolean => otherForms.forms.some((f) => f.id === id);

/** Whether a timeline of this form can ever be listed. */
export const isListable = (id: FormTimelineId): boolean => (formTimeline(id) as FormTimeline).listed !== false;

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

export type FormDays = Partial<Record<FormDateId, string>>;
/** What a timeline keeps: its days and its picks. */
export type FormAnswers = FormDays & { afterRound?: FormRoundId; afterCountry?: string; afterOffice?: string; afterPetition?: string; afterStatus?: string; afterPremium?: "yes" | "no" };

/** The visa class a timeline gives: an I-129's or an I-539's. */
export const formClass = (t: { afterPetition?: string; afterStatus?: string }): string | undefined => t.afterPetition ?? t.afterStatus;
/** A visa class as a person reads it. */
export const classLabel = (id: string): string | undefined => [...otherForms.classes.i129, ...otherForms.classes.i539].find((c) => c.id === id)?.label;

/** Why the days can't stand together: one before a day it follows, or a denial beside an approval or an oath. Null when they can. */
export function formDaysProblem(t: FormDays): { field: FormDateId; message: string } | null {
  const order = firstOutOfOrder<FormDateId>(FORM_DATES, t);
  if (order) return order;
  if (t.afterDeniedOn !== undefined && (t.afterApprovedOn !== undefined || t.afterOathOn !== undefined)) {
    return { field: "afterDeniedOn", message: "Give the day it was approved or the day it was denied, not both." };
  }
  return null;
}

/** What a listed row says beside its days, each only once enough people's rows say the same: its office's code, its visa class, and whether it's a first request. */
interface FormRowNames {
  office?: string;
  visaClass?: string;
  round?: FormRoundId;
}

/** One listed row: the days from filing to each step that shows, the earliest first. */
export interface FormRow extends FormRowNames {
  steps: { id: FormDateId; day: number }[];
}

/**
 * A listed timeline as its row may be drawn on `today` (an Eastern day), or null when nothing on it may show yet. Two steps of
 * one day keep FORM_DATES' order, so a decision comes after the work permit given with it.
 * `names`: what the caller has checked enough people's listed timelines say. A work permit's own filing day only dates its wait,
 * so no row shows it.
 */
export function toFormRow(t: FormDays & { category?: string }, today: string = easternDay(), names: FormRowNames = {}): FormRow | null {
  const filed = t.afterFiledOn;
  if (!isFormTimeline(t.category) || !isListable(t.category) || !filed || !countable(filed, filed, today)) return null;
  const steps = formDates(t.category).flatMap(({ id }) => {
    const on = t[id];
    if (id === "afterFiledOn" || id === "afterPermitFiledOn" || !on || !countable(filed, on, today)) return [];
    const day = daysBetweenOrNull(filed, on);
    return day !== null && day >= 0 ? [{ id, day }] : [];
  });
  return steps.length > 0 ? { steps: steps.sort((a, b) => a.day - b.day), ...names } : null;
}

/**
 * The rows as a list sends them: the furthest along first, and among those the quickest. Only by what a row says, so the
 * order tells nobody when one was filed or saved.
 */
export function inFormOrder(rows: readonly FormRow[]): FormRow[] {
  const dayOf = (row: FormRow, id: FormDateId) => row.steps.find((s) => s.id === id)?.day ?? Number.MAX_SAFE_INTEGER;
  const named = (row: FormRow) => `${row.office ?? ""}${row.visaClass ?? ""}${row.round ?? ""}`;
  return [...rows].sort((a, b) => FURTHEST_FIRST.map((id) => dayOf(a, id) - dayOf(b, id)).find((x) => x !== 0) ?? named(a).localeCompare(named(b)));
}
const FURTHEST_FIRST: readonly FormDateId[] = ["afterOathOn", "afterApprovedOn", "afterDeniedOn", "afterPermitApprovedOn", "afterInterviewOn", "afterRfeOn", "afterBiometricsOn"];
