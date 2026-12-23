/**
 * The form a request for evidence (a case's rfeEntries) is on: the I-140 petition, the I-485, or one of the two
 * applications usually filed with it, the work permit's I-765 and the travel document's I-131; on an H-1B or H-2 case,
 * its petition's I-129; and on a family-based case, its petition's I-130 or the I-129F a fiancé(e) came on. An entry that names no form was entered in the case editor's I-140 tab, the only place one
 * could be entered before entries named their form, and is the I-140's.
 *
 * The one rule for which form an entry belongs to: the validators (V-RFE-01 judges an entry against its own form's
 * filing day), the deadlines, the status, the road, the estimates and the home's "To do now" all read it here.
 */
export const RFE_ENTRY_FORMS = ["I-140", "I-485", "I-765", "I-131", "I-129", "I-130", "I-129F"] as const;

export type RfeEntryForm = (typeof RFE_ENTRY_FORMS)[number];

/** The forms a green card case can have a request on. */
export const GREEN_CARD_RFE_FORMS = ["I-140", "I-485", "I-765", "I-131"] as const satisfies readonly RfeEntryForm[];
/**
 * The forms a family-based case can have one on. The I-140's stays: an entry naming no form reads as one, and a family
 * case's from before its petition could be named is the I-130's in all but name.
 */
export const FAMILY_RFE_FORMS = ["I-130", "I-129F", ...GREEN_CARD_RFE_FORMS] as const satisfies readonly RfeEntryForm[];
/** The form an H-1B or H-2 case can have a request on: its petition. */
export const WORK_VISA_RFE_FORMS = ["I-129"] as const satisfies readonly RfeEntryForm[];

/**
 * The forms a case of this kind can have a request on. An entry on any other form (one left from before the case's kind
 * was picked) is never a deadline of the case, a step of it, or a stop on its clock.
 */
export function rfeFormsFor(c: { caseType?: string | null; caseBasis?: string | null }): readonly RfeEntryForm[] {
  if (c.caseType && c.caseType !== "green-card") return WORK_VISA_RFE_FORMS;
  return c.caseBasis === "family" ? FAMILY_RFE_FORMS : GREEN_CARD_RFE_FORMS;
}

/**
 * The work permit's and the travel document's applications: each is decided on its own, so a request on one never moves
 * the case's stage and never touches the I-140's or the I-485's clock, but it has a due date like any other.
 */
export const PERMIT_RFE_FORMS = ["I-765", "I-131"] as const satisfies readonly RfeEntryForm[];

/** What the person calls the thing each form asks for, for a line that names it in plain words. */
export const RFE_FORM_WORDS: Record<RfeEntryForm, string> = {
  "I-140": "I-140",
  "I-485": "I-485",
  "I-765": "work permit (I-765)",
  "I-131": "travel document (I-131)",
  "I-129": "petition (I-129)",
  "I-130": "family petition (I-130)",
  "I-129F": "fiancé(e) petition (I-129F)",
};

/** Those words on one case: a petition's request is kept as the I-140's, whichever form the petition is (petitionFormOf). */
export function rfeFormWords(form: RfeEntryForm, petitionForm: string): string {
  return form === "I-140" ? petitionForm : RFE_FORM_WORDS[form];
}

type Named = { form?: string | null } | null | undefined;

/** The form an entry names, or null when it names none (an entry kept from before entries named one). */
export function namedRfeForm(entry: Named): RfeEntryForm | null {
  const form = entry?.form;
  return (RFE_ENTRY_FORMS as readonly string[]).includes(form ?? "") ? (form as RfeEntryForm) : null;
}

/** The form an entry is on: the one it names, else the I-140's. */
export function rfeFormOf(entry: Named): RfeEntryForm {
  return namedRfeForm(entry) ?? "I-140";
}

/** The entries on one form, in their order. */
export function rfeEntriesOn<T extends { form?: string | null }>(entries: readonly T[] | null | undefined, form: RfeEntryForm): T[] {
  return (entries ?? []).filter((e) => rfeFormOf(e) === form);
}

/** The filing days a request can be judged against, by the case's own field names. */
export interface RfeFilingDays {
  i140FilingDate?: string | null;
  i485FilingDate?: string | null;
  eadFilingDate?: string | null;
  apFilingDate?: string | null;
  /** An OPT case's own I-765 (greenCard.ts OPT_TEXT_FIELDS): its work permit is the case. */
  optFilingDate?: string | null;
  /** An H-4 spouse's own I-765 (greenCard.ts H4_TEXT_FIELDS), the same way. */
  h4FilingDate?: string | null;
  /** A K-1 case's own I-129F (greenCard.ts K1_TEXT_FIELDS). */
  k1FilingDate?: string | null;
  /** An H-1B's petition, and an H-2's (workVisa.ts): the same form. */
  h1bFilingDate?: string | null;
  h2PetitionFilingDate?: string | null;
  /** A family-based case's petition. */
  i130FilingDate?: string | null;
}

/** The day the form a request is on was filed, or null when the case doesn't hold it. */
export function rfeFormFiledOn(form: RfeEntryForm, c: RfeFilingDays): string | null {
  const filed: Record<RfeEntryForm, string | null | undefined> = {
    "I-140": c.i140FilingDate,
    "I-485": c.i485FilingDate,
    "I-765": c.eadFilingDate || c.optFilingDate || c.h4FilingDate,
    "I-131": c.apFilingDate,
    "I-129": c.h1bFilingDate || c.h2PetitionFilingDate,
    "I-130": c.i130FilingDate,
    // Kept by a K-1 case alone; on any other, a request on it is judged by its own days.
    "I-129F": c.k1FilingDate,
  };
  return filed[form] || null;
}

/** How the validators name a request's dates, by its form: the I-140's are plain, as they were before entries named one. */
export const RFE_FIELD_PREFIX: Record<RfeEntryForm, "" | "i485_" | "i765_" | "i131_" | "i129_" | "i130_" | "i129f_"> = {
  "I-140": "",
  "I-485": "i485_",
  "I-765": "i765_",
  "I-131": "i131_",
  "I-129": "i129_",
  "I-130": "i130_",
  "I-129F": "i129f_",
};

/** One request per form as the validators read it: every form's three dates under its own prefix. */
export type RfeValidatorDates = {
  [K in `${(typeof RFE_FIELD_PREFIX)[RfeEntryForm]}rfe_${"received" | "due" | "submitted"}_date`]: string | null;
};

/**
 * One request per form as the validators read it, so one form's request is never judged as another's. `pick` chooses
 * the request out of a form's own entries: the case form judges the one still open, the server the open one or else the
 * last (each in its own mapper). What both of them send the validators.
 */
export function rfeValidatorDates<T extends { form?: string | null; receivedDate?: string; responseDueDate?: string; responseSubmittedDate?: string }>(
  entries: readonly T[] | null | undefined,
  pick: (own: T[]) => T | null | undefined,
): RfeValidatorDates {
  const out: Record<string, string | null> = {};
  for (const form of RFE_ENTRY_FORMS) {
    const one = pick(rfeEntriesOn(entries, form));
    const prefix = RFE_FIELD_PREFIX[form];
    out[`${prefix}rfe_received_date`] = one?.receivedDate || null;
    out[`${prefix}rfe_due_date`] = one?.responseDueDate || null;
    out[`${prefix}rfe_submitted_date`] = one?.responseSubmittedDate || null;
  }
  return out as RfeValidatorDates;
}
