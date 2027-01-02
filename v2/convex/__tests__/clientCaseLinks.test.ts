/**
 * A case one account keeps for a client, shared with the client's own account to read: only the case's own account
 * invites; every limit refuses before anything is written or sent; only the key's hash is stored, and the key works
 * once, for 14 days, and never for the owner; the client reads the case through the link and nothing else, and can't
 * change it; the owner sees only that and when the client accepted; either side ends it; and it goes with its case
 * and with either account. A person sharing their own case goes through the same invitation, behind
 * OWN_CASE_SHARING_OPEN.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LATER_DATES_VERSION, SAVED_FACTS_VERSION } from "../lib/policyConsent";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createAuthenticatedContext } from "../../test-utils/convex";
import { finishScheduledNow, settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { BUDGETS, CLIENT_INVITES_PER_ACCOUNT, windowFor } from "../lib/alertBudgets";
import { OWN_CASE_ROLE } from "../lib/audience";
import {
  CLIENT_CASE_FIELDS,
  CLIENT_READ_WITHOUT_WORDS,
  ENDED_KEEP_MS,
  INVITE_MS,
  LIVE_LINKS_PER_CASE,
  OWN_SHARING_CLOSED,
  hashClientLinkKey,
} from "../lib/clientCaseLinks";
import { buildDefaultProfile } from "../lib/userDefaults";
import { ROWS_PER_CASE } from "../lib/clientCaseLinkStore";
import { purgeAllUserData } from "../lib/deletion";
import { CANT_INVITE, EXPIRED, NOT_VALID, OTHER_ADDRESS, OWN_CASE, USED } from "../clientCaseLinks";

type Sent = { to: string[] | string; subject: string; html?: string; text?: string };
let sent: Sent[] = [];
/** What Resend answers: a send, or a server error that a retry could fix. */
let resendFails = false;

beforeEach(() => {
  sent = [];
  resendFails = false;
  vi.stubEnv("UNSUBSCRIBE_SECRET", "test-secret-for-client-links");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "blocked@example.com");
  vi.stubEnv("DATABASE_URL", "https://example.turso.io");
  vi.stubEnv("DATABASE_AUTH_TOKEN", "stub-token");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: { body?: string }) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      // A case alert's first read of the public mirror: an empty table.
      if (url.pathname.includes("/v2/pipeline")) {
        return new Response(
          JSON.stringify({ results: [{ type: "ok", response: { type: "execute", result: { cols: [], rows: [] } } }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.hostname !== "api.resend.com") throw new Error(`unexpected fetch ${url.href}`);
      if (resendFails) {
        return new Response(JSON.stringify({ name: "internal_server_error", message: "try later", statusCode: 500 }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }
      sent.push(JSON.parse(init?.body ?? "{}") as Sent);
      return new Response(JSON.stringify({ id: `sent-${sent.length}` }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
});
afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const CASE_NUMBER = "G-100-26001-123456";

/** Every value here belongs to the firm's record and must never reach the client's account or the email. */
const PRIVATE = [
  "BENEFICIARY-PRIVATE",
  "FIRM-REF-PRIVATE",
  "FEIN-PRIVATE",
  "NOTE-PRIVATE",
  "DOC-PRIVATE",
  "TAG-PRIVATE",
  "RECRUIT-NOTE-PRIVATE",
  "RECRUIT-SUMMARY-PRIVATE",
  "JOBDESC-PRIVATE",
  "RFI-NOTE-PRIVATE",
  "RFI-TITLE-PRIVATE",
  "METHOD-PRIVATE",
  "NEWSPAPER-PRIVATE",
  "123457",
];

const caseRow = (userId: Id<"users">, over: Record<string, unknown> = {}) => ({
  userId,
  caseNumber: CASE_NUMBER,
  internalCaseNumber: "FIRM-REF-PRIVATE",
  employerName: "ACME Robotics",
  employerFein: "FEIN-PRIVATE",
  beneficiaryIdentifier: "BENEFICIARY-PRIVATE",
  positionTitle: "Robotics Engineer",
  caseStatus: "eta9089" as const,
  progressStatus: "filed" as const,
  pwdFilingDate: "2026-01-05",
  pwdDeterminationDate: "2026-03-02",
  pwdWageAmount: 123457,
  sundayAdNewspaper: "NEWSPAPER-PRIVATE",
  sundayAdJournalName: "NEWSPAPER-PRIVATE",
  eta9089FilingDate: "2026-07-01",
  rfiEntries: [
    { id: "r1", title: "RFI-TITLE-PRIVATE", notes: "RFI-NOTE-PRIVATE", receivedDate: "2026-08-01", responseDueDate: "2026-08-31", createdAt: 1 },
  ],
  rfeEntries: [],
  notes: [{ id: "n1", content: "NOTE-PRIVATE", createdAt: 1, status: "pending" as const }],
  isProfessionalOccupation: true,
  isFavorite: false,
  priorityLevel: "normal" as const,
  tags: ["TAG-PRIVATE"],
  calendarSyncEnabled: false,
  documents: [{ id: "d1", name: "DOC-PRIVATE.pdf", url: "https://x.example/doc", mimeType: "application/pdf", size: 1, uploadedAt: 1 }],
  recruitmentApplicantsCount: 3,
  recruitmentNotes: "RECRUIT-NOTE-PRIVATE",
  recruitmentSummaryCustom: "RECRUIT-SUMMARY-PRIVATE",
  jobDescription: "JOBDESC-PRIVATE",
  additionalRecruitmentMethods: [{ method: "job_fair", date: "2026-04-01", description: "METHOD-PRIVATE" }],
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

type T = ReturnType<typeof trackedTestContext>;

async function verify(t: T, userId: Id<"users">) {
  await t.run(async (ctx) => {
    const user = await ctx.db.get(userId);
    await ctx.db.insert("authAccounts", {
      userId,
      provider: "password",
      providerAccountId: user!.email!,
      emailVerified: user!.email!,
    });
  });
}

const CLIENT_ADDRESS = "client@clients.example";

async function setup(opts: { verified?: boolean } = {}) {
  const t = trackedTestContext();
  const owner = await createAuthenticatedContext(t, "Jordan Lee");
  const client = await createAuthenticatedContext(t, "Sam Client");
  const other = await createAuthenticatedContext(t, "Someone Else");
  if (opts.verified !== false) await verify(t, owner.userId);
  // The invitation is bound to its address: the client's own account is on it, and confirmed.
  await t.run((ctx) => ctx.db.patch("users", client.userId, { email: CLIENT_ADDRESS } as never));
  await verify(t, client.userId);
  const ownerEmail = await t.run(async (ctx) => (await ctx.db.get(owner.userId))!.email!);
  const clientEmail = await t.run(async (ctx) => (await ctx.db.get(client.userId))!.email!);
  const caseId = await t.run((ctx) => ctx.db.insert("cases", caseRow(owner.userId)));
  return { t, owner, client, other, ownerEmail, clientEmail, caseId };
}

const links = (t: T) => t.run((ctx) => ctx.db.query("clientCaseLinks").collect());

/** The key in an invitation email, read off its link. */
function keyIn(mail: Sent): string {
  const m = /\/cases\/shared\/accept#(pcl_[A-Za-z0-9]{40})/.exec(mail.text ?? "");
  if (!m) throw new Error("no key in the email");
  return m[1]!;
}

/** A Google sign-in as Convex Auth's callback records it (its store mutation), Google having verified the address. */
async function googleSignIn(t: T, sub: string, email: string): Promise<Id<"users">> {
  const signature = `sig-${sub}`;
  await t.run((ctx) => ctx.db.insert("authVerifiers", { signature }));
  await t.mutation(internal.auth.store, {
    args: { type: "userOAuth", provider: "google", providerAccountId: sub, profile: { email, emailVerified: true }, signature },
  });
  const account = await t.run((ctx) =>
    ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) => q.eq("provider", "google").eq("providerAccountId", sub))
      .unique(),
  );
  return account!.userId;
}

/** Invite and return the key the email carried. */
async function inviteKey(
  owner: Awaited<ReturnType<typeof setup>>["owner"],
  caseId: Id<"cases">,
  email = CLIENT_ADDRESS,
): Promise<string> {
  const before = sent.length;
  const r = await owner.action(api.clientCaseLinks.invite, { caseId, email });
  expect(r).toEqual({ ok: true, sent: true });
  expect(sent).toHaveLength(before + 1);
  return keyIn(sent[before]!);
}

/** Fill the shared daily pool up to its limit. */
async function fillPool(t: T) {
  const limit = windowFor("clientInvite").limit;
  await t.run(async (ctx) => {
    const now = Date.now();
    for (let i = 0; i < limit; i++) {
      await ctx.db.insert("rateLimits", {
        key: `${BUDGETS.clientInvite.key}:all`,
        timestamp: now,
        identifier: "all",
        action: BUDGETS.clientInvite.key,
      });
    }
  });
}

// ============================================================================
// INVITING
// ============================================================================

describe("inviting a client to see a case", () => {
  it("stores the address lowercased and only the key's hash, and sends one email naming who asked and the case", async () => {
    const { t, owner, caseId, ownerEmail } = await setup();
    const key = await inviteKey(owner, caseId, "  Client@Clients.EXAMPLE ");

    const [row] = await links(t);
    expect(row).toMatchObject({ ownerId: owner.userId, caseId, email: "client@clients.example", status: "invited", sentCount: 1 });
    expect(row!.tokenHash).toBe(await hashClientLinkKey(key));
    // The key itself is stored nowhere: not on the row, not in the retry queue.
    expect(JSON.stringify(row)).not.toContain(key);
    expect(JSON.stringify(await t.run((ctx) => ctx.db.query("emailRetries").collect()))).not.toContain(key);
    expect(row!.expiresAt - row!.invitedAt).toBe(INVITE_MS);

    const mail = sent[0]!;
    expect(mail.to).toBe("client@clients.example");
    expect(mail.subject).toBe("Jordan Lee invited you to see a case on PERM Tracker");
    for (const words of ["Jordan Lee", "Robotics Engineer at ACME Robotics", "/cases/shared/accept#pcl_"]) {
      expect(mail.text, words).toContain(words);
      expect(mail.html, words).toContain(words);
    }
    // The email names the case by its employer and job title only.
    const whole = JSON.stringify(mail);
    for (const secret of [...PRIVATE, CASE_NUMBER, ownerEmail]) expect(whole, secret).not.toContain(secret);
  });

  it("names the account by its own confirmed address when it has no plain name", async () => {
    const { t, owner, caseId, ownerEmail } = await setup();
    await t.run((ctx) => ctx.db.patch(owner.userId, { name: "www.evil.example" }));
    await inviteKey(owner, caseId);
    expect(sent[0]!.subject).toBe(`${ownerEmail} invited you to see a case on PERM Tracker`);
    expect(JSON.stringify(sent[0])).not.toContain("evil.example");
  });

  it("refuses an address that isn't one, the owner's own, and a blocked one, writing and sending nothing", async () => {
    const { t, owner, ownerEmail, caseId } = await setup();
    for (const email of ["not-an-address", ownerEmail.toUpperCase(), "blocked@example.com", "x".repeat(400)]) {
      const r = await owner.action(api.clientCaseLinks.invite, { caseId, email });
      expect(r.ok, email).toBe(false);
    }
    expect(await owner.action(api.clientCaseLinks.invite, { caseId, email: "blocked@example.com" })).toEqual({
      ok: false,
      message: CANT_INVITE,
    });
    expect(await links(t)).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("is the case's own account's alone: another account can't invite to it or see its links", async () => {
    const { t, owner, other, caseId } = await setup();
    await verify(t, other.userId);
    const r = await other.action(api.clientCaseLinks.invite, { caseId, email: "a@clients.example" });
    expect(r.ok).toBe(false);
    await inviteKey(owner, caseId);
    expect(await other.query(api.clientCaseLinks.forCase, { caseId })).toEqual([]);
    const [row] = await links(t);
    await expect(other.mutation(api.clientCaseLinks.end, { linkId: row!._id })).rejects.toThrow();
    const before = sent.length;
    expect(await other.action(api.clientCaseLinks.resend, { linkId: row!._id })).toEqual({ ok: false, message: "That invitation isn't waiting anymore." });
    expect(sent).toHaveLength(before);
    expect(await links(t)).toHaveLength(1);
  });

  it("refuses the sample case, a deleted one, and an account whose own address isn't confirmed", async () => {
    const { t, owner } = await setup();
    const sample = await t.run((ctx) => ctx.db.insert("cases", caseRow(owner.userId, { isSample: true })));
    const deleted = await t.run((ctx) => ctx.db.insert("cases", caseRow(owner.userId, { deletedAt: 5 })));
    for (const caseId of [sample, deleted]) {
      expect((await owner.action(api.clientCaseLinks.invite, { caseId, email: "a@clients.example" })).ok).toBe(false);
    }
    const unconfirmed = await setup({ verified: false });
    const r = await unconfirmed.owner.action(api.clientCaseLinks.invite, { caseId: unconfirmed.caseId, email: "a@clients.example" });
    expect(r).toEqual({ ok: false, message: expect.stringContaining("Confirm your own email address") });
    expect(await links(t)).toEqual([]);
    expect(await links(unconfirmed.t)).toEqual([]);
  });

  it(`holds a case to ${LIVE_LINKS_PER_CASE} live links, and one per address`, async () => {
    const { t, owner, caseId } = await setup();
    await inviteKey(owner, caseId, "a@clients.example");
    const again = await owner.action(api.clientCaseLinks.invite, { caseId, email: "A@clients.example" });
    expect(again).toEqual({ ok: false, message: "You've already invited that address to this case." });
    for (let i = 1; i < LIVE_LINKS_PER_CASE; i++) await inviteKey(owner, caseId, `p${i}@clients.example`);
    const over = await owner.action(api.clientCaseLinks.invite, { caseId, email: "late@clients.example" });
    expect(over).toEqual({ ok: false, message: expect.stringContaining("End a link to invite someone else") });
    expect(await links(t)).toHaveLength(LIVE_LINKS_PER_CASE);
  });

  it(`keeps a case to ${ROWS_PER_CASE} rows, so every read of them is whole: the oldest ended ones make room`, async () => {
    const { t, owner, caseId } = await setup();
    const now = Date.now();
    await t.run(async (ctx) => {
      for (let i = 0; i < ROWS_PER_CASE; i++) {
        await ctx.db.insert("clientCaseLinks", {
          ownerId: owner.userId,
          caseId,
          sharedBy: "Jordan Lee",
          status: "ended",
          endedBy: "expired",
          invitedAt: now - 10_000 + i,
          lastSentAt: now - 10_000 + i,
          sentCount: 1,
          endedAt: now - 5_000 + i,
          expiresAt: now + ENDED_KEEP_MS,
        });
      }
    });
    const oldest = (await links(t))[0]!._id;
    await inviteKey(owner, caseId);
    const after = await links(t);
    expect(after).toHaveLength(ROWS_PER_CASE);
    expect(after.map((r) => r._id)).not.toContain(oldest);
    expect(after.filter((r) => r.status === "invited")).toHaveLength(1);
    expect(await owner.query(api.clientCaseLinks.forCase, { caseId })).toHaveLength(ROWS_PER_CASE);
  });

  it("stops an account at its daily cap, across its cases, and a blocked address spends a try too", async () => {
    const { t, owner } = await setup();
    const n = CLIENT_INVITES_PER_ACCOUNT.limit;
    const first = await t.run((ctx) => ctx.db.insert("cases", caseRow(owner.userId)));
    expect(await owner.action(api.clientCaseLinks.invite, { caseId: first, email: "blocked@example.com" })).toEqual({
      ok: false,
      message: CANT_INVITE,
    });
    for (let i = 0; i < n - 1; i++) {
      const caseId = await t.run((ctx) => ctx.db.insert("cases", caseRow(owner.userId)));
      expect((await owner.action(api.clientCaseLinks.invite, { caseId, email: `p${i}@clients.example` })).ok).toBe(true);
    }
    const caseId = await t.run((ctx) => ctx.db.insert("cases", caseRow(owner.userId)));
    const over = await owner.action(api.clientCaseLinks.invite, { caseId, email: "late@clients.example" });
    expect(over).toEqual({ ok: false, message: expect.stringContaining("tomorrow") });
    expect(await links(t)).toHaveLength(n - 1);
    expect(sent).toHaveLength(n - 1);
  });

  it("charges the shared daily pool, and a full pool refuses with no row, no send and the refusal counted", async () => {
    const { t, owner, caseId } = await setup();
    await fillPool(t);
    const r = await owner.action(api.clientCaseLinks.invite, { caseId, email: "a@clients.example" });
    expect(r).toEqual({ ok: false, message: expect.stringContaining("try again tomorrow") });
    expect(await links(t)).toEqual([]);
    expect(sent).toEqual([]);
    const refusals = await t.run((ctx) => ctx.db.query("budgetRefusals").collect());
    expect(refusals.find((x) => x.pool === "clientInvite")?.count).toBe(1);
  });

  it("charges the pool once per email it sends", async () => {
    const { t, owner, caseId } = await setup();
    await inviteKey(owner, caseId);
    const charged = await t.run((ctx) =>
      ctx.db
        .query("rateLimits")
        .filter((q) => q.eq(q.field("action"), BUDGETS.clientInvite.key))
        .collect(),
    );
    expect(charged).toHaveLength(1);
  });

  it("marks a send that failed, keeps nothing in the retry queue, and lets the owner send it once more with a new key", async () => {
    const { t, owner, caseId } = await setup();
    resendFails = true;
    const r = await owner.action(api.clientCaseLinks.invite, { caseId, email: "a@clients.example" });
    expect(r).toEqual({ ok: true, sent: false });
    const [failed] = await links(t);
    expect(failed!.inviteFailedAt).toBeDefined();
    expect(await t.run((ctx) => ctx.db.query("emailRetries").collect())).toEqual([]);
    expect((await owner.query(api.clientCaseLinks.forCase, { caseId }))[0]).toMatchObject({ inviteFailed: true, canResend: true });

    resendFails = false;
    expect(await owner.action(api.clientCaseLinks.resend, { linkId: failed!._id })).toEqual({ ok: true, sent: true });
    const key = keyIn(sent[0]!);
    const [row] = await links(t);
    expect(row).toMatchObject({ sentCount: 2, tokenHash: await hashClientLinkKey(key) });
    expect(row!.inviteFailedAt).toBeUndefined();
    // Twice is the most one invitation sends.
    const third = await owner.action(api.clientCaseLinks.resend, { linkId: failed!._id });
    expect(third.ok).toBe(false);
    expect(sent).toHaveLength(1);
  });

  it("sending again makes a new key, and the first link stops working", async () => {
    const { t, owner, client, caseId } = await setup();
    const first = await inviteKey(owner, caseId);
    const [row] = await links(t);
    expect(await owner.action(api.clientCaseLinks.resend, { linkId: row!._id })).toEqual({ ok: true, sent: true });
    const second = keyIn(sent[1]!);
    expect(second).not.toBe(first);
    expect(await client.query(api.clientCaseLinks.invitation, { key: first })).toEqual({ state: "invalid" });
    expect(await client.mutation(api.clientCaseLinks.accept, { key: first })).toEqual({ ok: false, message: NOT_VALID });
    expect((await client.mutation(api.clientCaseLinks.accept, { key: second })).ok).toBe(true);
  });
});

// ============================================================================
// ACCEPTING
// ============================================================================

describe("accepting an invitation", () => {
  // The assistant answers from these reads (src/app/api/chat/create-tools.ts, src/lib/greenCard/homeForChat.ts).
  it("gives the client's assistant nothing of the case they were invited to, its notes least of all", async () => {
    const { owner, client, caseId } = await setup();
    expect((await client.mutation(api.clientCaseLinks.accept, { key: await inviteKey(owner, caseId) })).ok).toBe(true);
    expect(await client.query(api.clientCaseLinks.sharedWithMe, {})).toHaveLength(1);

    expect(await client.query(api.cases.get, { id: caseId })).toBeNull();
    expect(await client.query(api.cases.list, {})).toEqual([]);
    expect(await client.query(api.chatCaseData.queryCases, { returnAllFields: true })).toMatchObject({ cases: [], count: 0 });
    expect(await client.query(api.chatCaseData.queryCases, { searchText: "ACME", countOnly: true })).toMatchObject({ count: 0 });
    expect((await client.query(api.caseReceipts.mine, {}))?.receipts).toEqual([]);
    // The owner's own assistant reads it, so the reads above aren't empty for everyone.
    expect(JSON.stringify(await owner.query(api.chatCaseData.queryCases, { returnAllFields: true }))).toContain("NOTE-PRIVATE");
  });

  it("belongs to the address it went to: another account holding a forwarded link is refused", async () => {
    const { t, owner, other, caseId } = await setup();
    await verify(t, other.userId);
    const key = await inviteKey(owner, caseId);
    expect(await other.mutation(api.clientCaseLinks.accept, { key })).toEqual({ ok: false, message: OTHER_ADDRESS });
    expect((await links(t))[0]).toMatchObject({ status: "invited" });
    expect(await other.query(api.clientCaseLinks.sharedWithMe, {})).toEqual([]);
  });

  it("compares addresses strictly: a +tag on a company domain is another mailbox, and is refused", async () => {
    const { t, owner, other, caseId } = await setup();
    await t.run((ctx) => ctx.db.patch("users", other.userId, { email: "alice+x@corp.example" } as never));
    await verify(t, other.userId);
    const key = await inviteKey(owner, caseId, "alice@corp.example");
    expect(await other.mutation(api.clientCaseLinks.accept, { key })).toEqual({ ok: false, message: OTHER_ADDRESS });
  });

  it("reads Gmail as Gmail does: dots and a +tag reach the same inbox", async () => {
    const { t, owner, other, caseId } = await setup();
    await t.run((ctx) => ctx.db.patch("users", other.userId, { email: "alice.client@gmail.com" } as never));
    await verify(t, other.userId);
    const key = await inviteKey(owner, caseId, "AliceClient+firm@googlemail.com");
    expect((await other.mutation(api.clientCaseLinks.accept, { key })).ok).toBe(true);
  });

  it("checks the address a sign-in confirmed, not the profile's: a changed profile address doesn't count", async () => {
    const { t, owner, other, caseId } = await setup();
    await verify(t, other.userId); // confirms the address the account had
    await t.run((ctx) => ctx.db.patch("users", other.userId, { email: "taken@clients.example" } as never));
    const key = await inviteKey(owner, caseId, "taken@clients.example");
    expect(await other.mutation(api.clientCaseLinks.accept, { key })).toEqual({ ok: false, message: OTHER_ADDRESS });
  });

  it("needs the address confirmed: an account on the invited address that never confirmed it is refused", async () => {
    const { t, owner, other, caseId } = await setup();
    await t.run((ctx) => ctx.db.patch("users", other.userId, { email: "unconfirmed@clients.example" } as never));
    const key = await inviteKey(owner, caseId, "unconfirmed@clients.example");
    expect(await other.mutation(api.clientCaseLinks.accept, { key })).toEqual({ ok: false, message: OTHER_ADDRESS });
    expect((await links(t))[0]).toMatchObject({ status: "invited" });
  });

  it("a client signed in on another address is refused, and Google on the invited address opens a second account", async () => {
    const { t, owner, other, caseId } = await setup();
    await verify(t, other.userId);
    const theirRoad = await t.run((ctx) => ctx.db.insert("cases", caseRow(other.userId, { caseNumber: "G-100-26001-654321" })));
    const key = await inviteKey(owner, caseId, "Sam.Client@Clients.example");
    expect(await other.mutation(api.clientCaseLinks.accept, { key })).toEqual({ ok: false, message: OTHER_ADDRESS });

    // An account holds one address, and none had the invited one, so Google on it makes a new account; that one takes
    // the case. The first account and its own case are as they were.
    const second = await googleSignIn(t, "g-client", "sam.client@clients.example");
    expect(second).not.toBe(other.userId);
    expect((await t.withIdentity({ subject: second }).mutation(api.clientCaseLinks.accept, { key })).ok).toBe(true);
    expect(await other.query(api.clientCaseLinks.sharedWithMe, {})).toEqual([]);
    expect((await t.run((ctx) => ctx.db.get(theirRoad)))?.userId).toBe(other.userId);
  });

  it("an account on the invited address that never confirmed it takes the case once Google confirms it, as one account", async () => {
    const { t, owner, other, caseId } = await setup();
    await t.run((ctx) => ctx.db.patch("users", other.userId, { email: "later@clients.example" } as never));
    const key = await inviteKey(owner, caseId, "later@clients.example");
    expect(await other.mutation(api.clientCaseLinks.accept, { key })).toEqual({ ok: false, message: OTHER_ADDRESS });

    expect(await googleSignIn(t, "g-later", "Later@Clients.example")).toBe(other.userId);
    expect((await other.mutation(api.clientCaseLinks.accept, { key })).ok).toBe(true);
    const users = await t.run((ctx) => ctx.db.query("users").withIndex("email", (q) => q.eq("email", "later@clients.example")).collect());
    expect(users).toHaveLength(1);
  });

  it("opening the invitation changes nothing: only the Accept button accepts", async () => {
    const { t, owner, client, caseId } = await setup();
    const key = await inviteKey(owner, caseId);
    const seen = await client.query(api.clientCaseLinks.invitation, { key });
    expect(seen).toMatchObject({ state: "open", inviter: "Jordan Lee", caseLine: "Robotics Engineer at ACME Robotics" });
    // It names the case the way the email did, and nothing more.
    for (const secret of [...PRIVATE, CASE_NUMBER]) expect(JSON.stringify(seen), secret).not.toContain(secret);
    expect((await links(t))[0]).toMatchObject({ status: "invited" });
    expect(await client.query(api.clientCaseLinks.sharedWithMe, {})).toEqual([]);
  });

  it("accepts once, for the account that clicks, and the owner sees only that and when", async () => {
    const { t, owner, client, clientEmail, caseId } = await setup();
    const key = await inviteKey(owner, caseId, "Client@Clients.example");
    const r = await client.mutation(api.clientCaseLinks.accept, { key });
    expect(r.ok).toBe(true);
    const [row] = await links(t);
    expect(row).toMatchObject({ status: "accepted", clientId: client.userId });

    const seen = await owner.query(api.clientCaseLinks.forCase, { caseId });
    expect(seen).toHaveLength(1);
    expect(Object.keys(seen[0]!).sort()).toEqual(
      ["acceptedAt", "canResend", "email", "endedAt", "endedHow", "expiresAt", "invitedAt", "inviteFailed", "lastSentAt", "linkId", "status"].sort(),
    );
    expect(seen[0]).toMatchObject({ status: "accepted", email: clientEmail, acceptedAt: row!.acceptedAt });
    // Nothing of the client's account beyond the address the owner typed: not its id or its name.
    const whole = JSON.stringify(seen);
    for (const secret of [client.userId, "Sam Client"]) expect(whole).not.toContain(secret);
  });

  it("works once: another account gets a plain no, and the same client lands on the case again", async () => {
    const { owner, client, other, caseId } = await setup();
    const key = await inviteKey(owner, caseId);
    const first = await client.mutation(api.clientCaseLinks.accept, { key });
    expect(await other.mutation(api.clientCaseLinks.accept, { key })).toEqual({ ok: false, message: USED });
    expect(await other.query(api.clientCaseLinks.invitation, { key })).toEqual({ state: "used" });
    expect(await client.mutation(api.clientCaseLinks.accept, { key })).toEqual(first);
    expect(await client.query(api.clientCaseLinks.invitation, { key })).toEqual({ state: "yours", linkId: (first as { linkId: string }).linkId });
    expect(await other.query(api.clientCaseLinks.sharedWithMe, {})).toEqual([]);
  });

  it("refuses an expired invitation", async () => {
    const { t, owner, client, caseId } = await setup();
    const key = await inviteKey(owner, caseId);
    const [row] = await links(t);
    await t.run((ctx) => ctx.db.patch(row!._id, { expiresAt: Date.now() - 1 }));
    expect(await client.mutation(api.clientCaseLinks.accept, { key })).toEqual({ ok: false, message: EXPIRED });
    expect((await links(t))[0]).toMatchObject({ status: "invited" });
  });

  it("refuses the owner's own account", async () => {
    const { owner, caseId } = await setup();
    const key = await inviteKey(owner, caseId);
    expect(await owner.mutation(api.clientCaseLinks.accept, { key })).toEqual({ ok: false, message: OWN_CASE });
    expect(await owner.query(api.clientCaseLinks.invitation, { key })).toEqual({ state: "own", caseId });
  });

  it("refuses a key that isn't one, one that matches nothing, and an invitation whose case was deleted", async () => {
    const { owner, client, caseId } = await setup();
    for (const key of ["", "pcl_short", `pcl_${"A".repeat(40)}`, "x".repeat(10_000)]) {
      expect(await client.mutation(api.clientCaseLinks.accept, { key })).toEqual({ ok: false, message: NOT_VALID });
      expect(await client.query(api.clientCaseLinks.invitation, { key })).toEqual({ state: "invalid" });
    }
    const key = await inviteKey(owner, caseId);
    await owner.mutation(api.cases.remove, { id: caseId });
    expect(await client.mutation(api.clientCaseLinks.accept, { key })).toEqual({ ok: false, message: NOT_VALID });
  });

  it("declines with one click: the invitation ends and its address and key are erased", async () => {
    const { t, owner, client, caseId } = await setup();
    const key = await inviteKey(owner, caseId);
    expect(await client.mutation(api.clientCaseLinks.decline, { key })).toEqual({ ok: true });
    const [row] = await links(t);
    expect(row).toMatchObject({ status: "ended", endedBy: "client" });
    expect(row!.email).toBeUndefined();
    expect(row!.tokenHash).toBeUndefined();
    expect(row!.expiresAt - row!.endedAt!).toBe(ENDED_KEEP_MS);
    expect((await owner.query(api.clientCaseLinks.forCase, { caseId }))[0]).toMatchObject({ status: "ended", endedHow: "declined", email: null });
    expect(await client.mutation(api.clientCaseLinks.accept, { key })).toEqual({ ok: false, message: NOT_VALID });
  });
});

// ============================================================================
// WHAT THE CLIENT READS
// ============================================================================

async function accepted() {
  const s = await setup();
  const key = await inviteKey(s.owner, s.caseId);
  const r = await s.client.mutation(api.clientCaseLinks.accept, { key });
  if (!r.ok) throw new Error(r.message);
  return { ...s, key, linkId: r.linkId };
}

describe("the shared case in the client's account", () => {
  it("lists it, and reads only the case's dates, statuses and numbers, never the firm's record", async () => {
    const { client, linkId } = await accepted();
    const list = await client.query(api.clientCaseLinks.sharedWithMe, {});
    expect(list).toEqual([
      expect.objectContaining({ linkId, title: "ACME Robotics", positionTitle: "Robotics Engineer", sharedBy: "Jordan Lee" }),
    ]);

    const view = await client.query(api.clientCaseLinks.sharedCase, { linkId });
    expect(view).not.toBeNull();
    const c = view!.case as Record<string, unknown>;
    expect(c).toMatchObject({ caseNumber: CASE_NUMBER, employerName: "ACME Robotics", eta9089FilingDate: "2026-07-01" });
    // Only the named fields leave, and the requests and recruitment steps lose their words.
    const allowed = new Set<string>([...CLIENT_CASE_FIELDS, "rfiEntries", "rfeEntries", "additionalRecruitmentMethods"]);
    expect(Object.keys(c).filter((k) => !allowed.has(k))).toEqual([]);
    expect(c.rfiEntries).toEqual([{ id: "r1", receivedDate: "2026-08-01", responseDueDate: "2026-08-31", createdAt: 1 }]);
    expect(c.additionalRecruitmentMethods).toEqual([{ method: "job_fair", date: "2026-04-01" }]);
    for (const k of ["userId", "_id", "notes", "documents", "employerFein", "beneficiaryIdentifier", "tags", "pwdWageAmount"]) {
      expect(c, k).not.toHaveProperty(k);
    }
    const whole = JSON.stringify([list, view]);
    for (const secret of PRIVATE) expect(whole, secret).not.toContain(secret);
  });

  it("names the sharing account's law firm only while the switch is on, from its one verified claim, never on a person's own case", async () => {
    const { t, owner, client, linkId } = await accepted();
    const firm = async () => (await client.query(api.clientCaseLinks.sharedCase, { linkId }))!.firm;
    const claim = (slug: string, status: "verified" | "pending_review") =>
      t.run(async (ctx) => {
        const email = (await ctx.db.get(owner.userId))!.email!.toLowerCase();
        const draft = { languages: [], offices: [], focus: [] };
        return ctx.db.insert("firmClaims", { slug, firmName: `Firm ${slug}`, email, domain: "x.test", role: "partner", status, domainFilings: 0, draft, createdAt: 1 });
      });
    const id = await claim("a", "pending_review");
    vi.stubEnv("CLIENT_FIRM_NAME_OPEN", "on");
    const accept = (v: string) => t.run((ctx) => ctx.db.patch(owner.userId, { signupPolicyVersion: v }));
    await accept(SAVED_FACTS_VERSION);
    expect(await firm()).toBeNull();
    await t.run((ctx) => ctx.db.patch(id, { status: "verified" }));
    expect(await firm()).toEqual({ name: "Firm a", slug: "a" });
    // The firm's account hasn't accepted the policy that names this use: its claim stays off its clients' pages.
    await accept(LATER_DATES_VERSION);
    expect(await firm()).toBeNull();
    await accept(SAVED_FACTS_VERSION);
    vi.stubEnv("CLIENT_FIRM_NAME_OPEN", "");
    expect(await firm()).toBeNull();
    vi.stubEnv("CLIENT_FIRM_NAME_OPEN", "on");
    const second = await claim("b", "verified");
    expect(await firm()).toBeNull();
    await t.run(async (ctx) => {
      await ctx.db.delete(second);
      await ctx.db.patch(linkId, { ownShare: true });
    });
    vi.stubEnv("OWN_CASE_SHARING_OPEN", "on");
    expect(await firm()).toBeNull();
    vi.unstubAllEnvs();
  });

  it("says only whether a visa number is available, never the country, and nothing while its switch is off", async () => {
    const { t, owner, client, other, caseId, linkId } = await accepted();
    await t.run((ctx) => ctx.db.patch(caseId, { ebCategory: "EB-2", countryOfBirth: "IN", eta9089FilingDate: "2012-01-05" } as never));
    const finalAction = JSON.stringify({ EB2: { india: "01JUN13" } });
    const read = (who: typeof client, chart?: string) => who.query(internal.clientCaseLinks.visaForLink, { linkId, ...(chart ? { finalAction: chart } : {}) });
    vi.stubEnv("SHARED_VISA_STEP_OPEN", "");
    expect(await read(client, finalAction)).toBeNull();
    vi.stubEnv("SHARED_VISA_STEP_OPEN", "on");
    // Only once the account that gave the country has accepted the policy that names this use.
    await t.run((ctx) => ctx.db.patch(owner.userId, { signupPolicyVersion: LATER_DATES_VERSION }));
    expect(await read(client, finalAction)).toBeNull();
    await t.run((ctx) => ctx.db.patch(owner.userId, { signupPolicyVersion: SAVED_FACTS_VERSION }));
    expect(await read(client)).toBe("unread");
    expect(await read(client, finalAction)).toBe(true);
    await t.run((ctx) => ctx.db.patch(caseId, { eta9089FilingDate: "2020-01-05" }));
    expect(await read(client, finalAction)).toBe(false);
    expect(await read(other, finalAction)).toBeNull();
    await t.run((ctx) => ctx.db.patch(caseId, { caseBasis: "asylum" } as never));
    expect(await read(client, finalAction)).toBeNull();
    const view = await client.query(api.clientCaseLinks.sharedCase, { linkId });
    expect(view!.case).not.toHaveProperty("countryOfBirth");
    vi.unstubAllEnvs();
  });

  it("reads it only through a link that names the caller as its client", async () => {
    const { owner, other, linkId } = await accepted();
    expect(await other.query(api.clientCaseLinks.sharedCase, { linkId })).toBeNull();
    expect(await owner.query(api.clientCaseLinks.sharedCase, { linkId })).toBeNull();
    expect(await other.query(api.clientCaseLinks.sharedCase, { linkId: "not-an-id" })).toBeNull();
  });

  it("is read-only on the server: every change the client tries on the case is refused, and the case is unchanged", async () => {
    const { t, client, caseId, linkId } = await accepted();
    const before = await t.run((ctx) => ctx.db.get(caseId));
    expect(await client.query(api.cases.get, { id: caseId })).toBeNull();
    await expect(client.mutation(api.cases.update, { id: caseId, employerName: "Changed" })).rejects.toThrow();
    await expect(client.mutation(api.cases.update, { id: caseId, jobOrderStartDate: "2026-08-03" })).rejects.toThrow();
    await expect(client.mutation(api.cases.toggleFavorite, { id: caseId })).rejects.toThrow();
    await expect(client.mutation(api.cases.remove, { id: caseId })).rejects.toThrow();
    const r = await client.mutation(api.reminderRecipients.invite, { caseId, email: "x@clients.example" });
    expect(r.ok).toBe(false);
    await verify(t, client.userId);
    expect((await client.action(api.clientCaseLinks.invite, { caseId, email: "y@clients.example" })).ok).toBe(false);
    await expect(client.mutation(api.clientCaseLinks.end, { linkId })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.get(caseId))).toEqual(before);
  });
});

// ============================================================================
// ALERTS
// ============================================================================

describe("the shared case's alerts", () => {
  const alertsFor = (t: T, email: string) =>
    t.run((ctx) => ctx.db.query("caseStatusAlerts").withIndex("by_email", (q) => q.eq("email", email)).collect());

  it("turns DOL's status alert on for the client's own address, and off again", async () => {
    const { t, client, clientEmail, linkId } = await accepted();
    await verify(t, client.userId);
    const on = await client.mutation(api.clientCaseLinks.setAlerts, { linkId, on: true });
    expect(on.ok).toBe(true);
    const [alert] = await alertsFor(t, clientEmail.toLowerCase());
    expect(alert).toMatchObject({ caseNumber: CASE_NUMBER, source: "client-link" });
    expect(alert!.confirmedAt).toBeDefined();
    expect((await client.query(api.clientCaseLinks.sharedCase, { linkId }))!.alerts).toEqual({ caseNumber: CASE_NUMBER, state: "on" });
    expect((await links(t))[0]!.alertNumber).toBe(CASE_NUMBER);

    await client.mutation(api.clientCaseLinks.setAlerts, { linkId, on: false });
    expect((await alertsFor(t, clientEmail.toLowerCase()))[0]!.unsubscribedAt).toBeDefined();
    expect((await client.query(api.clientCaseLinks.sharedCase, { linkId }))!.alerts.state).toBe("off");
    await finishScheduledNow(t);
  });

  it("stops the alert the link turned on when the link ends, and leaves one the client already had", async () => {
    const { t, owner, client, clientEmail, linkId } = await accepted();
    await verify(t, client.userId);
    await client.mutation(api.clientCaseLinks.setAlerts, { linkId, on: true });
    await owner.mutation(api.clientCaseLinks.end, { linkId });
    expect((await alertsFor(t, clientEmail.toLowerCase()))[0]!.unsubscribedAt).toBeDefined();

    // The client watched this number on their own before the second invitation: ending that link leaves it watching.
    await client.mutation(api.caseAlerts.watchMyCase, { caseNumber: CASE_NUMBER });
    const second = await setupInvite(t, owner);
    const r = await client.mutation(api.clientCaseLinks.accept, { key: second.key });
    if (!r.ok) throw new Error(r.message);
    await client.mutation(api.clientCaseLinks.setAlerts, { linkId: r.linkId, on: true });
    await client.mutation(api.clientCaseLinks.leave, { linkId: r.linkId });
    expect((await alertsFor(t, clientEmail.toLowerCase()))[0]!.unsubscribedAt).toBeUndefined();
    await finishScheduledNow(t);
  });

  it("says there's nothing to watch while the case has no DOL number", async () => {
    const { t, client, caseId, linkId } = await accepted();
    await t.run((ctx) => ctx.db.patch(caseId, { caseNumber: undefined }));
    const r = await client.mutation(api.clientCaseLinks.setAlerts, { linkId, on: true });
    expect(r).toEqual({ ok: false, message: expect.stringContaining("no DOL case number yet") });
    expect((await client.query(api.clientCaseLinks.sharedCase, { linkId }))!.alerts).toEqual({ caseNumber: null, state: "off" });
  });

  it("refuses an account the link doesn't name", async () => {
    const { other, linkId } = await accepted();
    await expect(other.mutation(api.clientCaseLinks.setAlerts, { linkId, on: true })).rejects.toThrow();
  });
});

/** A second case of the owner's, invited and its key. */
async function setupInvite(t: T, owner: Awaited<ReturnType<typeof setup>>["owner"]) {
  const caseId = await t.run((ctx) => ctx.db.insert("cases", caseRow(owner.userId)));
  return { caseId, key: await inviteKey(owner, caseId) };
}

// ============================================================================
// ENDING
// ============================================================================

describe("ending the link", () => {
  it("the owner's end deletes it, and the case leaves the client's account at once", async () => {
    const { t, owner, client, linkId } = await accepted();
    await owner.mutation(api.clientCaseLinks.end, { linkId });
    expect(await links(t)).toEqual([]);
    expect(await client.query(api.clientCaseLinks.sharedWithMe, {})).toEqual([]);
    expect(await client.query(api.clientCaseLinks.sharedCase, { linkId })).toBeNull();
  });

  it("the client's leave erases them from it, and the owner's card says only that the link ended", async () => {
    const { t, owner, client, caseId, linkId } = await accepted();
    await client.mutation(api.clientCaseLinks.leave, { linkId });
    expect(await client.query(api.clientCaseLinks.sharedWithMe, {})).toEqual([]);
    expect(await client.query(api.clientCaseLinks.sharedCase, { linkId })).toBeNull();
    const [row] = await links(t);
    expect(row).toMatchObject({ status: "ended", endedBy: "client" });
    for (const field of ["clientId", "email", "tokenHash"] as const) expect(row![field], field).toBeUndefined();
    expect((await owner.query(api.clientCaseLinks.forCase, { caseId }))[0]).toMatchObject({ endedHow: "left", email: null });
    // The owner clears it from the card.
    await owner.mutation(api.clientCaseLinks.end, { linkId });
    expect(await links(t)).toEqual([]);
  });

  it("each side ends only its own way: the client can't use the owner's end, nor the owner the client's leave", async () => {
    const { owner, client, linkId } = await accepted();
    await expect(client.mutation(api.clientCaseLinks.end, { linkId })).rejects.toThrow();
    await expect(owner.mutation(api.clientCaseLinks.leave, { linkId })).rejects.toThrow();
  });
});

// ============================================================================
// DELETION AND EXPIRY
// ============================================================================

describe("deleting the case or either account", () => {
  it("deleting the case deletes its links", async () => {
    const { t, owner, client, caseId } = await accepted();
    await owner.mutation(api.cases.remove, { id: caseId });
    expect(await links(t)).toEqual([]);
    expect(await client.query(api.clientCaseLinks.sharedWithMe, {})).toEqual([]);
  });

  it("deleting the owner's account deletes every link it made", async () => {
    const { t, owner, client } = await accepted();
    await t.run((ctx) => purgeAllUserData(ctx, owner.userId));
    expect(await links(t)).toEqual([]);
    expect(await client.query(api.clientCaseLinks.sharedWithMe, {})).toEqual([]);
  });

  it("deleting the client's account ends its links, and the owner's card says only that", async () => {
    const { t, owner, client, caseId } = await accepted();
    await t.run((ctx) => purgeAllUserData(ctx, client.userId));
    const [row] = await links(t);
    expect(row).toMatchObject({ status: "ended", endedBy: "client" });
    expect(row!.clientId).toBeUndefined();
    expect((await owner.query(api.clientCaseLinks.forCase, { caseId }))[0]).toMatchObject({ endedHow: "left" });
  });
});

describe("expiry", () => {
  it("ends an invitation nobody accepted, erasing its address and key, and deletes an ended link 30 days on", async () => {
    const { t, owner, caseId } = await setup();
    await inviteKey(owner, caseId);
    const [row] = await links(t);
    const later = row!.expiresAt + 1;
    expect(await t.mutation(internal.clientCaseLinks.expireLinks, { now: later })).toEqual({ expired: 1, deleted: 0 });
    const [ended] = await links(t);
    expect(ended).toMatchObject({ status: "ended", endedBy: "expired" });
    expect(ended!.email).toBeUndefined();
    expect(ended!.tokenHash).toBeUndefined();
    expect((await owner.query(api.clientCaseLinks.forCase, { caseId }))[0]).toMatchObject({ endedHow: "expired" });

    expect(await t.mutation(internal.clientCaseLinks.expireLinks, { now: later + ENDED_KEEP_MS - 1 })).toEqual({ expired: 0, deleted: 0 });
    expect(await t.mutation(internal.clientCaseLinks.expireLinks, { now: later + ENDED_KEEP_MS + 1 })).toEqual({ expired: 0, deleted: 1 });
    expect(await links(t)).toEqual([]);
  });

  it("leaves an accepted link alone", async () => {
    const { t } = await accepted();
    await t.mutation(internal.clientCaseLinks.expireLinks, { now: Date.now() + 10 * INVITE_MS });
    expect((await links(t))[0]).toMatchObject({ status: "accepted" });
  });
});

// ============================================================================
// A PERSON SHARING THEIR OWN CASE
// ============================================================================

describe("a person sharing their own case, behind OWN_CASE_SHARING_OPEN", () => {
  const sharing = (on: boolean) => vi.stubEnv("OWN_CASE_SHARING_OPEN", on ? "on" : "");

  /** What a person's own road keeps for their own use alone: none of it may reach the person they invite. */
  const THEIRS = ["ROADNAME-PRIVATE", "OFFICE-PRIVATE", "NVC-PRIVATE", "POST-PRIVATE", "2029-06-30", "COUNTRY-PRIVATE", "CITIZEN-PRIVATE", "2031-01-13", "987654", "2031-01-14", "2031-01-15", "2031-01-16", "8A-venue"];

  /** The setup's owner on the waiting side, sharing their own road, which holds what stays theirs. */
  async function waiting() {
    const s = await setup();
    await s.t.run(async (ctx) => {
      await ctx.db.insert("userProfiles", { ...buildDefaultProfile(s.owner.userId), jobTitle: OWN_CASE_ROLE });
      await ctx.db.patch("cases", s.caseId, {
        ownRoad: true,
        roadName: "ROADNAME-PRIVATE",
        i485FieldOffice: "OFFICE-PRIVATE",
        nvcCaseNumber: "NVC-PRIVATE",
        consularPost: "POST-PRIVATE",
        passportExpirationDate: "2029-06-30",
        countryOfBirth: "COUNTRY-PRIVATE",
        citizenshipCountry: "CITIZEN-PRIVATE",
        asylumJudgeDecisionDate: "2031-01-14",
        asylumRemandDate: "2031-01-15",
        asylumOfficeOutcome: "referred",
        noticeToAppearDate: "2031-01-12",
        judgeOutcome: "absentia",
        visaRefusalDate: "2031-01-11",
        visaRefusalGround: "criminal",
        petitionKind: "KIND-PRIVATE",
        pwdRedeterminationAnsweredDate: "2031-01-10",
        supervisedNoticeDate: "2031-01-09",
        i730ReceiptNumber: "IOE0000000078",
        i730FilingDate: "2031-01-12",
        i730ApprovalDate: "2031-01-13",
        i730DenialDate: "2031-01-14",
        asylumBiometricsDate: "2031-01-15",
        i130InterviewDate: "2031-01-16",
        i907ReceiptNumber: "IOE0000000079",
        courtHearings: [{ id: "hearing-1-a", date: "2031-01-16", kind: "master", adjournment: "8A-venue" }],
        premiumStartDate: "2031-01-13",
        offeredWageAmount: 987654,
      });
    });
    return s;
  }

  const charges = (t: T) => t.run((ctx) => ctx.db.query("rateLimits").collect());
  const mailedToday = (t: T) => t.run(async (ctx) => (await ctx.db.query("emailDays").collect()).reduce((n, d) => n + d.sent, 0));

  it("while off, refuses a waiting owner's invitation in a plain sentence, writing, charging and sending nothing", async () => {
    sharing(false);
    const { t, owner, caseId } = await waiting();
    expect(await owner.query(api.clientCaseLinks.ownSharingOpen, {})).toBe(false);
    expect(await owner.action(api.clientCaseLinks.invite, { caseId, email: CLIENT_ADDRESS })).toEqual({
      ok: false,
      message: OWN_SHARING_CLOSED,
    });
    // A case manager's account holding its own road is sharing the person's own case too.
    const managing = await setup();
    await managing.t.run((ctx) => ctx.db.patch("cases", managing.caseId, { ownRoad: true }));
    expect(await managing.owner.action(api.clientCaseLinks.invite, { caseId: managing.caseId, email: CLIENT_ADDRESS })).toEqual({
      ok: false,
      message: OWN_SHARING_CLOSED,
    });
    for (const x of [t, managing.t]) {
      expect(await links(x)).toEqual([]);
      expect(await charges(x)).toEqual([]);
    }
    expect(sent).toEqual([]);
  });

  it("while on, sends exactly one invitation through sendOrQueue, charges the account's day and the pool once, and says it's their own case", async () => {
    sharing(true);
    const { t, owner, caseId } = await waiting();
    expect(await owner.query(api.clientCaseLinks.ownSharingOpen, {})).toBe(true);
    const key = await inviteKey(owner, caseId);

    const [row] = await links(t);
    expect(row).toMatchObject({ ownerId: owner.userId, caseId, email: CLIENT_ADDRESS, status: "invited", sentCount: 1, ownShare: true });
    expect(row!.tokenHash).toBe(await hashClientLinkKey(key));
    expect(row!.expiresAt - row!.invitedAt).toBe(INVITE_MS);
    expect(sent).toHaveLength(1);
    expect(await mailedToday(t)).toBe(1);
    expect((await charges(t)).map((c) => c.action).sort()).toEqual([BUDGETS.clientInvite.key, "client_invite_account"].sort());

    const mail = sent[0]!;
    expect(mail.subject).toBe("Jordan Lee invited you to see their case on PERM Tracker");
    for (const part of [mail.text, mail.html]) {
      expect(part).toContain("Jordan Lee shared their own case on PERM Tracker with you, to see in your own account.");
      expect(part).not.toContain("keeps this case for you");
    }
    const whole = JSON.stringify(mail);
    for (const secret of [...PRIVATE, ...THEIRS, CASE_NUMBER]) expect(whole, secret).not.toContain(secret);
  });

  it("keeps the flow's answers: a duplicate address and a blocked one answer as they do for a client", async () => {
    sharing(true);
    const { owner, caseId } = await waiting();
    await inviteKey(owner, caseId);
    expect(await owner.action(api.clientCaseLinks.invite, { caseId, email: CLIENT_ADDRESS.toUpperCase() })).toEqual({
      ok: false,
      message: "You've already invited that address to this case.",
    });
    expect(await owner.action(api.clientCaseLinks.invite, { caseId, email: "blocked@example.com" })).toEqual({
      ok: false,
      message: CANT_INVITE,
    });
    expect(sent).toHaveLength(1);
  });

  it("shares only the person's own green card case: never a family member's road, a kind kept for their own use, or an H-1B", async () => {
    sharing(true);
    const { t, owner } = await waiting();
    const spouse = await t.run((ctx) => ctx.db.insert("cases", caseRow(owner.userId, { householdRole: "spouse" })));
    const asylum = await t.run((ctx) => ctx.db.insert("cases", caseRow(owner.userId, { caseBasis: "asylum" })));
    const h1b = await t.run((ctx) => ctx.db.insert("cases", caseRow(owner.userId, { caseType: "h1b", ownVisa: true })));
    const said: string[] = [];
    for (const caseId of [spouse, asylum, h1b]) {
      const r = await owner.action(api.clientCaseLinks.invite, { caseId, email: CLIENT_ADDRESS });
      if (r.ok) throw new Error("shared");
      said.push(r.message);
    }
    expect(said).toEqual([
      "A family member's case can't be shared, because the case has their details. Only your own case can be.",
      "This kind of case stays in your account alone and can't be shared.",
      "Only a green card case can be shared.",
    ]);
    expect(await links(t)).toEqual([]);
    expect(await charges(t)).toEqual([]);
    expect(sent).toEqual([]);
  });

  /** A waiting owner's road, shared and accepted. */
  async function sharedOwn() {
    sharing(true);
    const s = await waiting();
    const key = await inviteKey(s.owner, s.caseId);
    // Opening the invitation accepts nothing: only the Accept button does.
    expect(await s.client.query(api.clientCaseLinks.invitation, { key })).toMatchObject({ state: "open" });
    expect(await s.client.query(api.clientCaseLinks.sharedWithMe, {})).toEqual([]);
    const r = await s.client.mutation(api.clientCaseLinks.accept, { key });
    if (!r.ok) throw new Error(r.message);
    return { ...s, key, linkId: r.linkId };
  }

  it("the person invited reads only the allowlist: never the notes, documents or wage, nor anything kept for the owner's own use", async () => {
    const { client, linkId } = await sharedOwn();
    const view = await client.query(api.clientCaseLinks.sharedCase, { linkId });
    const c = view!.case as Record<string, unknown>;
    expect(c).toMatchObject({ caseNumber: CASE_NUMBER, employerName: "ACME Robotics", eta9089FilingDate: "2026-07-01" });
    const allowed = new Set<string>([...CLIENT_CASE_FIELDS, ...CLIENT_READ_WITHOUT_WORDS]);
    expect(Object.keys(c).filter((k) => !allowed.has(k))).toEqual([]);
    const whole = JSON.stringify([view, await client.query(api.clientCaseLinks.sharedWithMe, {})]);
    for (const secret of [...PRIVATE, ...THEIRS]) expect(whole, secret).not.toContain(secret);
  });

  it("ending it takes the case out of their account at once and stops the alert they turned on", async () => {
    const { t, owner, client, clientEmail, linkId } = await sharedOwn();
    await verify(t, client.userId);
    expect((await client.mutation(api.clientCaseLinks.setAlerts, { linkId, on: true })).ok).toBe(true);
    await owner.mutation(api.clientCaseLinks.end, { linkId });
    expect(await client.query(api.clientCaseLinks.sharedCase, { linkId })).toBeNull();
    expect(await client.query(api.clientCaseLinks.sharedWithMe, {})).toEqual([]);
    const alerts = await t.run((ctx) =>
      ctx.db.query("caseStatusAlerts").withIndex("by_email", (q) => q.eq("email", clientEmail.toLowerCase())).collect(),
    );
    expect(alerts[0]!.unsubscribedAt).toBeDefined();
    await finishScheduledNow(t);
  });

  it("turned off again, a link made while it was on opens nothing and can't be sent again", async () => {
    const { t, owner, client, caseId, linkId } = await sharedOwn();
    const waitingKey = await inviteKey(owner, caseId, "second@clients.example");
    sharing(false);
    expect(await client.query(api.clientCaseLinks.sharedCase, { linkId })).toBeNull();
    expect(await client.query(api.clientCaseLinks.sharedWithMe, {})).toEqual([]);
    expect(await client.query(api.clientCaseLinks.invitation, { key: waitingKey })).toEqual({ state: "invalid" });
    const waitingRow = (await links(t)).find((r) => r.status === "invited")!;
    expect(await owner.action(api.clientCaseLinks.resend, { linkId: waitingRow._id })).toEqual({ ok: false, message: OWN_SHARING_CLOSED });
    expect(sent).toHaveLength(2);
    sharing(true);
    expect(await client.query(api.clientCaseLinks.sharedCase, { linkId })).not.toBeNull();
  });
});

// ============================================================================
// THE CLIENT'S USCIS ACCOUNT BESIDE THE FIRM'S DATES
// ============================================================================

describe("showing the firm what the client's USCIS account says", () => {
  const ON_CASE = "IOE0000000021";
  const LATER = "IOE0000000022";
  const ELSEWHERE = "IOE0000000023";

  async function withReads() {
    vi.stubEnv("FIRM_SEES_ACCOUNT_OPEN", "on");
    const s = await accepted();
    await s.t.run(async (ctx) => {
      await ctx.db.patch("cases", s.caseId, { i485ReceiptNumber: ON_CASE, i485FilingDate: "2026-08-03" });
      const read = (receipt: string, over: Record<string, unknown> = {}) => ({
        userId: s.client.userId, receipt, form: "I-485", status: "Case Was Received", receivedOn: "2026-08-05",
        updates: [{ on: "2026-08-05" }], firstReadAt: 1, readAt: 1, ...over,
      });
      await ctx.db.insert("uscisAccountReads", read(ON_CASE, { silentAt: ["2026-09-01T15:00:00Z"], notices: [{ on: "2026-08-06", title: "NOTICE-PRIVATE" }], office: "NBC" }) as never);
      await ctx.db.insert("uscisAccountReads", read(LATER) as never);
      await ctx.db.insert("uscisAccountReads", read(ELSEWHERE) as never);
    });
    const forFirm = () => s.owner.query(api.clientCaseLinks.accountForFirm, { caseId: s.caseId });
    const forClient = () => s.client.query(api.clientCaseLinks.accountForClient, { linkId: s.linkId });
    const show = (receipts: string[]) => s.client.mutation(api.clientCaseLinks.setAccountShown, { linkId: s.linkId, receipts });
    return { ...s, forFirm, forClient, show };
  }

  it("shows the firm nothing until the client says so, then exactly the rows the client saw, silent updates included", async () => {
    const { forFirm, forClient, show } = await withReads();
    expect(await forFirm()).toEqual([]);
    const preview = (await forClient())!;
    expect(preview.map((r) => [r.receipt, r.shared])).toEqual([[ON_CASE, false]]);
    await show([ON_CASE, ELSEWHERE]);
    const [seen] = await forFirm();
    expect(seen!.receipts).toEqual(preview.map(({ shared: _shared, ...row }) => row));
    expect(seen!.receipts[0]!.firm).toEqual([{ label: "Filed", date: "2026-08-03" }]);
    expect(seen!.receipts[0]!.account.updates[0]).toMatchObject({ on: "2026-09-01", silent: true });
    const whole = JSON.stringify([preview, seen]);
    for (const secret of [ELSEWHERE, LATER, "NOTICE-PRIVATE", "NBC"]) expect(whole, secret).not.toContain(secret);
  });

  it("never shares a receipt the firm adds later until the client agrees to that one", async () => {
    const { t, caseId, forFirm, forClient, show } = await withReads();
    await show([ON_CASE]);
    await t.run((ctx) => ctx.db.patch("cases", caseId, { eadReceiptNumber: LATER }));
    expect((await forFirm())[0]!.receipts.map((r) => r.receipt)).toEqual([ON_CASE]);
    expect((await forClient())!.map((r) => [r.receipt, r.shared])).toEqual([[ON_CASE, true], [LATER, false]]);
  });

  it("stops at once when the client turns it off, leaves, or the switch closes, and off works with the switch closed", async () => {
    const { t, client, linkId, forFirm, show } = await withReads();
    await show([ON_CASE]);
    expect(await forFirm()).toHaveLength(1);
    vi.stubEnv("FIRM_SEES_ACCOUNT_OPEN", "");
    expect(await forFirm()).toEqual([]);
    await expect(show([ON_CASE])).rejects.toThrow(/isn't available/);
    await show([]);
    vi.stubEnv("FIRM_SEES_ACCOUNT_OPEN", "on");
    expect(await forFirm()).toEqual([]);
    await show([ON_CASE]);
    await client.mutation(api.clientCaseLinks.leave, { linkId });
    expect(await forFirm()).toEqual([]);
    expect((await links(t))[0]!.accountReceipts).toBeUndefined();
  });

  it("lists a firm's last update only while the client shows it, and never another account's, an ended link's or a deleted case's", async () => {
    const { t, owner, other, client, linkId, caseId, show } = await withReads();
    const last = () => owner.query(api.firmUpdates.lastUpdatesForFirm, {});
    // Nothing of the client's account until they show it.
    expect(await last()).toEqual([]);
    await show([ON_CASE]);
    expect(await last()).toEqual([{ caseId, lastOn: "2026-09-01", silent: true, code: null, meaning: expect.any(String), week: expect.any(Number), month: expect.any(Number), from: "client", savedOn: null }]);
    expect(await other.query(api.firmUpdates.lastUpdatesForFirm, {})).toEqual([]);
    // An asylum case is still the firm's own case.
    await t.run((ctx) => ctx.db.patch("cases", caseId, { caseBasis: "asylum" }));
    expect(await last()).toHaveLength(1);
    // What the firm saved itself shows with no client at all.
    await show([]);
    await t.run((ctx) => ctx.db.insert("uscisAccountReads", { userId: owner.userId, receipt: ON_CASE, updates: [{ on: "2026-10-02", code: "FTA0" }], firstReadAt: 1, readAt: 1 }));
    expect(await last()).toMatchObject([{ lastOn: "2026-10-02", silent: false, code: "FTA0", from: "firm" }]);
    await show([ON_CASE]);
    expect(await last()).toMatchObject([{ lastOn: "2026-10-02", from: "both", savedOn: "2026-10-02" }]);
    await client.mutation(api.clientCaseLinks.leave, { linkId });
    expect(await last()).toMatchObject([{ from: "firm" }]);
    await t.run((ctx) => ctx.db.patch("cases", caseId, { deletedAt: 1 }));
    expect(await last()).toEqual([]);
  });

  it("is the client's choice alone, and no other account reads either side", async () => {
    const { owner, other, linkId, caseId, show, forFirm } = await withReads();
    for (const who of [owner, other]) {
      await expect(who.mutation(api.clientCaseLinks.setAccountShown, { linkId, receipts: [ON_CASE] })).rejects.toThrow();
      expect(await who.query(api.clientCaseLinks.accountForClient, { linkId })).toBeNull();
    }
    await show([ON_CASE]);
    expect(await other.query(api.clientCaseLinks.accountForFirm, { caseId })).toEqual([]);
    expect(await forFirm()).toHaveLength(1);
  });
});
