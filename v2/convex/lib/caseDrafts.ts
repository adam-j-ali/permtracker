/**
 * A half-entered case kept in the browser tab, so the idle sign-out doesn't cost it (src/lib/forms/caseDraft.ts).
 *
 * Closed until the Privacy Policy names it: its lines name what the browser keeps (searches, checked cases), and none
 * names a case's own fields. The switch is the Convex env var CASE_DRAFTS_OPEN; anything but "on" is off. The server
 * never receives a draft: it only says whether the form may keep one.
 *
 * @module
 */

/** Whether the case form may keep a draft in the tab: only "on" opens it. Read from its env var, server side. */
export function caseDraftsOpen(): boolean {
  return process.env.CASE_DRAFTS_OPEN === "on";
}
