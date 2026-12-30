/**
 * Any other USCIS form tracked as a case of its own (basis "other"): which form, the days that form has, the visa class
 * an I-129 or an I-539 names, and what a save may keep. Every form's days and classes come from one list
 * (scripts/data/other_forms.json, and its entry in ./formTimeline.ts, which also holds the order the days go in), so a
 * form joins the list there and here alone.
 *
 * Kept only as its Privacy Policy line says, and only while OTHER_ROAD is on (./roadSwitches.ts). No field holds an
 * A-number, and no deadline is worked out: the case holds the day USCIS asked for more evidence, and no due date. Its
 * days are on the app's own calendar (./ownDates.ts) and in the Monday email, never on a calendar outside the app (no
 * Google Calendar event, no feed row): the line for them names neither.
 */
import otherForms from "../../scripts/data/other_forms.json";
import { isValidISODate } from "./dateValidation";
import { WEEK_NOTE_LEAD_DAYS } from "./digestHelpers";
import { formDates, formTimeline, type FormDateId } from "./formTimeline";
import { OTHER_DATE_FIELDS, OTHER_TEXT_FIELDS, type OtherDateField, type OtherTextField } from "./perm/greenCard";
import { firstOutOfOrder } from "./stepOrder";
import { daysBetween } from "./time";

/**
 * Whether a case on a form USCIS posts by field office (other_forms.json `office`: an N-600, an N-600K) asks which office
 * has it and reads that office's posted time. Off until the Privacy Policy names that use of the office
 * (policy-covers-switches.test.ts). While off nothing asks or reads it, and the time is the span across offices.
 */
export const OTHER_CASE_OFFICE_OPEN = false as boolean;

/** Whether a case on this form asks for its field office; `open` is the switch, passed by a test. */
export const otherFormAsksOffice = (id: unknown, open: boolean = OTHER_CASE_OFFICE_OPEN): boolean =>
  open && otherForms.forms.some((f) => f.id === id && "office" in f);

/** The case's field for each day a form asks. */
export const OTHER_FIELD_OF_DAY: Readonly<Partial<Record<FormDateId, OtherDateField>>> = {
  afterFiledOn: "otherFilingDate",
  afterBiometricsOn: "otherBiometricsDate",
  afterRfeOn: "otherRfeDate",
  afterInterviewOn: "otherInterviewDate",
  afterApprovedOn: "otherApprovalDate",
  afterDeniedOn: "otherDenialDate",
};

/** The days that have come by the time they're entered. An appointment's and an interview's may still be ahead. */
const PAST_ONLY: ReadonlySet<OtherDateField> = new Set(["otherFilingDate", "otherRfeDate", "otherApprovalDate", "otherDenialDate"]);

/** The forms a case can be on, in the list's order: the entry each has in formTimeline.ts. */
export const OTHER_FORMS = otherForms.forms.map((f) => formTimeline(f.id)!);

/** One of those forms by its id, or undefined: an I-751 or an N-400 has a case kind of its own. */
export const otherFormEntry = (id: unknown) => OTHER_FORMS.find((f) => f.id === id);

/** One form's days, in the order a case meets them, with the case field each is kept in. */
export function otherDaysOf(id: unknown): { field: OtherDateField; label: string; short: string; after: readonly string[]; id: FormDateId }[] {
  const entry = otherFormEntry(id);
  if (!entry) return [];
  return formDates(entry.id).flatMap((d) => {
    const field = OTHER_FIELD_OF_DAY[d.id];
    return field ? [{ field, label: d.label, short: d.short, after: d.after, id: d.id }] : [];
  });
}

/** The visa classes a form names (an I-129's, an I-539's), or null for a form that names none. */
export function otherClassesOf(id: unknown): readonly { id: string; label: string }[] | null {
  const entry = otherForms.forms.find((f) => f.id === id);
  return entry && "classes" in entry ? otherForms.classes[entry.classes as keyof typeof otherForms.classes] : null;
}

/** A visa class as a person reads it, on the form that names it. */
export const otherClassLabel = (form: unknown, id: unknown): string | null => otherClassesOf(form)?.find((c) => c.id === id)?.label ?? null;

/**
 * The subtypes of the rows USCIS posts for this form, or for its visa class where it names one (other_forms.json
 * `posted`). None: USCIS posts no time for this kind, or nothing saved says which of the form's rows is this case's.
 */
export function otherPostedSubtypes(id: string, visa: string | null): readonly string[] {
  const form = otherForms.forms.find((f) => f.id === id);
  if (!form) return [];
  const held: object | undefined = "classes" in form ? otherClassesOf(id)?.find((c) => c.id === visa) : form;
  return held && "posted" in held ? (held.posted as string[]) : [];
}

/** The forms and classes that are a kind of case of their own (other_forms.json `kind`), by the id a choice sends. */
const OWN_KINDS = new Map<string, string>(
  [...otherForms.forms, ...Object.values(otherForms.classes).flat()].flatMap((e) => ("kind" in e && e.kind ? [[e.id, e.kind]] : [])),
);

/** The kind of case a picked form or class is offered as instead, while that kind's road is open. */
export const ownKindOf = (id: string): string | undefined => OWN_KINDS.get(id);

export const OTHER_PICK_FORM = "Pick the form this case is on.";
const NOT_OTHER = "Only a case on another USCIS form holds these.";
const NO_REQUEST_LIST = "A request for evidence on this case is kept as the day USCIS asked, not as a request with a due date.";

export type OtherFacts = Partial<Record<OtherTextField, string | null | undefined>> & {
  caseBasis?: string | null;
  rfeEntries?: readonly unknown[] | null;
};

/**
 * What's wrong with a case's form and days as a save leaves them: the field to say it at, and the sentence. `today` is
 * the Eastern day. A case of any other kind holding one of these fields is refused too.
 */
export function otherProblems(c: OtherFacts, today: string): { field: string; message: string }[] {
  const held = OTHER_TEXT_FIELDS.filter((f) => !!c[f]);
  if (c.caseBasis !== "other") return held.length > 0 ? [{ field: held[0]!, message: NOT_OTHER }] : [];
  const entry = otherFormEntry(c.otherForm);
  // A case may wait for its form, as every kind starts empty; nothing else is kept on it until the form is picked.
  if (!entry) return held.length > 0 ? [{ field: "otherForm", message: OTHER_PICK_FORM }] : [];
  const out: { field: string; message: string }[] = [];
  if (c.rfeEntries?.length) out.push({ field: "rfeEntries", message: NO_REQUEST_LIST });
  if (c.otherClass && !otherClassLabel(entry.id, c.otherClass)) {
    out.push({ field: "otherClass", message: `That visa class isn't one an ${entry.form} names.` });
  }
  const days = otherDaysOf(entry.id);
  const asked = new Set<string>(days.map((d) => d.field));
  for (const field of OTHER_DATE_FIELDS) {
    const day = c[field];
    if (!day) continue;
    if (!asked.has(field)) out.push({ field, message: `An ${entry.form} case doesn't keep this day.` });
    else if (!isValidISODate(day)) out.push({ field, message: "This needs a real day (YYYY-MM-DD)" });
    else if (PAST_ONLY.has(field) && day > today) out.push({ field, message: "This day hasn't come yet" });
  }
  const order = firstOutOfOrder<FormDateId>(days, Object.fromEntries(days.flatMap((d) => (c[d.field] ? [[d.id, c[d.field]!]] : []))));
  if (order) out.push({ field: OTHER_FIELD_OF_DAY[order.field]!, message: order.message });
  return out;
}

/**
 * What the Monday email says of a case on another form: an appointment or an interview the person entered that's still
 * to come, from its month ahead (WEEK_NOTE_LEAD_DAYS). Nothing once it's decided.
 */
export function otherWeekLines(c: OtherFacts, today: string, day: (iso: string) => string): string[] {
  if (c.otherApprovalDate || c.otherDenialDate) return [];
  return ([["otherBiometricsDate", "biometrics appointment"], ["otherInterviewDate", "interview"]] as const).flatMap(([field, what]) => {
    const on = c[field];
    const ahead = on ? daysBetween(today, on) : -1;
    return on && ahead >= 0 && ahead <= WEEK_NOTE_LEAD_DAYS ? [`Your ${what} is on ${day(on)}.`] : [];
  });
}

/** The fields a case holds a value in, and nothing else. */
export function otherOf(c: OtherFacts): Partial<Record<OtherTextField, string>> {
  const out: Partial<Record<OtherTextField, string>> = {};
  for (const f of OTHER_TEXT_FIELDS) if (c[f]) out[f] = c[f]!;
  return out;
}
