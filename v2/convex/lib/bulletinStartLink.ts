/**
 * The one-tap link from a certified PERM's email to a visa bulletin alert (convex/bulletinStart.ts opens it). It works
 * for 30 days and once, for the address the email went to. Off until the Privacy Policy says a link in our own email can
 * turn an alert on: BULLETIN_ONE_TAP=on. While it's off the email links the bulletin page's own form.
 */
import { makeExpiringToken } from "./expiringToken";
import { actionUrl } from "./links";
import { MS_PER_DAY } from "./time";

const LINK_DAYS = 30;

export function bulletinOneTapOpen(): boolean {
  return process.env.BULLETIN_ONE_TAP === "on";
}

/** The link for one confirmed address, with the case's priority date to fill in; null while it's off. */
export async function bulletinStartUrl(email: string, secret: string, priorityDate: string | null, now: number): Promise<string | null> {
  if (!bulletinOneTapOpen()) return null;
  const token = await makeExpiringToken(email, secret, "bulletin-start", now + LINK_DAYS * MS_PER_DAY);
  const pd = priorityDate && /^\d{4}-\d{2}-\d{2}$/.test(priorityDate) ? `&pd=${priorityDate}` : "";
  return `${actionUrl("/bulletin-alert/start", token)}${pd}`;
}
