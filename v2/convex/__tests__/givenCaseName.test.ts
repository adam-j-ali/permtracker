/**
 * The name its owner gave a case ("Mom's green card", lib/caseLabel.ts) names it on every screen, notification and
 * email of theirs, and nowhere someone else reads: not the second reminder address, not a shared case, not a calendar
 * outside the app while CALENDAR_CASE_NAMES_OPEN is off.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { createAuthenticatedContext } from "../../test-utils/convex";
import { finishScheduledNow, settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { calendarCaseRow, calendarSyncCase } from "../lib/caseDates";
import { formatEventTitle } from "../lib/calendarHelpers";
import { extractCalendarEvents } from "../lib/calendarEventExtractor";
import { calendarPreferencesOf } from "../lib/calendarTypes";
import { raiseCaseNotice } from "../lib/caseChangeNotice";
import { titleForCase } from "../lib/caseNameInTitles";
import { clientCaseView } from "../lib/clientCaseLinks";
import { reminderConfirmPurpose } from "../lib/reminderRecipients";
import { easternDay } from "../lib/time";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";

const NAME = "Maryam's green card";
const SECRET = "test-secret-for-given-names";

type Sent = { to: string[] | string; subject: string; html?: string; text?: string };
let sent: Sent[] = [];

beforeEach(() => {
  sent = [];
  vi.stubEnv("UNSUBSCRIBE_SECRET", SECRET);
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "blocked@example.com");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: RequestInfo | URL, init?: { body?: string }) => {
      sent.push(JSON.parse(init?.body ?? "{}") as Sent);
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

/** An RFE whose answer is due today, so today's run reminds about it. */
const caseRow = (userId: Id<"users">, over: Record<string, unknown> = {}) => ({
  userId,
  employerName: "ACME Robotics",
  beneficiaryIdentifier: "M.A.",
  positionTitle: "Robotics Engineer",
  caseStatus: "i140" as const,
  progressStatus: "working" as const,
  i140FilingDate: "2026-01-05",
  rfiEntries: [],
  rfeEntries: [{ id: "r1", receivedDate: "2026-02-02", responseDueDate: easternDay(), createdAt: 1 }],
  notes: [],
  isProfessionalOccupation: true,
  isFavorite: false,
  priorityLevel: "normal" as const,
  tags: [],
  calendarSyncEnabled: true,
  documents: [],
  recruitmentApplicantsCount: 0,
  additionalRecruitmentMethods: [],
  createdAt: 1,
  updatedAt: 1,
  roadName: NAME,
  ...over,
});

async function setup(over: Record<string, unknown> = {}) {
  const t = trackedTestContext();
  const owner = await createAuthenticatedContext(t, "Jordan Lee");
  await t.run(async (ctx) => {
    const user = await ctx.db.get(owner.userId);
    await ctx.db.insert("authAccounts", { userId: owner.userId, provider: "password", providerAccountId: user!.email!, emailVerified: user!.email! });
  });
  const caseId = await t.run((ctx) => ctx.db.insert("cases", caseRow(owner.userId, over)));
  return { t, owner, caseId };
}

describe("a case its owner named", () => {
  it("goes by that name in the reminder, its notification and the owner's screens", async () => {
    const { t, owner } = await setup();
    await t.action(internal.deadlineDigest.runDeadlineReminders, {});
    await finishScheduledNow(t);

    const notices = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notices.map((n) => n.message)).toEqual([`RFE response for ${NAME} is due today. Submit your response to USCIS immediately.`]);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.html!.replace(/&#x27;|&#39;/g, "'")).toContain(NAME);

    const [event] = await owner.query(api.calendar.getCalendarEvents, {});
    expect(event).toMatchObject({ roadName: NAME });
    const list = await owner.query(api.notifications.getRecentNotifications, {});
    expect(list[0]!.caseInfo).toMatchObject({ roadName: NAME });
  });

  it("begins its alerts' titles only while CASE_NAME_IN_TITLES_OPEN is on", async () => {
    const { t, caseId } = await setup();
    const titles = async () => {
      await t.run(async (ctx) => {
        for (const n of await ctx.db.query("notifications").collect()) await ctx.db.delete(n._id);
      });
      await t.action(internal.deadlineDigest.runDeadlineReminders, {});
      await t.run(async (ctx) => {
        await raiseCaseNotice(ctx as never, (await ctx.db.get(caseId))!, {
          title: "DOL updated this case", message: "", previousStatus: "", newStatus: "", isFinal: false, changeType: "stage", email: false,
        });
      });
      return (await t.run((ctx) => ctx.db.query("notifications").collect())).map((n) => n.title);
    };
    for (const off of [undefined, "", "off", "true"]) {
      vi.stubEnv("CASE_NAME_IN_TITLES_OPEN", off as string);
      expect((await titles()).join(" "), String(off)).not.toContain("Maryam");
    }
    const plain = await titles();
    expect(plain).toHaveLength(2);
    vi.stubEnv("CASE_NAME_IN_TITLES_OPEN", "on");
    expect(await titles()).toEqual(plain.map((x) => `${NAME}: ${x}`));
    await finishScheduledNow(t);
  });

  it("puts only a given name in a title, never the employer or the person", () => {
    vi.stubEnv("CASE_NAME_IN_TITLES_OPEN", "on");
    expect(titleForCase("PWD expires in 7 days", { employerName: "ACME Robotics", beneficiaryIdentifier: "M.A.", roadName: " " })).toBe("PWD expires in 7 days");
  });

  it("never reaches the second person's reminder about the same case", async () => {
    vi.stubEnv("CASE_NAME_IN_TITLES_OPEN", "on");
    const { t, owner, caseId } = await setup();
    await owner.mutation(api.reminderRecipients.invite, { caseId, email: "para@firm.example" });
    await finishScheduledNow(t);
    const row = (await t.run((ctx) => ctx.db.query("reminderRecipients").collect()))[0]!;
    await t.mutation(internal.reminderRecipients.confirmByToken, {
      token: await makeUnsubscribeToken("para@firm.example", SECRET, reminderConfirmPurpose(row._id)),
      recipientId: row._id,
    });
    vi.useFakeTimers();
    await t.action(internal.deadlineDigest.runDeadlineReminders, {});
    // Their copy goes a second after the owner's, so it's sent here from the job as it was queued.
    const copy = await t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).find((j) => j.name.includes("sendCopy") && j.state.kind === "pending"),
    );
    vi.useRealTimers();
    expect(copy).toBeDefined();
    expect(JSON.stringify(copy!.args)).not.toContain("Maryam");
    await t.action(internal.reminderRecipients.sendCopy, copy!.args[0] as never);
    const theirs = sent.filter((m) => [m.to].flat().includes("para@firm.example"));
    // The invitation, then the reminder.
    expect(theirs).toHaveLength(2);
    expect(JSON.stringify(theirs)).toContain("ACME Robotics");
    expect(JSON.stringify(theirs)).not.toContain("Maryam");
  });

  it("never reaches a shared case's view", async () => {
    const { t, caseId } = await setup();
    const c = (await t.run((ctx) => ctx.db.get(caseId))) as Doc<"cases">;
    expect(JSON.stringify(clientCaseView(c))).not.toContain("Maryam");
  });

  it("titles a calendar outside the app only while CALENDAR_CASE_NAMES_OPEN is on", async () => {
    const { t, caseId } = await setup();
    const c = (await t.run((ctx) => ctx.db.get(caseId))) as Doc<"cases">;
    const titles = () => extractCalendarEvents(calendarSyncCase(c), calendarPreferencesOf({} as never)).events.map(formatEventTitle);
    expect(titles().length).toBeGreaterThan(0);
    expect(titles().join(" ")).toContain("ACME Robotics");
    for (const off of [undefined, "", "off", "true"]) {
      vi.stubEnv("CALENDAR_CASE_NAMES_OPEN", off as string);
      expect(titles().join(" "), String(off)).not.toContain("Maryam");
    }
    vi.stubEnv("CALENDAR_CASE_NAMES_OPEN", "on");
    expect(titles()[0]).toContain(NAME);
    // The app's own calendar is the owner's screen: it never waits for the switch.
    vi.stubEnv("CALENDAR_CASE_NAMES_OPEN", "off");
    expect(calendarCaseRow(c)).toMatchObject({ roadName: NAME });
  });

  it("changes nothing for a case nobody named", async () => {
    const { t } = await setup({ roadName: undefined });
    await t.action(internal.deadlineDigest.runDeadlineReminders, {});
    await finishScheduledNow(t);
    const notices = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notices.map((n) => n.message)).toEqual(["RFE response for M.A. at ACME Robotics is due today. Submit your response to USCIS immediately."]);
  });
});
