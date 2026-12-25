/**
 * The forms' lines /uscis-processing-times leads with, and how one form's line is picked out of a quarter's rows. The
 * page and the badges read this one list, so a badge prints the median its page prints.
 */

/** The forms the employment green card runs through, in the order it meets them. */
export const KEY_FORMS: ReadonlyArray<{ form: string; contains?: string; equals?: string; label: string }> = [
  { form: "I-129", label: "I-129 nonimmigrant worker petition" },
  { form: "I-140", label: "I-140 immigrant petition" },
  { form: "I-485", contains: "(Employment)", label: "I-485 adjustment, employment-based" },
  { form: "I-765", contains: "Adjustment", label: "I-765 work permit, with a pending I-485" },
  { form: "I-131", contains: "Advance Parole", label: "I-131 advance parole" },
  { form: "I-824", label: "I-824 action on an approved petition" },
  { form: "I-539", label: "I-539 extend or change status" },
  { form: "I-290B", label: "I-290B appeal or motion" },
  { form: "I-485", contains: "(Family)", label: "I-485 adjustment, family-based" },
  { form: "N-400", equals: "Application for Naturalization", label: "N-400 naturalization" },
];

/** A form page's lead line in a quarter's rows: the figure the form index shows for it. */
export function leadRow<R extends { title: string }>(
  rows: readonly R[],
  page: { lines: readonly { titles: readonly string[] }[] } | undefined,
): R | undefined {
  const line = page?.lines[0];
  return line ? rows.find((r) => line.titles.includes(r.title)) : undefined;
}
