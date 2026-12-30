import type { getClient } from "@sentry/nextjs";

import { hideEmails, redactDeep, redactEmails } from "@convex/lib/redactEmails";
import { redactNumbers } from "@/lib/analyticsRedact";
import { mapStrings } from "@/lib/mapStrings";

/**
 * No email address, share link's key, case number or receipt number (scrubPrivate, below) leaves the browser for Sentry.
 *
 * Email addresses (Nov 4 2026): the backend already replaces each with a short
 * label (convex/lib/sentry.ts), and the browser had still sent the signed-in person's address and name as the
 * Sentry user, plus any address inside a message. The user keeps its id only, and every address in the
 * event's message, exception values, breadcrumbs, request address and extra data becomes the same label
 * (`email#` and six hex digits), so one person's errors still group together.
 */
interface EventLike {
  message?: string;
  exception?: { values?: Array<{ value?: string }> };
  breadcrumbs?: Array<{ message?: string; data?: Record<string, unknown> }>;
  request?: { url?: string };
  extra?: Record<string, unknown>;
  user?: Record<string, unknown>;
}

export async function redactBrowserEvent<E extends EventLike>(event: E): Promise<E> {
  if (event.user) event.user = event.user.id !== undefined ? { id: event.user.id } : {};
  if (typeof event.message === "string") event.message = await redactEmails(event.message);
  for (const ex of event.exception?.values ?? []) {
    if (typeof ex.value === "string") ex.value = await redactEmails(ex.value);
  }
  for (const b of event.breadcrumbs ?? []) {
    if (typeof b.message === "string") b.message = await redactEmails(hideLabels(b.message));
    if (b.data) b.data = (await redactDeep(b.data)) as Record<string, unknown>;
  }
  if (event.request?.url) event.request.url = await redactEmails(event.request.url);
  if (event.extra) event.extra = (await redactDeep(event.extra)) as Record<string, unknown>;
  return scrubPrivate(event);
}

/** A labelled part of a click's path as Sentry writes it: button[aria-label="…"][type="button"] > div. */
const LABEL = /\[(aria-label|title|alt|name)="[\s\S]*?"\](?=\[(?:aria-label|type|name|title|alt)="| > |$)/g;

/**
 * A click's path keeps which attributes the element had and drops what they said (Dec 26 2026): a case card's label is
 * the case's title, which can be a client's name or an employer's.
 */
export function hideLabels(message: string): string {
  return message.replace(LABEL, "[$1]");
}

/**
 * No recruitment record's share key reaches Sentry (Nov 20 2026). The page at /share/recruitment/<key> opens to
 * anyone holding the key, and the Privacy Policy says we keep only a one-way hash of it, but an error, a trace or a
 * log line names the page by its address: the request URL, onRequestError's `extra.path` (src/instrumentation.ts), a
 * navigation breadcrumb, a span's name or `url.full`. Every string in the event, at any depth, has the key replaced by
 * "redacted" (redactNumbers), and the path before it stays, so the page is still recognisable. In place, and
 * returned, for beforeSend, beforeSendSpan, beforeSendLog and whole envelopes alike; an object seen twice is walked
 * once.
 *
 * Nor does a case or receipt number (Dec 24 2026): a lookup's page and the link that carries a number to sign-up hold it
 * in their address, and an error report's trail lists the addresses visited.
 *
 * Nor what a date calculator was sent: /v1/dates/<calculation>'s query string holds the dates of somebody's case or
 * trips, and Sentry also writes it apart from the address (request.query_string, url.query), so an event that names such
 * an address loses those fields too.
 */
export function scrubPrivate<E>(event: E): E {
  let dates = false;
  mapStrings(event, (text) => {
    dates ||= DATES_PATH.test(text);
    return redactNumbers(blankDatesQuery(text));
  });
  if (dates) blankQueryFields(event, 0);
  return event;
}

const DATES_PATH = /\/v1(?:\/|%2F)+dates(?:\/|%2F)/i;
const DATES_QUERY = /(\/v1(?:\/|%2F)+dates(?:\/|%2F)[^\s?#"']*)\?[^\s#"']*/gi;
const blankDatesQuery = (text: string) => text.replace(DATES_QUERY, "$1?redacted");

/** The fields Sentry writes a query string into on its own. */
const QUERY_FIELDS: ReadonlySet<string> = new Set(["query_string", "url.query", "http.query"]);

function blankQueryFields(value: unknown, depth: number): void {
  if (!value || typeof value !== "object" || depth > 16) return;
  for (const [key, held] of Object.entries(value)) {
    if (!QUERY_FIELDS.has(key)) blankQueryFields(held, depth + 1);
    // An envelope writes an attribute as { type, value }.
    else if (held && typeof held === "object" && "value" in held) held.value = "redacted";
    else (value as Record<string, unknown>)[key] = "redacted";
  }
}

/**
 * A log line carries no share key, number or email address (beforeSendLog, browser and server). Sentry waits for
 * no promise there, so an address becomes "email#hidden" rather than its label.
 */
export function scrubLog<L>(log: L): L {
  return mapStrings(log, (text) => hideEmails(redactNumbers(blankDatesQuery(text))));
}

/**
 * Every envelope a Sentry client sends is scrubbed of the same just before it goes, as the last step. beforeSend,
 * beforeSendSpan and beforeSendLog see each item first, but Sentry writes two things into a span envelope after
 * beforeSendSpan has run: each span's `sentry.segment.name`, refreshed to the page span's later name, and the
 * envelope's trace header (`trace.transaction`), read from the live page span. Call once after each Sentry.init.
 */
export function scrubPrivateOnSend(client: ReturnType<typeof getClient>): void {
  client?.on("beforeEnvelope", (envelope) => {
    scrubPrivate(envelope);
  });
}
