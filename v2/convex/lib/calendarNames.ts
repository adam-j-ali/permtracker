/**
 * Whether the name its owner gave a case ("Mom's green card") goes to a calendar outside the app: a Google Calendar
 * event's title, or a private calendar address's. The Privacy Policy says those titles name the employer and the step,
 * and a given name can hold a family member's name, so it waits for its own line: the switch is the Convex env var
 * CALENDAR_CASE_NAMES_OPEN, and anything but "on" is off. The app's own calendar shows the name either way. An event keeps the title it was
 * made with until its case next syncs, as an employer's name does.
 *
 * @module
 */
export function calendarCaseNamesOpen(): boolean {
  return process.env.CALENDAR_CASE_NAMES_OPEN === "on";
}
