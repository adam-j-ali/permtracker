/**
 * Moving what's kept under one address to another, for an account whose email changes (convex/emailMove.ts) and for the
 * undo of that change.
 *
 * Alerts, the digest, the news and a few hashed records are filed by address, never by account, so an account that only
 * changed its own email would leave them all mailing the old one. Every table that holds an address is in `EMAIL_TABLES`
 * below, moved or left with the reason; a test reads the schema and fails when one isn't.
 *
 * Two rows that say the same thing become one, and a stop at either address stays a stop.
 */
import { isNotificationRef } from "./notificationHelpers";
import type { Doc, Id, TableNames } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { dropQueued } from "./alertOutboxStore";
import type { AlertKind } from "./alertKinds";
import { bulletinStopped } from "./bulletinDate";
import { followStopped } from "./followRow";
import { consentKey } from "./policyConsentStore";
import { RECEIPTS, ratingKey } from "../alertRatings";
import { alertUsePurpose, alertUseValidator } from "./alertUses";
import { POLICY_CONSENT_VERSION, policyAcceptPurpose } from "./policyConsent";
import { makeUnsubscribeToken, type TokenPurpose } from "./unsubscribeToken";
import { deleteWatch } from "./uscisWatchStore";

/** What happens to each table that holds an address or its hash when an account moves. */
export const EMAIL_TABLES = {
  users: "moved: the account's own email (convex/emailMove.ts)",
  caseStatusAlerts: "moved",
  dolQueueAlerts: "moved",
  bulletinAlerts: "moved",
  employerAlerts: "moved",
  blockAlerts: "moved",
  monthAlerts: "moved",
  postedAlerts: "moved",
  policyAlerts: "moved",
  uscisWatches: "moved",
  newsSubscribers: "moved",
  newsletterSubscribers: "moved",
  permMatchNotices: "moved: what a wage-request alert already told, so nothing is told twice",
  congratsNotes: "moved: one note a person, ever",
  congratsNoteOptOuts: "moved: a no stays a no",
  alertOutbox: "moved: what's still waiting to go; a sent row is history and is pruned",
  alertRecipients: "moved: the day the address was last sent an alert",
  emailRetries: "moved: what's still waiting to go",
  confirmationQueue: "moved: a confirmation still waiting to go",
  marketingEvents: "moved: it's deleted with the account, by the account's address",
  policyConsents: "moved, by hash",
  alertUseConsents: "moved, by hash",
  alertRatings: "moved, by hash",
  siteReviews: "moved, by hash: one person counts once",
  emailMoves: "its own record, 7 days (convex/emailMove.ts)",
  emailMoveCodes: "its own record, 10 minutes (convex/emailMove.ts)",
  firmClaims: "stays: the address is the claim's proof that the person works at the firm",
  reminderRecipients: "stays: an address someone typed for a case's reminders, confirmed by its own inbox",
  clientCaseLinks: "stays: an invitation sent to that address; an accepted one is held by account",
  teamMembers: "stays: an invitation sent to that address; a colleague's place is held by account",
  supportEmails: "stays: past mail",
  contactMessages: "stays: past mail",
} as const satisfies Partial<Record<TableNames, string>>;

/** The follows with a stop on the row, how each knows a second row for the same thing, and what a stop clears. */
const FOLLOWS = {
  caseStatusAlerts: { kind: "case", same: (r: Doc<"caseStatusAlerts">) => r.caseNumber, stop: () => ({ pendingCaseNumber: undefined }) },
  dolQueueAlerts: { kind: "queue", same: (r: Doc<"dolQueueAlerts">) => r.queue ?? "perm", stop: () => ({ pendingFilingMonth: undefined }) },
  bulletinAlerts: { kind: "bulletin", same: (r: Doc<"bulletinAlerts">) => `${r.category}|${r.country}|${r.chart ?? ""}`, stop: bulletinStopped },
  employerAlerts: { kind: "employer", same: (r: Doc<"employerAlerts">) => r.slug, stop: followStopped },
  blockAlerts: { kind: "block", same: (r: Doc<"blockAlerts">) => `${r.block}|${r.form ?? ""}`, stop: () => ({ pendingBlock: undefined, pendingForm: undefined }) },
  monthAlerts: { kind: "month", same: (r: Doc<"monthAlerts">) => r.form, stop: () => ({ pendingMonth: undefined, confirmationOwed: undefined }) },
  postedAlerts: { kind: "posted", same: (r: Doc<"postedAlerts">) => `${r.form}|${r.office ?? ""}`, stop: () => ({ pending: undefined, confirmationOwed: undefined }) },
  policyAlerts: { kind: "policy", same: () => "policy", stop: () => ({ pendingGroups: undefined }) },
  newsSubscribers: { kind: null, same: () => "news", stop: () => ({}) },
  newsletterSubscribers: { kind: null, same: () => "digest", stop: () => ({}) },
} as const satisfies Record<string, { kind: AlertKind | null; same: (r: never) => string; stop: (now: number) => object }>;

type FollowTable = keyof typeof FOLLOWS;
type FollowRow = { _id: Id<"caseStatusAlerts">; email: string; confirmedAt?: number; unsubscribedAt?: number };

/** Mail that belongs to the address it was sent to, whatever happens to the account. */
const STAYS_QUEUED = new Set(["email-moved", "prefs-link"]);

interface Move {
  from: string;
  to: string;
  /** The rows an undo takes back; every row of the address when absent. */
  only?: ReadonlySet<string>;
  now: number;
  secret: string;
}

/** Moves everything filed under `from` to `to`, and answers the ids it moved, which is what an undo takes back. */
export async function moveAddress(ctx: MutationCtx, m: Move): Promise<string[]> {
  const moved: string[] = [];
  const mine = (id: string) => !m.only || m.only.has(id);

  // Read before the case alerts move: a rating is found by the case its address watched.
  await moveRatings(ctx, m, mine, moved);
  for (const table of Object.keys(FOLLOWS) as FollowTable[]) await moveFollows(ctx, m, table, mine, moved);
  await moveWatches(ctx, m, mine, moved);
  await moveHashed(ctx, m, mine, moved);

  const told = await ctx.db.query("permMatchNotices").withIndex("by_email_perm", (q) => q.eq("email", m.from)).collect();
  for (const row of told.filter((r) => mine(r._id))) {
    await ctx.db.patch(row._id, { email: m.to });
    moved.push(row._id);
  }
  const notes = await ctx.db.query("congratsNotes").withIndex("by_email", (q) => q.eq("email", m.from)).collect();
  for (const row of notes.filter((r) => mine(r._id))) {
    await ctx.db.patch(row._id, { email: m.to });
    moved.push(row._id);
  }
  const noes = await ctx.db.query("congratsNoteOptOuts").withIndex("by_email", (q) => q.eq("email", m.from)).collect();
  for (const row of noes.filter((r) => mine(r._id))) {
    await ctx.db.patch(row._id, { email: m.to });
    moved.push(row._id);
  }
  const events = await ctx.db.query("marketingEvents").withIndex("by_email_and_time", (q) => q.eq("email", m.from)).collect();
  for (const row of events.filter((r) => mine(r._id))) {
    await ctx.db.patch(row._id, { email: m.to });
    moved.push(row._id);
  }

  const sent = await ctx.db.query("alertRecipients").withIndex("by_email", (q) => q.eq("email", m.from)).unique();
  if (sent && mine(sent._id)) {
    const twin = await ctx.db.query("alertRecipients").withIndex("by_email", (q) => q.eq("email", m.to)).unique();
    const later = twin && twin.lastSentAt > sent.lastSentAt ? twin : sent;
    if (twin) await ctx.db.delete(twin._id);
    await ctx.db.patch(sent._id, {
      email: m.to,
      lastSentDay: later.lastSentDay,
      lastSentAt: later.lastSentAt,
      emailsSent: sent.emailsSent + (twin?.emailsSent ?? 0),
    });
    moved.push(sent._id);
  }

  await moveWaitingMail(ctx, m, mine);
  return moved;
}

async function moveFollows(ctx: MutationCtx, m: Move, table: FollowTable, mine: (id: string) => boolean, moved: string[]) {
  const { kind, stop } = FOLLOWS[table];
  const same = FOLLOWS[table].same as (r: FollowRow) => string;
  // Every one of these tables has the same index over the same field; the type can't see that through a union.
  const at = async (email: string) =>
    (await ctx.db.query(table as "caseStatusAlerts").withIndex("by_email", (q) => q.eq("email", email)).collect()) as FollowRow[];
  const held = await at(m.to);
  for (const row of (await at(m.from)).filter((r) => mine(r._id))) {
    const twin = held.find((t) => same(t) === same(row));
    let stay = row;
    if (twin) {
      // The confirmed one stays, the account's own when both are.
      stay = row.confirmedAt === undefined && twin.confirmedAt !== undefined ? twin : row;
      const gone = stay === row ? twin : row;
      if (kind) await dropQueued(ctx, gone.email, `${kind}:${gone._id}`);
      await ctx.db.delete(gone._id);
      if (gone !== twin) continue;
    }
    // Only an answered row's stop counts: anyone can type an address into a form.
    const stopped = stay.unsubscribedAt ?? (twin?.confirmedAt !== undefined ? twin.unsubscribedAt : undefined);
    await ctx.db.patch(row._id, { ...(stopped !== undefined ? { ...stop(stopped), unsubscribedAt: stopped } : {}), email: m.to });
    if (stopped !== undefined && kind) await dropQueued(ctx, m.from, `${kind}:${row._id}`);
    moved.push(row._id);
  }
}

/** Receipt watches: a stop deletes the row, so there's no stop to carry, and each receipt's count of watchers stays true. */
async function moveWatches(ctx: MutationCtx, m: Move, mine: (id: string) => boolean, moved: string[]) {
  const at = (email: string) => ctx.db.query("uscisWatches").withIndex("by_email", (q) => q.eq("email", email)).collect();
  const held = await at(m.to);
  for (const row of (await at(m.from)).filter((r) => mine(r._id))) {
    const twin = held.find((t) => t.receipt === row.receipt);
    if (twin) {
      const gone = row.confirmedAt === undefined && twin.confirmedAt !== undefined ? row : twin;
      await dropQueued(ctx, gone.email, `uscis:${gone._id}`);
      await deleteWatch(ctx, gone);
      if (gone === row) continue;
    }
    await ctx.db.patch(row._id, { email: m.to });
    moved.push(row._id);
  }
}

/** The records kept by an address's hash: the policy versions and new uses it agreed to, and who a review counts as. */
async function moveHashed(ctx: MutationCtx, m: Move, mine: (id: string) => boolean, moved: string[]) {
  const [from, to] = await Promise.all([consentKey(m.from), consentKey(m.to)]);
  for (const row of await ctx.db.query("policyConsents").withIndex("by_key_version", (q) => q.eq("key", from)).collect()) {
    if (!mine(row._id)) continue;
    const twin = await ctx.db
      .query("policyConsents")
      .withIndex("by_key_version", (q) => q.eq("key", to).eq("version", row.version))
      .unique();
    if (twin) await ctx.db.delete(twin._id);
    await ctx.db.patch(row._id, {
      key: to,
      acceptedAt: row.acceptedAt ?? twin?.acceptedAt,
      noticeSentAt: row.noticeSentAt ?? twin?.noticeSentAt,
    });
    moved.push(row._id);
  }
  for (const row of await ctx.db.query("alertUseConsents").withIndex("by_key_use", (q) => q.eq("key", from)).collect()) {
    if (!mine(row._id)) continue;
    const twin = await ctx.db
      .query("alertUseConsents")
      .withIndex("by_key_use", (q) => q.eq("key", to).eq("use", row.use))
      .unique();
    if (twin) await ctx.db.delete(twin._id);
    await ctx.db.patch(row._id, {
      key: to,
      shown: Math.max(row.shown, twin?.shown ?? 0),
      agreedAt: row.agreedAt ?? twin?.agreedAt,
    });
    moved.push(row._id);
  }
  for (const row of await ctx.db.query("siteReviews").withIndex("by_rater_key", (q) => q.eq("raterKey", from)).collect()) {
    if (!mine(row._id)) continue;
    await ctx.db.patch(row._id, { raterKey: to, ...(row.email?.trim().toLowerCase() === m.from ? { email: m.to } : {}) });
    moved.push(row._id);
  }
}

/** The ratings this address gave its alerts: found by the cases it follows, since a rating is kept by a hash of both. */
async function moveRatings(ctx: MutationCtx, m: Move, mine: (id: string) => boolean, moved: string[]) {
  const cases = await ctx.db.query("caseStatusAlerts").withIndex("by_email", (q) => q.eq("email", m.from)).collect();
  for (const about of new Set([RECEIPTS, ...cases.map((c) => c.caseNumber)])) {
    const key = await ratingKey(m.from, about);
    const row = await ctx.db.query("alertRatings").withIndex("by_key", (q) => q.eq("key", key)).first();
    if (!row || !mine(row._id)) continue;
    const next = await ratingKey(m.to, about);
    // Rated from both addresses: each stays the rating it was.
    if (await ctx.db.query("alertRatings").withIndex("by_key", (q) => q.eq("key", next)).first()) continue;
    await ctx.db.patch(row._id, { key: next, ...(row.email === undefined ? {} : { email: m.to }) });
    moved.push(row._id);
  }
}

/** Every purpose an address's own mail signs a link for, so a waiting email's links can be signed again for the new one. */
const LINK_PURPOSES: readonly (TokenPurpose | undefined)[] = [
  undefined,
  "prefs",
  "alert-rating",
  "receipt-rating",
  "case-unsubscribe",
  "queue-unsubscribe",
  "bulletin-unsubscribe",
  "employer-unsubscribe",
  "block-unsubscribe",
  "uscis-unsubscribe",
  "case-confirm",
  "queue-confirm",
  "bulletin-confirm",
  "employer-confirm",
  "block-confirm",
  "month-confirm",
  "posted-confirm",
  "policy-confirm",
  "uscis-confirm",
  "digest-confirm",
  policyAcceptPurpose(POLICY_CONSENT_VERSION),
  ...alertUseValidator.members.map((m) => alertUsePurpose(m.value)),
];

/**
 * Mail built for the old address and not sent yet: alerts in the outbox, sends waiting to be tried again, confirmations
 * waiting for room. Each goes to the new address with its links signed for it, so a stop in it works for good.
 */
async function moveWaitingMail(ctx: MutationCtx, m: Move, mine: (id: string) => boolean) {
  const swaps = await Promise.all(
    LINK_PURPOSES.map(async (p) => [await makeUnsubscribeToken(m.from, m.secret, p), await makeUnsubscribeToken(m.to, m.secret, p)] as const),
  );
  const relink = (text: string) => swaps.reduce((out, [old, next]) => out.split(old).join(next), text);
  /** `<kind>:<row id>`, with more after it for some kinds. */
  const about = (ref: string) => mine(ref.split(":")[1] ?? "");

  for (const row of await ctx.db
    .query("alertOutbox")
    .withIndex("by_email_status", (q) => q.eq("email", m.from).eq("status", "queued"))
    .collect()) {
    if (!about(row.ref)) continue;
    await ctx.db.patch(row._id, {
      email: m.to,
      ...(row.html === undefined ? {} : { html: relink(row.html) }),
      ...(row.text === undefined ? {} : { text: relink(row.text) }),
      ...(row.listUnsubscribe === undefined ? {} : { listUnsubscribe: relink(row.listUnsubscribe) }),
      summary: { ...row.summary, url: relink(row.summary.url) },
    });
  }

  for (const row of await ctx.db.query("emailRetries").withIndex("by_to", (q) => q.eq("to", m.from)).collect()) {
    // Account mail carries no alert's ref (a notification's own aside) and always goes with the account.
    if (STAYS_QUEUED.has(row.kind) || (row.refs?.length && !row.refs.some((r) => isNotificationRef(r) || about(r)))) continue;
    const params = JSON.parse(relink(row.payload)) as { to: string | string[] };
    const swap = (to: string) => (to.trim().toLowerCase() === m.from ? m.to : to);
    params.to = Array.isArray(params.to) ? params.to.map(swap) : swap(params.to);
    // A new key: the old one is tied to a send to the old address.
    await ctx.db.patch(row._id, { to: m.to, payload: JSON.stringify(params), idempotencyKey: undefined });
  }

  // An undo leaves these: they were asked for since, or went with a row that's already gone.
  if (m.only) return;
  for (const kind of ["case", "employer", "queue", "bulletin", "digest", "caseList", "uscis", "block", "month", "posted", "policy"] as const) {
    const at = (email: string) =>
      ctx.db.query("confirmationQueue").withIndex("by_kind_email", (q) => q.eq("kind", kind).eq("email", email)).first();
    const row = await at(m.from);
    if (!row) continue;
    if (await at(m.to)) await ctx.db.delete(row._id);
    else {
      const args = JSON.parse(row.payload) as Record<string, unknown>;
      await ctx.db.patch(row._id, { email: m.to, payload: JSON.stringify({ ...args, email: m.to }) });
    }
  }
}
