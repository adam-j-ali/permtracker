/**
 * Resend's word that an address can't take mail, read out of a webhook event (POST /resend-inbound, after its
 * signature is checked). Resend's own docs (read Dec 7 2026) say a hard bounce or a spam complaint puts the address on
 * its suppression list, and every later send to it is accepted and then suppressed, never delivered. So each of
 * these is the end of the line for that address, and list mail to it stops (convex/undeliverable.ts):
 *
 * - `email.bounced` with a `Permanent` bounce: the receiving server refused the address for good. A `Transient` or
 *   `Undetermined` bounce (a full inbox, an autoresponder) is left alone: the next email may arrive.
 * - `email.complained`: the person marked our email as spam.
 * - `email.suppressed`: Resend skipped a send because the address is already on its list.
 * - `suppression.added`: the address joined the list, by a bounce, a complaint, or by hand.
 *
 * Pure, so it's tested without a server. Every address is trimmed, lower-cased and shape-checked, and a body names at
 * most MAX_ADDRESSES of them.
 */
import { isPlausibleEmail } from "./emailShape";

export type UndeliverableReason = "bounce" | "complaint" | "suppressed";

/** Addresses one event may turn off: an alert email goes to one person, so a handful is plenty. */
export const MAX_ADDRESSES = 20;

export interface Undeliverable {
  emails: string[];
  reason: UndeliverableReason;
}

function addresses(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
  const out: string[] = [];
  for (const item of list.slice(0, MAX_ADDRESSES)) {
    if (typeof item !== "string") continue;
    // Cut before the shape check: a stranger can't write here (the body is signed), but Resend's own payload is
    // still read as data.
    const email = item.slice(0, 320).trim().toLowerCase();
    if (isPlausibleEmail(email) && !out.includes(email)) out.push(email);
  }
  return out;
}

/** The addresses an event says can't take mail, and why; null for any other event. */
export function undeliverableFrom(body: unknown): Undeliverable | null {
  if (!body || typeof body !== "object") return null;
  const { type, data } = body as { type?: unknown; data?: unknown };
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  let reason: UndeliverableReason;
  let emails: string[];
  switch (type) {
    case "email.bounced": {
      const bounce = d.bounce as { type?: unknown } | undefined;
      if (!bounce || bounce.type !== "Permanent") return null;
      reason = "bounce";
      emails = addresses(d.to);
      break;
    }
    case "email.complained":
      reason = "complaint";
      emails = addresses(d.to);
      break;
    case "email.suppressed":
      reason = "suppressed";
      emails = addresses(d.to);
      break;
    case "suppression.added":
      reason = d.origin === "complaint" ? "complaint" : d.origin === "bounce" ? "bounce" : "suppressed";
      emails = addresses(d.email);
      break;
    default:
      return null;
  }
  return emails.length > 0 ? { emails, reason } : null;
}
