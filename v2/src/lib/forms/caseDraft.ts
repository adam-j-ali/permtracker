/**
 * A half-entered case, kept in this browser tab only (sessionStorage: gone when the tab closes) so the idle sign-out or
 * a reload doesn't cost it. A draft is offered only to the account that typed it, within a day, and only over the same
 * starting values: a case changed since, on another device or by DOL's record, would lose those changes to an old draft.
 * Signing out by hand, saving, discarding or leaving the form without saving takes it away.
 */

const PREFIX = "permtracker.caseDraft.";
export const DRAFT_LASTS_MS = 24 * 60 * 60 * 1000;

export interface CaseDraft {
  who: string;
  /** When it was last typed in, in milliseconds. */
  at: number;
  /** The form's starting values, as JSON. */
  base: string;
  /** The form's values, as JSON. */
  form: string;
}

const store = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
};

/** A form's place in the store: its case, or a new one. */
export const draftKey = (caseId: string | undefined): string => PREFIX + (caseId ?? "new");

export function keepDraft(key: string, draft: CaseDraft): void {
  try {
    store()?.setItem(key, JSON.stringify(draft));
  } catch {
    // A full or blocked store keeps no draft; the form works as it does without one.
  }
}

export function dropDraft(key: string): void {
  try {
    store()?.removeItem(key);
  } catch {
    // Nothing kept, nothing to drop.
  }
}

/** The draft to offer, or null. One that's someone else's, past its day or unreadable is dropped on sight. */
export function draftFor(key: string, who: string, base: string, now: number): CaseDraft | null {
  let draft: CaseDraft | null = null;
  try {
    draft = JSON.parse(store()?.getItem(key) ?? "null") as CaseDraft | null;
  } catch {
    draft = null;
  }
  const good =
    !!draft && draft.who === who && typeof draft.form === "string" && typeof draft.at === "number" && now >= draft.at && now - draft.at < DRAFT_LASTS_MS && draft.base === base && draft.form !== base;
  if (!good) dropDraft(key);
  return good ? draft : null;
}

/** Every draft in the tab, for a sign-out by hand. */
export function dropAllDrafts(): void {
  const s = store();
  if (!s) return;
  for (const key of Object.keys(s)) if (key.startsWith(PREFIX)) dropDraft(key);
}
