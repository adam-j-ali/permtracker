/** One fact of a person's own case as the case page edits it (src/lib/myCase/road.ts places each on its step). */
/**
 * How a fact is typed: a case or receipt number, a date, one of the fixed lists (category, country, path, a field's
 * own `choice` list in src/lib/myCase/choices.ts, a consulate, a USCIS field office, the kind of case), a yes or no,
 * or free text (an employer, a job title, NVC's case number).
 */
export type MyCaseFieldKind = "number" | "date" | "category" | "country" | "path" | "choice" | "yesno" | "post" | "text" | "office" | "basis";

export interface MyCaseField {
  field: string;
  label: string;
  kind: MyCaseFieldKind;
  value: string | null;
}
