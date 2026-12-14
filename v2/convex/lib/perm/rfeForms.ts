/**
 * The form a request for evidence (a case's rfeEntries) is on: the I-140 petition, or the I-485 a person waiting on
 * their own green card records on their road. An entry that names no form was entered in the case editor's I-140 tab,
 * the only place one could be entered before entries named their form, and is the I-140's.
 *
 * The one rule for which form an entry belongs to: the validators (V-RFE-01 judges an entry against its own form's
 * filing day), the status, the road, the estimates and the home's "To do now" all read it here.
 */
export const RFE_ENTRY_FORMS = ["I-140", "I-485"] as const;

export type RfeEntryForm = (typeof RFE_ENTRY_FORMS)[number];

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
