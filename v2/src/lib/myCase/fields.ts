/** One fact of a person's own case as the case page edits it (src/lib/myCase/road.ts places each on its step). */
/**
 * How a fact is typed: a case or receipt number, a date, one of the fixed lists (category, country, path, a field's
 * own `choice` list in src/lib/myCase/choices.ts, a consulate, a USCIS field office, the kind of case), a yes or no,
 * free text (an employer, a job title, NVC's case number), a count of days (an OPT road's days counted earlier),
 * or an amount in dollars a year (the wage DOL set and the wage the employer offers).
 */
export type MyCaseFieldKind = "number" | "date" | "category" | "country" | "path" | "choice" | "yesno" | "post" | "text" | "office" | "basis" | "days" | "money";

export interface MyCaseField {
  field: string;
  label: string;
  kind: MyCaseFieldKind;
  value: string | null;
  /** A choice that says something of the person's own case: the privacy mask blurs it, as it does a number or a name. */
  personal?: boolean;
  /** A choice's own list, where MY_CASE_CHOICES can't say it (it depends on the case). */
  choices?: readonly { value: string; label: string }[];
  /** How the value reads on this case, where its choice's own name is wrong for it (an H-4 case with no work permit). */
  reads?: string;
  /** What finds the number in DOL's record when the person doesn't have it: who filed it, and the day. */
  findBy?: { program: "perm" | "pwd"; employer: string | undefined; day: string | undefined };
}

/** The id of a field's tile on a person's own case, for the keyboard to come back to it. */
export const tileId = (field: string): string => `my-case-${field}`;
