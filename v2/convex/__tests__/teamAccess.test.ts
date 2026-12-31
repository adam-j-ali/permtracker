/**
 * Whose cases a colleague on a firm's team opens (convex/team.ts, convex/lib/caseAccount.ts): the firm's, never one the
 * holder marked as their own; nothing the moment either side ends it, the firm's account closes or the switch goes off;
 * never a deletion, a share or a setting; and only the person at the invited address, on the side that manages cases.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext } from "../../test-utils/convex";
import { settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { OWN_CASE_ROLE } from "../lib/audience";
import { GROUP_NAME_MAX } from "../lib/groups";
import { ENDED_KEEP_MS, INVITE_MS } from "../lib/clientCaseLinks";
import { purgeAllUserData } from "../lib/deletion";
import { hashTeamKey, TEAM_MAX } from "../lib/team";
import { teamGoesWithAccount } from "../lib/teamStore";
import { buildDefaultProfile } from "../lib/userDefaults";
import { TEAM_ALREADY_ON_ONE, TEAM_EXPIRED, TEAM_NOT_VALID, TEAM_OTHER_ADDRESS, TEAM_USED, TEAM_WAITING_SIDE } from "../team";

const FIRM = "firm@office.example";
const COLLEAGUE = "colleague@office.example";
const OTHER = "someone@else.example";
const PRACTICE = "Attorney";

let sent: { to: string | string[]; subject: string; text?: string; html?: string }[] = [];

beforeEach(() => {
  sent = [];
  vi.stubEnv("TEAM_OPEN", "on");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("UNSUBSCRIBE_SECRET", "test-secret-for-teams");
  vi.stubEnv("BLOCKED_EMAILS", "blocked@example.com");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: { body?: string }) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.hostname !== "api.resend.com") throw new Error(`unexpected fetch ${url.href}`);
      sent.push(JSON.parse(init?.body ?? "{}"));
      return new Response(JSON.stringify({ id: `sent-${sent.length}` }), { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
});
afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

type T = ReturnType<typeof trackedTestContext>;
type Person = Awaited<ReturnType<typeof createAuthenticatedContext>>;

async function person(t: T, email: string, opts: { role?: string; verified?: boolean } = {}): Promise<Person> {
  const p = await createAuthenticatedContext(t, email.split("@")[0]);
  await t.run(async (ctx) => {
    await ctx.db.patch("users", p.userId, { email });
    await ctx.db.insert("userProfiles", { ...buildDefaultProfile(p.userId), jobTitle: opts.role ?? PRACTICE });
    if (opts.verified !== false) {
      await ctx.db.insert("authAccounts", { userId: p.userId, provider: "password", providerAccountId: email, emailVerified: email });
    }
  });
  return p;
}

const caseRow = (userId: Id<"users">, over: Record<string, unknown> = {}) => ({
  userId,
  employerName: "ACME Robotics",
  beneficiaryIdentifier: "A. Client",
  positionTitle: "Robotics Engineer",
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

/** Invite `email` to the firm's team and return the key the email carried. */
async function inviteKey(firm: Person, email: string): Promise<string> {
  const before = sent.length;
  expect(await firm.action(api.team.invite, { email })).toEqual({ ok: true, sent: true });
  expect(sent).toHaveLength(before + 1);
  return /\/cases\/team\/accept#(ptm_[A-Za-z0-9]{40})/.exec(sent[before]!.text ?? "")![1]!;
}

async function setup() {
  const t = trackedTestContext();
  const firm = await person(t, FIRM);
  const colleague = await person(t, COLLEAGUE);
  const add = (userId: Id<"users">, over?: Record<string, unknown>) => t.run((ctx) => ctx.db.insert("cases", caseRow(userId, over) as never));
  const client = await add(firm.userId);
  const holderOwn = await add(firm.userId, { employerName: "HOLDER-OWN", ownCase: true });
  const theirs = await add(colleague.userId, { employerName: "COLLEAGUE-CASE" });
  return { t, firm, colleague, client, holderOwn, theirs, rows: () => t.run((ctx) => ctx.db.query("teamMembers").collect()) };
}

async function joined() {
  const s = await setup();
  expect(await s.colleague.mutation(api.team.accept, { key: await inviteKey(s.firm, COLLEAGUE) })).toEqual({ ok: true });
  return s;
}
type Joined = Awaited<ReturnType<typeof joined>>;

/** The employers the colleague's own notices name, as the bell and the notices page read them. */
async function noticedCases(s: Joined) {
  const { notifications } = await s.colleague.query(api.notifications.getNotifications, {});
  return [...notifications, ...(await s.colleague.query(api.notifications.getRecentNotifications, {}))].map((n) => n.caseInfo?.employerName);
}

/** The colleague is back to their own account: the firm's case opens nowhere and takes no change. */
async function expectOut(s: Joined) {
  expect(await noticedCases(s)).not.toContain("ACME Robotics");
  const list = await s.colleague.query(api.cases.list, {});
  expect(list.map((c) => c.employerName)).toEqual(["COLLEAGUE-CASE"]);
  expect(await s.colleague.query(api.cases.get, { id: s.client })).toBeNull();
  await expect(s.colleague.mutation(api.cases.update, { id: s.client, positionTitle: "changed" })).rejects.toThrow(/Access denied/);
  expect((await s.t.run((ctx) => ctx.db.get("cases", s.client)))?.positionTitle).toBe("Robotics Engineer");
}

describe("what a colleague opens", () => {
  it("is the firm's cases, less any the holder marked as their own, and their own again on a switch", async () => {
    const s = await joined();
    expect((await s.colleague.query(api.cases.list, {})).map((c) => c.employerName)).toEqual(["ACME Robotics"]);
    expect(await s.colleague.query(api.cases.get, { id: s.client })).toMatchObject({ employerName: "ACME Robotics", colleague: true });
    expect(await s.colleague.query(api.cases.get, { id: s.holderOwn })).toBeNull();
    await expect(s.colleague.mutation(api.cases.update, { id: s.holderOwn, positionTitle: "x" })).rejects.toThrow(/Access denied/);
    const wide = await s.colleague.query(api.cases.listFiltered, { pageSize: 0 });
    expect(JSON.stringify(wide)).not.toContain("HOLDER-OWN");
    expect(await s.colleague.query(api.cases.listByIds, { ids: [s.client, s.holderOwn] })).toHaveLength(1);

    await s.colleague.mutation(api.team.workOn, { team: false });
    expect((await s.colleague.query(api.cases.list, {})).map((c) => c.employerName)).toEqual(["COLLEAGUE-CASE"]);
    // A link to one of the firm's cases still opens it.
    expect(await s.colleague.query(api.cases.get, { id: s.client })).not.toBeNull();
  });

  it("is never the other way round: the holder sees nothing of the colleague's own account", async () => {
    const s = await joined();
    expect(JSON.stringify(await s.firm.query(api.cases.list, {}))).not.toContain("COLLEAGUE-CASE");
    expect(await s.firm.query(api.cases.get, { id: s.theirs })).toBeNull();
  });

  it("a change and a new case are the firm's, with the colleague named beside them", async () => {
    const s = await joined();
    await s.colleague.mutation(api.cases.update, { id: s.client, positionTitle: "Senior Engineer" });
    const made = await s.colleague.mutation(api.cases.create, { employerName: "New Employer", positionTitle: "Engineer", beneficiaryIdentifier: "B. Client" } as never);
    const madeId = (typeof made === "string" ? made : (made as { id: Id<"cases"> }).id) as Id<"cases">;
    expect((await s.t.run((ctx) => ctx.db.get("cases", madeId)))?.userId).toBe(s.firm.userId);
    const log = await s.t.run((ctx) => ctx.db.query("auditLogs").collect());
    expect(log.length).toBeGreaterThan(0);
    for (const row of log) expect(row).toMatchObject({ userId: s.firm.userId, actorId: s.colleague.userId });
  });

  it("rings the holder's bell for a colleague's change, never for their own", async () => {
    const s = await joined();
    const told = () => s.t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.userId === s.firm.userId && n.title === "Case updated"));
    await s.colleague.mutation(api.cases.update, { id: s.client, positionTitle: "Senior Engineer" });
    expect((await told()).map((n) => n.isRead)).toEqual([false]);
    // Their own save doesn't fold into the colleague's unread notice, and arrives read.
    await s.firm.mutation(api.cases.update, { id: s.client, positionTitle: "Staff Engineer" });
    expect((await told()).map((n) => n.isRead)).toEqual([false, true]);
  });

  it("never a deletion, a share, an import into the firm's account or its settings", async () => {
    const s = await joined();
    await expect(s.colleague.mutation(api.cases.remove, { id: s.client })).rejects.toThrow();
    await s.colleague.mutation(api.cases.bulkRemove, { ids: [s.client] }).catch(() => null);
    expect((await s.t.run((ctx) => ctx.db.get("cases", s.client)))?.deletedAt).toBeUndefined();
    expect(await s.colleague.action(api.clientCaseLinks.invite, { caseId: s.client, email: "client@clients.example" })).toMatchObject({ ok: false });
    expect(await s.colleague.query(api.clientCaseLinks.forCase, { caseId: s.client })).toEqual([]);
    await expect(s.colleague.mutation(api.cases.setWatchEnabled, { id: s.client, enabled: false })).rejects.toThrow();
    // Nor through a save: whose case it is, the watch and the holder's calendar aren't a colleague's to set.
    for (const held of [{ watchEnabled: false }, { ownCase: true }, { ownVisa: true }, { calendarSyncEnabled: true }, { calendarEventIds: { rfi_due: "x" } }, { liveStatus: "CERTIFIED" }]) {
      await expect(s.colleague.mutation(api.cases.update, { id: s.client, ...held } as never)).rejects.toThrow(/account holder/);
      await expect(s.colleague.query(api.cases.previewUpdate, { id: s.client, ...held } as never)).rejects.toThrow(/account holder/);
    }
    await expect(s.colleague.mutation(api.cases.create, { calendarEventIds: { rfi_due: "x" } } as never)).rejects.toThrow(/account holder/);
    expect(await s.t.run((ctx) => ctx.db.get("cases", s.client))).toMatchObject({ calendarSyncEnabled: false });
    await s.firm.mutation(api.cases.update, { id: s.client, watchEnabled: false } as never);
    // The firm's team is the firm's to change.
    const [row] = await s.rows();
    await expect(s.colleague.mutation(api.team.remove, { id: row!._id })).rejects.toThrow(/Access denied/);
    expect((await s.colleague.query(api.team.mine, {}))!.team).toEqual([]);
  });
});

describe("who has each case", () => {
  const names = async (p: Person) => {
    const list = await p.query(api.cases.listFiltered, { pageSize: 0 });
    return (list as { cases: readonly { employerName: string }[] }).cases.map((c) => c.employerName).sort();
  };

  it("a new case is whoever added it, one can be given to anyone on the team, and the person given it is told without a name of the case", async () => {
    const s = await joined();
    const made = await s.colleague.mutation(api.cases.create, { employerName: "New Employer", positionTitle: "Engineer", beneficiaryIdentifier: "B. Client" } as never);
    const madeId = (typeof made === "string" ? made : (made as { id: Id<"cases"> }).id) as Id<"cases">;
    expect((await s.t.run((ctx) => ctx.db.get("cases", madeId)))?.assignedTo).toBe(s.colleague.userId);

    expect(await s.firm.mutation(api.teamCases.assign, { ids: [s.client, s.holderOwn], to: s.colleague.userId })).toEqual({ given: 1 });
    const [client, own] = await s.t.run((ctx) => Promise.all([ctx.db.get("cases", s.client), ctx.db.get("cases", s.holderOwn)]));
    expect(client).toMatchObject({ assignedTo: s.colleague.userId, updatedAt: 1 });
    expect(own?.assignedTo).toBeUndefined();
    const told = await s.t.run((ctx) => ctx.db.query("notifications").collect());
    const mine = told.filter((n) => n.userId === s.colleague.userId);
    expect(mine).toHaveLength(1);
    expect(JSON.stringify(mine)).not.toMatch(/ACME|A\. Client/);

    // Marked as the holder's own afterwards, the notice they already have names it no more.
    expect(await noticedCases(s)).toEqual(["ACME Robotics", "ACME Robotics"]);
    await s.t.run((ctx) => ctx.db.patch("cases", s.client, { ownCase: true }));
    expect(await noticedCases(s)).toEqual([undefined, undefined]);
  });

  it("a list shows the person picked, nobody's or everyone's, for the one who picked alone", async () => {
    const s = await joined();
    await s.firm.mutation(api.cases.create, { employerName: "Firm Added", positionTitle: "Engineer", beneficiaryIdentifier: "C. Client" } as never);
    await s.firm.mutation(api.teamCases.assign, { ids: [s.client], to: s.colleague.userId });
    expect(await names(s.firm)).toEqual(["ACME Robotics", "Firm Added", "HOLDER-OWN"]);
    await s.firm.mutation(api.teamCases.show, { who: s.colleague.userId });
    expect(await names(s.firm)).toEqual(["ACME Robotics"]);
    expect(await names(s.colleague)).toEqual(["ACME Robotics", "Firm Added"]);
    await s.firm.mutation(api.teamCases.show, { who: s.firm.userId });
    // One the holder marked as their own is always theirs.
    expect(await names(s.firm)).toEqual(["Firm Added", "HOLDER-OWN"]);
    await s.firm.mutation(api.teamCases.show, { who: "nobody" });
    expect(await names(s.firm)).toEqual([]);
    await s.firm.mutation(api.teamCases.show, { who: null });
    expect(await names(s.firm)).toHaveLength(3);
  });

  it("is only the team's to read or change: not a stranger's, not to a stranger, not a holder's own case, not by a plain save", async () => {
    const s = await joined();
    const stranger = await person(s.t, OTHER);
    await expect(stranger.mutation(api.teamCases.assign, { ids: [s.client], to: null })).rejects.toThrow(/Access denied/);
    expect(await stranger.query(api.teamCases.people, { caseId: s.client })).toBeNull();
    expect(await stranger.query(api.teamCases.load, {})).toBeNull();
    await expect(s.firm.mutation(api.teamCases.assign, { ids: [s.client], to: stranger.userId })).rejects.toThrow(/isn't on the team/);
    await expect(s.colleague.mutation(api.teamCases.assign, { ids: [s.holderOwn], to: s.colleague.userId })).rejects.toThrow(/Access denied/);
    expect(await s.colleague.query(api.teamCases.people, { caseId: s.holderOwn })).toBeNull();
    await expect(s.colleague.mutation(api.cases.update, { id: s.client, assignedTo: s.colleague.userId } as never)).rejects.toThrow();
    expect((await s.t.run((ctx) => ctx.db.get("cases", s.client)))?.assignedTo).toBeUndefined();
    // The colleague's count of who has what holds nothing of the holder's own case.
    const open = (await s.colleague.query(api.teamCases.load, {}))!.rows.reduce((n, r) => n + r.open, 0);
    expect(open).toBe(1);
  });

  it("a colleague who left has none, their cases are nobody's, and a list that showed theirs shows everyone's again", async () => {
    const s = await joined();
    await s.firm.mutation(api.teamCases.assign, { ids: [s.client], to: s.colleague.userId });
    await s.firm.mutation(api.teamCases.show, { who: s.colleague.userId });
    expect((await s.firm.query(api.teamCases.load, {}))!.rows.find((r) => r.id === s.colleague.userId)).toMatchObject({ open: 1 });
    await s.colleague.mutation(api.team.leave, {});
    expect(await names(s.firm)).toEqual(["ACME Robotics", "HOLDER-OWN"]);
    expect(await s.firm.query(api.teamCases.people, {})).toBeNull();
    expect(await s.colleague.query(api.teamCases.people, { caseId: s.client })).toBeNull();
  });

  it("is nothing while the switch is off", async () => {
    const s = await joined();
    await s.firm.mutation(api.teamCases.assign, { ids: [s.client], to: s.colleague.userId });
    await s.firm.mutation(api.teamCases.show, { who: s.colleague.userId });
    vi.stubEnv("TEAM_OPEN", "");
    expect(await names(s.firm)).toEqual(["ACME Robotics", "HOLDER-OWN"]);
    expect(await s.firm.query(api.teamCases.people, {})).toBeNull();
    expect(await s.firm.query(api.teamCases.load, {})).toBeNull();
    expect(JSON.stringify(await s.firm.query(api.cases.listFiltered, { pageSize: 0 }))).not.toContain('"holder"');
  });
});

describe("a case's groups", () => {
  const names = async (p: Person, args: { caseId?: Id<"cases"> } = {}) => (await p.query(api.groups.names, args)).map((g) => g.name);

  it("are the account's to set and read, a colleague's too, never a stranger's and never the holder's own case", async () => {
    const s = await joined();
    await s.firm.mutation(api.groups.change, { ids: [s.holderOwn], add: "Private set" });
    expect(await s.colleague.mutation(api.groups.change, { ids: [s.client], add: "Acme 2026" })).toEqual({ changed: 1, full: 0 });
    // A save through the case takes the spelling the account already has.
    await s.firm.mutation(api.cases.update, { id: s.client, tags: ["ACME 2026"] });
    expect(await names(s.colleague)).toEqual(["Acme 2026"]);
    expect(await names(s.firm)).toEqual(["Acme 2026", "Private set"]);
    await expect(s.colleague.mutation(api.groups.change, { ids: [s.holderOwn], add: "x" })).rejects.toThrow(/Access denied/);
    const stranger = await person(s.t, OTHER);
    await expect(stranger.mutation(api.groups.change, { ids: [s.client], add: "x" })).rejects.toThrow(/Access denied/);
    expect(await names(stranger)).toEqual([]);
    expect(await names(stranger, { caseId: s.client })).toEqual([]);
    // The assistant reads the case without them.
    const read = JSON.stringify(await s.firm.query(api.chatCaseData.queryCases, { returnAllFields: true }));
    expect(read).toContain("ACME Robotics");
    expect(read).not.toContain("Acme 2026");

    await s.colleague.mutation(api.team.leave, {});
    await expect(s.colleague.mutation(api.groups.change, { ids: [s.client], remove: "Acme 2026" })).rejects.toThrow(/Access denied/);
    expect(await names(s.colleague, { caseId: s.client })).toEqual([]);
  });

  it("are refused past a name's length, by the save and by the list alike", async () => {
    const s = await joined();
    const long = "x".repeat(GROUP_NAME_MAX + 1);
    await expect(s.firm.mutation(api.groups.change, { ids: [s.client], add: long })).rejects.toThrow(/characters at most/);
    await expect(s.firm.mutation(api.cases.update, { id: s.client, tags: [long] })).rejects.toThrow(/characters at most/);
  });

  it("aren't a colleague's while the switch is off", async () => {
    const s = await joined();
    vi.stubEnv("TEAM_OPEN", "");
    await expect(s.colleague.mutation(api.groups.change, { ids: [s.client], add: "x" })).rejects.toThrow(/Access denied/);
  });
});

describe("a group only on the holder's own cases", () => {
  it("is in neither answer a colleague gets, and its spelling isn't theirs to learn", async () => {
    const s = await joined();
    await s.t.run((ctx) => ctx.db.patch("cases", s.holderOwn, { tags: ["Private Matter"] }));
    const listed = [await s.colleague.query(api.groups.names, {}), await s.colleague.query(api.groups.names, { caseId: s.client })];
    const changed = await s.colleague.mutation(api.groups.change, { ids: [s.client], add: "Hires" });
    expect(JSON.stringify([listed, changed])).not.toContain("Private Matter");
    await s.colleague.mutation(api.groups.change, { ids: [s.client], add: "private matter" });
    expect((await s.t.run((ctx) => ctx.db.get("cases", s.client)))?.tags).toEqual(["Hires", "private matter"]);
  });
});

describe("who a to-do is for", () => {
  const todo = { id: "n1", content: "Call the employer", createdAt: 1, status: "pending" as const, dueDate: "2026-01-02" };
  const held = async (s: Joined) => (await s.t.run((ctx) => ctx.db.get("cases", s.client)))?.notes?.[0]?.assignedTo;
  const listed = async (p: Person) => {
    const d = await p.query(api.dashboard.getDeadlines, {});
    return d.overdue.filter((x) => x.type === "todo").length;
  };

  it("is set by the team alone, survives a save and counts for that person", async () => {
    const s = await joined();
    await s.firm.mutation(api.cases.update, { id: s.client, notes: [{ ...todo, assignedTo: s.colleague.userId }] });
    expect(await held(s)).toBeUndefined();

    const stranger = await person(s.t, OTHER);
    const give = { caseId: s.client, noteId: todo.id };
    await expect(stranger.mutation(api.teamCases.giveTodo, { ...give, to: stranger.userId })).rejects.toThrow(/Access denied/);
    await expect(s.firm.mutation(api.teamCases.giveTodo, { ...give, to: stranger.userId })).rejects.toThrow(/isn't on the team/);
    await s.firm.mutation(api.teamCases.giveTodo, { ...give, to: s.colleague.userId });
    await s.firm.mutation(api.cases.update, { id: s.client, notes: [todo] });
    expect(await held(s)).toBe(s.colleague.userId);
    const told = await s.t.run((ctx) => ctx.db.query("notifications").collect());
    const mine = told.filter((n) => n.userId === s.colleague.userId);
    expect(mine).toHaveLength(1);
    expect(JSON.stringify(mine)).not.toMatch(/ACME|A\. Client|employer/);

    // The holder has the case; the to-do shows for the colleague picking themselves, and for neither's export or assistant.
    await s.firm.mutation(api.teamCases.assign, { ids: [s.client], to: s.firm.userId });
    await s.colleague.mutation(api.teamCases.show, { who: s.colleague.userId });
    expect(await listed(s.colleague)).toBe(1);
    expect((await s.colleague.query(api.teamCases.load, {}))!.rows.find((r) => r.id === s.colleague.userId)).toMatchObject({ open: 0, late: 1 });
    const assistant = (await s.firm.query(api.chatCaseData.queryCases, { fields: ["notes"] })) as { cases: { notes?: object[] }[] };
    expect(assistant.cases.flatMap((c) => c.notes ?? []).some((n) => "assignedTo" in n)).toBe(false);
  });

  it("is nobody's to set while the switch is off, and never a colleague's on the holder's own case", async () => {
    const s = await joined();
    await s.t.run((ctx) => ctx.db.patch("cases", s.holderOwn, { notes: [todo] }));
    await expect(s.firm.mutation(api.teamCases.giveTodo, { caseId: s.holderOwn, noteId: todo.id, to: s.colleague.userId })).rejects.toThrow(/you alone/);
    vi.stubEnv("TEAM_OPEN", "");
    await expect(s.firm.mutation(api.teamCases.giveTodo, { caseId: s.holderOwn, noteId: todo.id, to: s.firm.userId })).rejects.toThrow(/isn't on the team/);
  });
});

describe("the end of a colleague's place", () => {
  it.each([
    ["the holder takes them off", async (s: Joined) => void (await s.firm.mutation(api.team.remove, { id: (await s.rows())[0]!._id }))],
    ["they leave", async (s: Joined) => void (await s.colleague.mutation(api.team.leave, {}))],
    ["the switch goes off", async () => void vi.stubEnv("TEAM_OPEN", "")],
    [
      "the firm's account is locked",
      async (s: Joined) =>
        s.t.run(async (ctx) => {
          const p = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", s.firm.userId)).unique();
          await ctx.db.patch("userProfiles", p!._id, { suspendedAt: Date.now() });
        }),
    ],
    ["the firm's account is closing", async (s: Joined) => s.t.run((ctx) => ctx.db.patch("users", s.firm.userId, { deletedAt: Date.now() }))],
    ["the firm's team goes with its account", async (s: Joined) => void (await s.t.run((ctx) => teamGoesWithAccount(ctx, s.firm.userId)))],
  ])("comes at once when %s", async (_, end) => {
    const s = await joined();
    await s.firm.mutation(api.teamCases.assign, { ids: [s.client], to: s.colleague.userId });
    expect(await noticedCases(s)).toEqual(["ACME Robotics", "ACME Robotics"]);
    await end(s);
    await expectOut(s);
  });

  it("erases the address, the key and the account when they leave, and the rest 30 days after", async () => {
    const s = await joined();
    await s.colleague.mutation(api.team.leave, {});
    const [row] = await s.rows();
    expect(row).toMatchObject({ state: "ended", endedBy: "colleague" });
    for (const gone of ["email", "tokenHash", "memberId", "working"]) expect(row).not.toHaveProperty(gone);
    await s.t.mutation(internal.team.expireInvites, { now: Date.now() + ENDED_KEEP_MS - 60_000 });
    expect(await s.rows()).toHaveLength(1);
    await s.t.mutation(internal.team.expireInvites, { now: Date.now() + ENDED_KEEP_MS + 60_000 });
    expect(await s.rows()).toHaveLength(0);
  });

  it("goes with either account", async () => {
    const s = await joined();
    await s.t.run((ctx) => purgeAllUserData(ctx, s.colleague.userId));
    expect((await s.rows()).map((r) => r.memberId)).toEqual([undefined]);
    // The firm's case stays: it was never the colleague's.
    expect(await s.t.run((ctx) => ctx.db.get("cases", s.client))).not.toBeNull();
    await s.t.run((ctx) => purgeAllUserData(ctx, s.firm.userId));
    expect(await s.rows()).toHaveLength(0);
  });
});

describe("who can join", () => {
  it("only the invited address, confirmed, on the managing side, once", async () => {
    const s = await setup();
    const key = await inviteKey(s.firm, COLLEAGUE);
    const stranger = await person(s.t, OTHER);
    expect(await stranger.mutation(api.team.accept, { key })).toEqual({ ok: false, message: TEAM_OTHER_ADDRESS });
    expect(await s.firm.mutation(api.team.accept, { key })).toMatchObject({ ok: false });
    expect(await s.colleague.mutation(api.team.accept, { key })).toEqual({ ok: true });
    expect(await stranger.mutation(api.team.accept, { key })).toEqual({ ok: false, message: TEAM_USED });
    expect(await stranger.query(api.cases.get, { id: s.client })).toBeNull();
  });

  it("not an unconfirmed address, and not an account for the person's own case", async () => {
    const s = await setup();
    const unconfirmed = await person(s.t, "new@office.example", { verified: false });
    expect(await unconfirmed.mutation(api.team.accept, { key: await inviteKey(s.firm, "new@office.example") })).toMatchObject({ ok: false });
    const waiting = await person(s.t, "own@office.example", { role: OWN_CASE_ROLE });
    expect(await waiting.mutation(api.team.accept, { key: await inviteKey(s.firm, "own@office.example") })).toEqual({ ok: false, message: TEAM_WAITING_SIDE });
    expect(await waiting.action(api.team.invite, { email: OTHER })).toMatchObject({ ok: false });
    expect((await s.rows()).every((r) => r.state === "invited")).toBe(true);
  });

  it("one team at a time", async () => {
    const s = await joined();
    const second = await person(s.t, "second@firm.example");
    const key = await inviteKey(second, COLLEAGUE);
    expect(await s.colleague.mutation(api.team.accept, { key })).toEqual({ ok: false, message: TEAM_ALREADY_ON_ONE });
  });

  it("not after its days, not on an older email's key, and not once taken back", async () => {
    const s = await setup();
    const first = await inviteKey(s.firm, COLLEAGUE);
    const [row] = await s.rows();
    expect(await s.firm.action(api.team.resend, { id: row!._id })).toEqual({ ok: true, sent: true });
    expect(await s.colleague.mutation(api.team.accept, { key: first })).toEqual({ ok: false, message: TEAM_NOT_VALID });
    const key = /#(ptm_[A-Za-z0-9]{40})/.exec(sent[sent.length - 1]!.text!)![1]!;
    await s.t.run((ctx) => ctx.db.patch("teamMembers", row!._id, { expiresAt: Date.now() - 1 }));
    expect(await s.colleague.mutation(api.team.accept, { key })).toEqual({ ok: false, message: TEAM_EXPIRED });
    await s.firm.mutation(api.team.remove, { id: row!._id });
    expect(await s.colleague.mutation(api.team.accept, { key })).toEqual({ ok: false, message: TEAM_NOT_VALID });
  });
});

describe("the invitation", () => {
  it("stores the key's hash alone, and its email names no case", async () => {
    const s = await setup();
    const key = await inviteKey(s.firm, ` ${COLLEAGUE.toUpperCase()} `);
    const [row] = await s.rows();
    expect(row).toMatchObject({ firmId: s.firm.userId, email: COLLEAGUE, state: "invited", sentCount: 1, tokenHash: await hashTeamKey(key) });
    expect(row!.expiresAt - row!.invitedAt).toBe(INVITE_MS);
    expect(JSON.stringify([row, await s.t.run((ctx) => ctx.db.query("emailRetries").collect())])).not.toContain(key);
    expect(JSON.stringify(sent)).not.toMatch(/ACME|A\. Client|Robotics/);
  });

  it("refuses the own address, one already on the team, a full team, and everything while it's closed", async () => {
    const s = await setup();
    await inviteKey(s.firm, COLLEAGUE);
    expect(await s.firm.action(api.team.invite, { email: FIRM })).toMatchObject({ ok: false });
    expect(await s.firm.action(api.team.invite, { email: COLLEAGUE })).toMatchObject({ ok: false });
    await s.t.run(async (ctx) => {
      const { firmId, invitedBy, state, invitedAt, lastSentAt, sentCount, expiresAt } = (await ctx.db.query("teamMembers").first())!;
      for (let i = 1; i < TEAM_MAX; i++) {
        await ctx.db.insert("teamMembers", { firmId, invitedBy, state, invitedAt, lastSentAt, sentCount, expiresAt, email: `c${i}@office.example`, tokenHash: `h${i}` });
      }
    });
    expect(await s.firm.action(api.team.invite, { email: OTHER })).toMatchObject({ ok: false, message: expect.stringContaining(`${TEAM_MAX} people`) });
    vi.stubEnv("TEAM_OPEN", "");
    expect(await s.firm.action(api.team.invite, { email: OTHER })).toMatchObject({ ok: false });
    expect(await s.firm.query(api.team.mine, {})).toBeNull();
    expect(sent).toHaveLength(1);
  });
});

/** Every exported function that reaches lib/caseAccount.ts, by itself or through a helper in its own file. */
function functionsThatLetColleaguesIn(): string[] {
  const dir = join(__dirname, "..");
  const found: string[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
    const source = ts.createSourceFile(file, readFileSync(join(dir, file), "utf8"), ts.ScriptTarget.Latest, true);
    const rule = new Set<string>();
    const parts: { name: string; exported: boolean; names: Set<string> }[] = [];
    for (const s of source.statements) {
      if (ts.isImportDeclaration(s) && (s.moduleSpecifier as ts.StringLiteral).text === "./lib/caseAccount") {
        const named = s.importClause?.namedBindings;
        if (named && ts.isNamedImports(named) && s.importClause?.phaseModifier !== ts.SyntaxKind.TypeKeyword) named.elements.forEach((e) => rule.add(e.name.text));
      }
      const exported = ts.canHaveModifiers(s) && (ts.getModifiers(s) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
      const named = ts.isFunctionDeclaration(s) && s.name ? [s.name.text] : ts.isVariableStatement(s) ? s.declarationList.declarations.map((d) => d.name.getText(source)) : [];
      if (named.length === 0) continue;
      const names = new Set<string>();
      const walk = (n: ts.Node): void => {
        // A name that's used, never one that only labels a property (`ctx.db.get`, `{ remove: … }`).
        const label = (ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) || (ts.isPropertyAssignment(n.parent) && n.parent.name === n);
        if (ts.isIdentifier(n) && !label) names.add(n.text);
        ts.forEachChild(n, walk);
      };
      walk(s);
      named.forEach((name) => parts.push({ name, exported, names }));
    }
    if (rule.size === 0) continue;
    // A helper that asks the rule passes it on to whatever calls the helper.
    for (let grew = true; grew; ) {
      grew = false;
      for (const p of parts) if (!rule.has(p.name) && [...p.names].some((n) => n !== p.name && rule.has(n))) grew = !!rule.add(p.name);
    }
    parts.filter((p) => p.exported && rule.has(p.name)).forEach((p) => found.push(`${file.slice(0, -3)}.${p.name}`));
  }
  return found.sort();
}

describe("the functions that let a colleague in", () => {
  // Adding a line here means a colleague may read or change what that function does. Deleting, sharing, settings,
  // import, export, API keys, webhooks, calendar connections and the household never join it.
  it("are these and no others", () => {
    expect(functionsThatLetColleaguesIn()).toMatchInlineSnapshot(`
      [
        "calendar.getCalendarEvents",
        "cases.checkDuplicates",
        "cases.clearJobDescription",
        "cases.create",
        "cases.get",
        "cases.greenCardForPerson",
        "cases.list",
        "cases.listByIds",
        "cases.listFiltered",
        "cases.listFilteredIds",
        "cases.numbersHeld",
        "cases.previewUpdate",
        "cases.readCoverage",
        "cases.reopenCase",
        "cases.toggleFavorite",
        "cases.togglePinned",
        "cases.update",
        "chatCaseData.casesNamed",
        "chatCaseData.queryCases",
        "clientAsks.ask",
        "clientAsks.forFirm",
        "clientAsks.takeBack",
        "dashboard.getDeadlines",
        "dashboard.getRecentActivity",
        "dashboard.getSummary",
        "dashboard.getWaitingCases",
        "deadlineEnforcement.closeExpiredCase",
        "documents.generateUploadUrl",
        "documents.ownFile",
        "documents.removeDocument",
        "documents.saveDocument",
        "documents.setDocumentCategory",
        "documents.setDocumentStep",
        "firmUpdates.lastUpdatesFor",
        "firmUpdates.lastUpdatesForFirm",
        "groups.change",
        "groups.names",
        "notifications.getNotifications",
        "notifications.getRecentNotifications",
        "recruitmentApplicants.add",
        "recruitmentApplicants.listForCase",
        "recruitmentApplicants.remove",
        "recruitmentApplicants.update",
        "team.mine",
        "teamCases.assign",
        "teamCases.giveTodo",
        "teamCases.load",
        "teamCases.people",
        "timeline.addCaseToTimeline",
        "timeline.getCasesForTimeline",
        "timeline.removeCaseFromTimeline",
        "timeline.updatePreferences",
        "todos.setDone",
        "userCaseOrder.saveCaseOrder",
      ]
    `);
  });
});
