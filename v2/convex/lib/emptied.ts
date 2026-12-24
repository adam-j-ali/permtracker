/**
 * An emptied box is a cleared field. A screen may send one as null, as "" or as spaces, and an empty string kept on a
 * case reads as a value to anything that asks only whether the field is there. convex/cases.ts applies this to every
 * case it creates, edits, previews or imports, so no screen has to remember it.
 */

/** The three words every case holds, as empty text when unknown (convex/lib/caseLabel.ts names such a case). */
const KEPT_AS_TEXT: ReadonlySet<string> = new Set(["employerName", "beneficiaryIdentifier", "positionTitle"]);

const isBlank = (value: unknown): boolean => typeof value === "string" && value.trim() === "";

/** An edit's arguments with every blank text of a field in `clearable` sent as null, which clears it. */
export function blanksCleared<T extends object>(args: T, clearable: ReadonlySet<string>): T {
  return Object.fromEntries(Object.entries(args).map(([field, value]) => [field, clearable.has(field) && isBlank(value) ? null : value])) as T;
}

/** A new case's fields without the blank ones. */
export function withoutBlanks<T extends object>(args: T): T {
  return Object.fromEntries(Object.entries(args).filter(([field, value]) => KEPT_AS_TEXT.has(field) || !isBlank(value))) as T;
}
