/**
 * The name a person gave their own case ("Mom's green card"), at the front of that case's alert titles: the app's
 * notifications and their push. It can show on a locked screen, so it's only the given name, never an employer or a
 * person's identifier, and only on a notice that goes to the case's owner. A notice of the owner's own change
 * (caseActivityNotice.ts) isn't an alert and keeps its plain title.
 *
 * Off unless CASE_NAME_IN_TITLES_OPEN=on, which waits for its Privacy Policy line to be live ("If you gave a case a
 * name, that name is in the emails and notifications we send you about it, including the subject line and a
 * notification's title"; src/lib/__tests__/policy-covers-switches.test.ts).
 */
import { givenNameOf } from "./caseLabel";

export function caseNameInTitlesOpen(): boolean {
  return process.env.CASE_NAME_IN_TITLES_OPEN === "on";
}

/** An alert's title for `c`: "Mom's green card: USCIS updated the I-485", or the title alone. */
export function titleForCase(title: string, c: object): string {
  const name = caseNameInTitlesOpen() ? givenNameOf(c).roadName : undefined;
  return name ? `${name}: ${title}` : title;
}
