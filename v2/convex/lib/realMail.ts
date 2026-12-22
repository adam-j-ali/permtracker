/**
 * Whether this deployment may email real people. Only production may: a development deployment holds a working mail key
 * and real addresses (the site owner's, and any a test types), so a test save there could email someone.
 *
 * - Production is the deployment whose SITE_URL is the live site. A deployment with any other SITE_URL, or none, sends
 *   nothing: every send answers as if it went, with the id SKIPPED_ID, so the flow being tried carries on.
 * - DEV_SENDS_REAL_MAIL=on lets one development deployment send, for looking at a real email.
 * - With no CONVEX_CLOUD_URL there is no deployment at all (a unit test), and the client is the caller's own.
 *
 * Each path that can reach a mail provider asks here: getResend and the two sign-in code senders (mailClient), the
 * owner's mail Worker (lib/ownerWorker.ts) and the contact list (marketingEmail.ts). realMail.test.ts holds that.
 */
import { Resend } from "resend";

const LIVE_HOST = "permtracker.app";

export const SKIPPED_ID = "skipped:not-production";

export function sendsRealMail(env: Record<string, string | undefined> = process.env): boolean {
  if (!env.CONVEX_CLOUD_URL || env.DEV_SENDS_REAL_MAIL === "on") return true;
  try {
    return new URL(env.SITE_URL ?? "").hostname === LIVE_HOST;
  } catch {
    return false;
  }
}

/** The Resend client: a real one, whose sends go nowhere on a deployment that may not send. */
export function mailClient(key: string): Resend {
  const client = new Resend(key);
  if (sendsRealMail()) return client;
  client.emails.send = (async () => {
    console.warn("[Email] Not sent: this isn't the production deployment (DEV_SENDS_REAL_MAIL=on sends)");
    return { data: { id: SKIPPED_ID }, error: null, headers: null };
  }) as typeof client.emails.send;
  return client;
}
