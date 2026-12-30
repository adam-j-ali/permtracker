/** A new note's id, apart from the form's schema so a page that only adds a note doesn't carry the schema library. */
import { newEntryId } from "@convex/lib/ids";

export function generateNoteId(): string {
  return newEntryId("note");
}
