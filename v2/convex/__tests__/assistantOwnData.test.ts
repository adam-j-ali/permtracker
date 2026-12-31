/**
 * What the assistant reads of a person's own beyond their own cases (src/lib/ai/ownReads.ts, chatCaseData.queryCases):
 * a team's cases, the cases shared with them and what they follow. Each through the same functions the app's pages use,
 * so a second account, a right taken away or a share ended shows nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext } from "../../test-utils/convex";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { OWN_CASE_ROLE } from "../lib/audience";
import { buildDefaultProfile } from "../lib/userDefaults";

const nobody = { current: null as null | { query: (...a: never[]) => Promise<unknown> } };

vi.mock("convex/nextjs", () => ({
  fetchQuery: (fn: unknown, args: unknown) => (nobody.current!.query as (f: unknown, a: unknown) => Promise<unknown>)(fn, args),
}));
vi.mock("@/lib/db/numberStatuses", () => ({
  readNumberStatuses: async (cases: string[]) => ({ dol: Object.fromEntries(cases.map((n) => [n, { status: "Certified", since: "2026-12-01" }])), receipts: {} }),
}));

// Loaded by path, so Convex's type check doesn't follow it into the site's database code.
type Read = (token: string) => Promise<Record<string, unknown>>;
const [load] = Object.values(import.meta.glob<{ readMyAlerts: Read; readSharedCases: Read }>("../../src/lib/ai/ownReads.ts"));
const { readMyAlerts, readSharedCases } = await load!();

beforeEach(() => {
  vi.stubEnv("TEAM_OPEN", "on");
});
afterEach(() => vi.unstubAllEnvs());

type T = ReturnType<typeof createTestContext>;

async function person(t: T, email: string, role = "Attorney") {
  const p = await createAuthenticatedContext(t, email.split("@")[0]);
  await t.run(async (ctx) => {
    await ctx.db.patch("users", p.userId, { email });
    await ctx.db.insert("userProfiles", { ...buildDefaultProfile(p.userId), jobTitle: role });
    await ctx.db.insert("authAccounts", { userId: p.userId, provider: "password", providerAccountId: email, emailVerified: email });
  });
  return p;
}

const caseRow = (userId: Id<"users">, over: Record<string, unknown> = {}) => ({
  userId,
  employerName: "ACME Robotics",
  beneficiaryIdentifier: "A. Client",
  positionTitle: "Engineer",
  caseStatus: "pwd" as const,
  progressStatus: "working" as const,
  isProfessionalOccupation: true,
  isFavorite: false,
  priorityLevel: "normal" as const,
  calendarSyncEnabled: false,
  recruitmentApplicantsCount: 0,
  additionalRecruitmentMethods: [],
  rfiEntries: [],
  rfeEntries: [],
  notes: [],
  tags: [],
  documents: [],
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

const add = (t: T, userId: Id<"users">, over?: Record<string, unknown>) => t.run((ctx) => ctx.db.insert("cases", caseRow(userId, over) as never)) as Promise<Id<"cases">>;

const names = (r: unknown) => ((r as { cases: { employerName: string }[] }).cases).map((c) => c.employerName).sort();

describe("a team's cases", () => {
  async function team() {
    const t = createTestContext();
    const firm = await person(t, "firm@office.example");
    const colleague = await person(t, "colleague@office.example");
    const stranger = await person(t, "someone@else.example");
    const firmCase = await add(t, firm.userId, { employerName: "FIRM-CLIENT" });
    await add(t, firm.userId, { employerName: "HOLDER-OWN", ownCase: true });
    await add(t, colleague.userId, { employerName: "COLLEAGUE-CASE" });
    const member = await t.run((ctx) =>
      ctx.db.insert("teamMembers", { firmId: firm.userId, memberId: colleague.userId, invitedBy: "Jordan Lee", state: "member", working: true, invitedAt: 1, lastSentAt: 1, sentCount: 1, expiresAt: 9e12, joinedAt: 1 }),
    );
    return { t, firm, colleague, stranger, firmCase, member };
  }

  it("are read as the case list shows them, and say whose they are", async () => {
    const { colleague, stranger } = await team();
    const read = await colleague.query(api.chatCaseData.queryCases, {});
    expect(names(read)).toEqual(["FIRM-CLIENT"]);
    expect(read).toMatchObject({ casesOf: expect.stringContaining("Jordan Lee") });
    expect((read as { cases: object[] }).cases[0]).toMatchObject({ onTheAccountOf: "Jordan Lee" });
    expect(names(await stranger.query(api.chatCaseData.queryCases, {}))).toEqual([]);
  });

  it("keep the bulk changes to the person's own, and refuse a bulk change on the firm's", async () => {
    const { colleague, firmCase } = await team();
    const ids = await colleague.query(api.chatCaseData.queryCases, { idsOnly: true });
    expect(names(ids)).toEqual(["COLLEAGUE-CASE"]);
    expect(ids).toMatchObject({ ownAccountOnly: true });
    expect(await colleague.mutation(api.cases.bulkMark, { ids: [firmCase], isFavorite: true })).toEqual({ successCount: 0, failedCount: 1 });
    await expect(colleague.mutation(api.cases.remove, { id: firmCase })).rejects.toThrow(/do not own/);
  });

  it("go when the place is ended", async () => {
    const { t, colleague, member } = await team();
    await t.run((ctx) => ctx.db.patch("teamMembers", member, { state: "ended" }));
    expect(names(await colleague.query(api.chatCaseData.queryCases, {}))).toEqual(["COLLEAGUE-CASE"]);
  });
});

describe("a case shared with the person", () => {
  async function shared() {
    const t = createTestContext();
    const firm = await person(t, "firm@office.example");
    const client = await person(t, "client@clients.example", OWN_CASE_ROLE);
    const stranger = await person(t, "someone@else.example", OWN_CASE_ROLE);
    const caseId = await add(t, firm.userId, { employerName: "SHARED-CO", beneficiaryIdentifier: "SECRET-NAME", employerFein: "12-3456789", tags: ["SECRET-TAG"] });
    const linkId = await t.run((ctx) =>
      ctx.db.insert("clientCaseLinks", { ownerId: firm.userId, caseId, clientId: client.userId, sharedBy: "Jordan Lee", status: "accepted", invitedAt: 1, lastSentAt: 1, sentCount: 1, expiresAt: 9e12, acceptedAt: 1 }),
    );
    return { t, client, stranger, linkId };
  }
  const readAs = async (who: unknown) => {
    nobody.current = who as never;
    return readSharedCases("token");
  };

  it("is read as its page reads it, the firm's dates called the firm's, and by nobody else", async () => {
    const { client, stranger } = await shared();
    const got = await readAs(client);
    expect(got).toMatchObject({ count: 1, cases: [{ sharedBy: "Jordan Lee", theFirmsCase: { employerName: "SHARED-CO" } }] });
    for (const secret of ["SECRET-NAME", "12-3456789", "SECRET-TAG"]) expect(JSON.stringify(got)).not.toContain(secret);
    expect(await readAs(stranger)).toMatchObject({ count: 0 });
  });

  it("is gone once the link is ended", async () => {
    const { t, client, linkId } = await shared();
    await t.run((ctx) => ctx.db.patch("clientCaseLinks", linkId, { status: "ended" }));
    expect(await readAs(client)).toMatchObject({ count: 0 });
  });
});

describe("what the person follows", () => {
  it("is their own proved address's confirmed follows, with the newest status", async () => {
    const t = createTestContext();
    const me = await person(t, "me@follows.example");
    const other = await person(t, "other@follows.example");
    const follow = (email: string, caseNumber: string, over: Record<string, unknown> = {}) =>
      t.run((ctx) => ctx.db.insert("caseStatusAlerts", { email, caseNumber, confirmedAt: 1, createdAt: 1, ...over } as never));
    await follow("me@follows.example", "G-100-26001-111111");
    await follow("me@follows.example", "G-100-26001-222222", { confirmedAt: undefined });
    await follow("me@follows.example", "G-100-26001-333333", { unsubscribedAt: 2 });
    await follow("other@follows.example", "G-100-26001-444444");

    nobody.current = me as never;
    const got = await readMyAlerts("token");
    expect(got.follows).toEqual([{ what: "Case status alert", which: "G-100-26001-111111", newest: "Certified", statusChangedOn: "2026-12-01" }, expect.objectContaining({ what: "Weekly case summary" })]);
    nobody.current = other as never;
    expect(JSON.stringify(await readMyAlerts("token"))).not.toContain("111111");
  });
});
