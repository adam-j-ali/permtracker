/** One fact of a person's own case as the case page edits it (src/lib/myCase/road.ts places each on its step). */
export type MyCaseFieldKind = "number" | "date" | "category" | "country" | "path";

export interface MyCaseField {
  field: string;
  label: string;
  kind: MyCaseFieldKind;
  value: string | null;
}
