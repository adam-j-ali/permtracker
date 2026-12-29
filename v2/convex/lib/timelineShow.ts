/**
 * Whether a case is on the timeline: one switch per case (`cases.showOnTimeline`), read and written by the case form,
 * the case page's menu, the timeline's case picker, the export, the import and the chat.
 *
 * A switch that was never set follows the case: on while it's open, off once it's closed, as the timeline has always
 * shown by default. Set either way, it holds whatever the case's status.
 */

export interface TimelineCase {
  showOnTimeline?: boolean;
  caseStatus: string;
}

/** What an unset switch means for this case: on while it's open. */
function followsTheCase(c: Pick<TimelineCase, "caseStatus">): boolean {
  return c.caseStatus !== "closed";
}

/** True when the case is on the timeline. */
export function onTimeline(c: TimelineCase): boolean {
  return c.showOnTimeline ?? followsTheCase(c);
}

/**
 * The switch a new case stores: off when it was asked off, and otherwise left unset so it follows the case. A new case's
 * form starts with the switch on, which is what an unset switch shows for an open case.
 */
export function timelineSwitchForNewCase(requested: boolean | undefined): false | undefined {
  return requested === false ? false : undefined;
}

/**
 * The switch after an edit, or "keep" to leave the stored one. The form shows `onTimeline(before)` and sends it back with
 * every save, so a value equal to what the timeline already shows is no change: an unset switch stays unset and keeps
 * following the case. A different value is the person's choice and is stored.
 */
export function timelineSwitchForEdit(before: TimelineCase, requested: boolean | undefined): boolean | "keep" {
  if (requested === undefined) return "keep";
  if (requested === onTimeline(before)) return "keep";
  return requested;
}

/** The switch that puts a case on the timeline or takes it off: unset when following the case already does that. */
export function timelineSwitchFor(c: Pick<TimelineCase, "caseStatus">, show: boolean): boolean | undefined {
  return show === followsTheCase(c) ? undefined : show;
}
