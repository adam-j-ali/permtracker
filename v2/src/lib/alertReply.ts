/**
 * What happened to a sign-up once the server answered: a confirmation email went out, it waits in a short queue, or
 * it started at once (a signed-in account's own proved address, no email).
 *
 * A full confirmation pool queues the request instead of refusing it (convex/confirmationQueue.ts) and says so with
 * `queued: true`. A form that always headed its reply "Check your inbox" would tell someone the email was there while
 * it waited. That flag depends on how busy the site is, never on the address, so it reveals nothing about what one
 * holds. `started` is told only to the signed-in owner of the address (convex/lib/ownAddress.ts).
 */
export type ReplyKind = "sent" | "queued" | "started";

const HEADINGS: Record<ReplyKind, string> = {
  sent: "Check your inbox",
  queued: "Your email is in a short queue",
  started: "It\u2019s on",
};

export const replyHeading = (kind: ReplyKind): string => HEADINGS[kind];

/** Reads the flags off a subscribe reply, whatever else it carries. */
export function replyKind(body: unknown): ReplyKind {
  if (!body || typeof body !== "object") return "sent";
  const { queued, started } = body as { queued?: unknown; started?: unknown };
  return started === true ? "started" : queued === true ? "queued" : "sent";
}
