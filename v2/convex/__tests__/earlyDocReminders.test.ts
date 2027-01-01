/**
 * The one earlier reminder for a passport and an I-94, months before the person's own reminder days
 * (lib/perm/deadlines/personalDocDeadlines.ts): about 9 months before the passport ends and 7 before the I-94 does.
 *
 * WHERE EACH LEAD TIME COMES FROM, read Dec 25 2026. The agencies give the six months and the 45 days. The time on top
 * (three months for the passport, one for the I-94) is this app's own allowance, and no agency names it.
 *
 * THE PASSPORT, six months.
 * - CBP, "Six-Month Validity Update" (cbp.gov/document/bulletins/six-month-validity-update): "Visitors traveling to the
 *   U.S. are required to be in possession of passports that are valid for six months beyond the period of their intended
 *   stay in the U.S. Citizens of the countries in this document are exempt".
 * - 8 CFR 214.1(a)(3)(i) (eCFR, title 8 as of Dec 1 2026): "The passport of an alien applying for admission must be
 *   valid for a minimum of six months from the expiration date of the contemplated period of stay, unless otherwise
 *   provided in this chapter".
 * Three more months leave time to renew one before those six begin.
 *
 * THE I-94, six months for an employer's H petition, and 45 days for the person's own I-539.
 * - 8 CFR 214.2(h)(2)(i)(J): "may not be filed earlier than 6 months before the date of actual need".
 * - USCIS, "Extend Your Stay" (uscis.gov/visit-the-united-states/extend-your-stay): "We recommend that you apply to
 *   extend your stay at least 45 days before your authorized stay expires."
 * One more month leaves time to have the petition ready when it may first be filed. The ordinary reminders start at 30
 * days, later than the 45 USCIS recommends.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { extensionFilingOpens } from "../lib/perm/calculators/h1b";
import {
  EARLY_REMINDER_GRACE_DAYS,
  EARLY_REMINDER_NOTES,
  earlyReminderDay,
  earlyReminderDue,
  earlyReminderKey,
  type EarlyReminderType,
} from "../lib/perm/deadlines/personalDocDeadlines";
import { withoutPersonalOnlyDetails } from "../lib/perm/greenCard";
import { generateNotificationMessage } from "../lib/notificationHelpers";
import { reminderToDigestItem } from "../lib/reminderDigest";
import { dayFromNumber, dayNumber, daysBetween } from "../lib/time";
import { buildDefaultProfile } from "../lib/userDefaults";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

const plus = (day: string, n: number) => dayFromNumber(dayNumber(day) + n);

describe("the day the early reminder falls on", () => {
  it("is nine calendar months before a passport ends and seven before an I-94 does", () => {
    expect(earlyReminderDay("passport_expiration", "2027-10-15")).toBe("2027-01-15");
    expect(earlyReminderDay("i94_expiration", "2027-10-15")).toBe("2027-03-15");
  });

  it("is the month's last day when that month is shorter, February in a leap year included", () => {
    expect(earlyReminderDay("passport_expiration", "2027-11-30")).toBe("2027-02-28");
    expect(earlyReminderDay("passport_expiration", "2028-11-30")).toBe("2028-02-29");
    expect(earlyReminderDay("i94_expiration", "2027-09-30")).toBe("2027-02-28");
    expect(earlyReminderDay("i94_expiration", "2028-09-30")).toBe("2028-02-29");
    expect(earlyReminderDay("passport_expiration", "2028-02-29")).toBe("2027-05-29");
    expect(earlyReminderDay("i94_expiration", "2027-01-31")).toBe("2026-06-30");
  });

  it("comes before the six months each rests on, whatever day the document ends", () => {
    for (let n = 0; n < 1500; n++) {
      const ends = plus("2027-01-01", n);
      // Six months back from the day after the end: the first day an H extension may be filed (perm/calculators/h1b.ts).
      const sixMonths = extensionFilingOpens(ends);
      expect(daysBetween(earlyReminderDay("i94_expiration", ends)!, sixMonths), ends).toBeGreaterThanOrEqual(28);
      expect(daysBetween(earlyReminderDay("passport_expiration", ends)!, sixMonths), ends).toBeGreaterThanOrEqual(89);
    }
  });

  it("is none for a day that isn't one", () => {
    for (const bad of ["2027-02-30", "2027-10", ""]) expect(earlyReminderDay("passport_expiration", bad)).toBeNull();
  });
});

describe("whether it's due", () => {
  const ENDS = "2027-10-15";
  const OPENS = earlyReminderDay("passport_expiration", ENDS)!;
  const due = (today: string, more: Partial<Parameters<typeof earlyReminderDue>[0]> = {}) =>
    earlyReminderDue({ type: "passport_expiration", ends: ENDS, today, furthestReminderDay: 30, saved: true, told: [], ...more });

  it("starts on its day and holds until the person's own reminder days take over", () => {
    expect(due(plus(OPENS, -1))).toBe(false);
    expect(due(OPENS)).toBe(true);
    expect(due(plus(ENDS, -31))).toBe(true);
    expect(due(plus(ENDS, -30))).toBe(false);
    expect(due(ENDS)).toBe(false);
    expect(due(plus(ENDS, 40))).toBe(false);
    expect(due(plus(ENDS, -20), { furthestReminderDay: 7 })).toBe(true);
  });

  it("is never due twice for one day, and is due again for a different one", () => {
    expect(due(OPENS, { told: [earlyReminderKey("passport_expiration", ENDS)] })).toBe(false);
    expect(due(OPENS, { told: [earlyReminderKey("passport_expiration", "2027-10-14")] })).toBe(true);
    expect(due(OPENS, { told: [earlyReminderKey("i94_expiration", ENDS)] })).toBe(true);
  });

  it("skips a day saved before this reminder existed once its own day is over a week gone", () => {
    expect(due(OPENS, { saved: false })).toBe(true);
    expect(due(plus(OPENS, EARLY_REMINDER_GRACE_DAYS), { saved: false })).toBe(true);
    expect(due(plus(OPENS, EARLY_REMINDER_GRACE_DAYS + 1), { saved: false })).toBe(false);
  });
});

/** Noon in Washington on a day. */
const at = (day: string) => vi.setSystemTime(new Date(`${day}T17:00:00Z`));
const START = "2026-12-09";
const CASE = { employerName: "Acme", positionTitle: "Engineer", pwdFilingDate: "2023-01-10", pwdDeterminationDate: "2023-04-10" };

async function owner(profile: Partial<Doc<"userProfiles">> = {}) {
  at(START);
  vi.stubEnv("PERSONAL_DOC_DATES_OPEN", "on");
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  const email = "owner@example.com";
  await t.run(async (ctx) => {
    await ctx.db.patch(me.userId, { email });
    await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: email, emailVerified: email });
    const held = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", me.userId)).unique();
    if (held) await ctx.db.patch(held._id, profile);
    else await ctx.db.insert("userProfiles", { ...buildDefaultProfile(me.userId), ...profile });
  });
  return { t, me };
}
type Ctx = Awaited<ReturnType<typeof owner>>;
const EARLY: readonly string[] = ["passport_expiration", "i94_expiration"] satisfies EarlyReminderType[];

/** One morning's run, for real: what it told, from the notifications it wrote. */
async function morning({ t }: Ctx, day: string) {
  at(day);
  const rows = () => t.run((ctx) => ctx.db.query("notifications").collect());
  const before = new Set((await rows()).map((n) => n._id));
  const { emailsScheduled } = await t.action(internal.deadlineDigest.runDeadlineReminders, {});
  const told = (await rows()).filter((n) => !before.has(n._id) && EARLY.includes(n.deadlineType ?? ""));
  return { told: told.map((n) => [n.deadlineType, n.deadlineDate, n.daysUntilDeadline]), messages: told.map((n) => n.message), emailsScheduled };
}
const caseOf = ({ t }: Ctx, id: Id<"cases">) => t.run(async (ctx) => (await ctx.db.get(id))!);

describe("the early reminder in the morning's run", () => {
  it("goes once on its day, by email too, says what to do, and the ordinary 30, 7 and 1 days still follow", async () => {
    const ctx = await owner();
    const ends = "2027-10-15";
    const opens = earlyReminderDay("passport_expiration", ends)!;
    await ctx.me.mutation(api.cases.create, { ...CASE, passportExpirationDate: ends });

    expect((await morning(ctx, plus(opens, -1))).told).toEqual([]);
    const first = await morning(ctx, opens);
    expect(first.told).toEqual([["passport_expiration", ends, daysBetween(opens, ends)]]);
    expect(first.messages[0]).toContain(EARLY_REMINDER_NOTES.passport_expiration);
    expect(first.emailsScheduled).toBe(1);

    expect((await morning(ctx, opens)).told).toEqual([]);
    expect((await morning(ctx, plus(opens, 1))).told).toEqual([]);
    for (const n of [30, 7, 1]) expect((await morning(ctx, plus(ends, -n))).told).toEqual([["passport_expiration", ends, n]]);
    await finishScheduledFunctions(ctx.t);
  });

  it("goes the next morning for a day already inside its window when it's typed, then never again, its notification deleted or not", async () => {
    const ctx = await owner();
    const id = await ctx.me.mutation(api.cases.create, { ...CASE, i94ExpirationDate: "2027-03-20" });
    expect((await morning(ctx, plus(START, 1))).told).toEqual([["i94_expiration", "2027-03-20", daysBetween(plus(START, 1), "2027-03-20")]]);
    expect((await caseOf(ctx, id)).noticesTold).toEqual([earlyReminderKey("i94_expiration", "2027-03-20")]);
    await ctx.t.run(async (c) => {
      for (const n of await c.db.query("notifications").collect()) await c.db.delete(n._id);
    });
    expect((await morning(ctx, plus(START, 2))).told).toEqual([]);
    await finishScheduledFunctions(ctx.t);
  });

  it("leaves nothing for the assistant: neither the day nor the mark of it, however a case is asked for", async () => {
    const ctx = await owner();
    const ends = "2027-03-20";
    const id = await ctx.me.mutation(api.cases.create, { ...CASE, i94ExpirationDate: ends });
    expect((await morning(ctx, plus(START, 1))).told).toHaveLength(1);
    const held = await caseOf(ctx, id);
    // The case does hold both marks, so the reads below have something to leave out.
    expect([held.noticesTold, held.earlyReminderFor]).toEqual([[earlyReminderKey("i94_expiration", ends)], ["i94_expiration"]]);

    const reads = {
      "the case on screen": withoutPersonalOnlyDetails(held),
      "the usual fields": await ctx.me.query(api.chatCaseData.queryCases, {}),
      "every field": await ctx.me.query(api.chatCaseData.queryCases, { returnAllFields: true }),
      "both by name": await ctx.me.query(api.chatCaseData.queryCases, { fields: ["employerName", "noticesTold", "earlyReminderFor"] }),
    };
    for (const [asked, answer] of Object.entries(reads)) {
      const text = JSON.stringify(answer);
      expect(text, asked).toContain(CASE.employerName);
      for (const kept of [ends, "noticesTold", "earlyReminderFor", "i94_expiration", "i94ExpirationDate"]) expect(text, `${asked}: ${kept}`).not.toContain(kept);
    }
    await finishScheduledFunctions(ctx.t);
  });

  it("goes again for a new day, waits when the new day is further off, and stays quiet when an old day comes back", async () => {
    const ctx = await owner();
    const id = await ctx.me.mutation(api.cases.create, { ...CASE, i94ExpirationDate: "2027-03-20" });
    expect((await morning(ctx, plus(START, 1))).told).toHaveLength(1);

    const later = "2029-03-20";
    await ctx.me.mutation(api.cases.update, { id, i94ExpirationDate: later });
    expect((await morning(ctx, plus(START, 2))).told).toEqual([]);

    await ctx.me.mutation(api.cases.update, { id, i94ExpirationDate: "2027-03-20" });
    expect((await morning(ctx, plus(START, 3))).told).toEqual([]);

    await ctx.me.mutation(api.cases.update, { id, i94ExpirationDate: "2027-04-02" });
    expect((await morning(ctx, plus(START, 4))).told).toEqual([["i94_expiration", "2027-04-02", daysBetween(plus(START, 4), "2027-04-02")]]);

    await ctx.me.mutation(api.cases.update, { id, i94ExpirationDate: later });
    const opens = earlyReminderDay("i94_expiration", later)!;
    expect((await morning(ctx, opens)).told).toEqual([["i94_expiration", later, daysBetween(opens, later)]]);
    await finishScheduledFunctions(ctx.t);
  });

  it("sends nothing for days saved before it existed, even once the case is saved again with the same day", async () => {
    const ctx = await owner();
    const id = await ctx.me.mutation(api.cases.create, { ...CASE, passportExpirationDate: "2027-05-01", i94ExpirationDate: "2027-04-01" });
    // As a case saved before this reminder holds them.
    await ctx.t.run((c) => c.db.patch(id, { earlyReminderFor: undefined }));
    expect((await morning(ctx, plus(START, 1))).told).toEqual([]);
    await ctx.me.mutation(api.cases.update, { id, passportExpirationDate: "2027-05-01", i94ExpirationDate: "2027-04-02" });
    expect((await morning(ctx, plus(START, 2))).told.map(([type]) => type)).toEqual(["i94_expiration"]);
    await finishScheduledFunctions(ctx.t);
  });

  it("follows the reminders' own switches: no email with the work permit and travel document one off, and none for a resident or while the dates are closed", async () => {
    const off = await owner({ emailDeadlineReminderEadAp: false });
    const day = { ...CASE, i94ExpirationDate: "2027-03-20" };
    await off.me.mutation(api.cases.create, day);
    const run = await morning(off, plus(START, 1));
    expect([run.told.length, run.emailsScheduled]).toEqual([1, 0]);
    await finishScheduledFunctions(off.t);

    const resident = await owner();
    await resident.me.mutation(api.cases.create, { ...day, cardReceivedDate: "2026-12-01" });
    expect((await morning(resident, plus(START, 1))).told).toEqual([]);
    await finishScheduledFunctions(resident.t);

    const closed = await owner();
    await closed.me.mutation(api.cases.create, day);
    vi.stubEnv("PERSONAL_DOC_DATES_OPEN", "");
    expect((await morning(closed, plus(START, 1))).told).toEqual([]);
    await finishScheduledFunctions(closed.t);
  });

  it("isn't told when the day changed between the run's read and its claim", async () => {
    const ctx = await owner();
    const id = await ctx.me.mutation(api.cases.create, { ...CASE, i94ExpirationDate: "2027-03-20" });
    const claim = (date: string) => ctx.t.mutation(internal.caseNotices.claimEarlyReminder, { caseId: id, type: "i94_expiration", date });
    expect(await claim("2027-03-19")).toBe(false);
    expect(await claim("2027-03-20")).toBe(true);
    expect(await claim("2027-03-20")).toBe(false);
    await finishScheduledFunctions(ctx.t);
  });
});

describe("its words", () => {
  it("say what to do now, in the app and in the email's row, and leave the ordinary reminders' line as it was", () => {
    const say = (deadlineType: EarlyReminderType, early: boolean) =>
      generateNotificationMessage("deadline_reminder", { deadlineType, early, daysUntilDeadline: 273, deadlineDate: "2027-10-15", caseLabel: "your case" });
    expect(say("passport_expiration", true)).toBe(
      "Passport for your case expires on October 15, 2027. To enter the US you usually need a passport that's good for six months past your planned stay, so start the renewal now.",
    );
    expect(say("i94_expiration", true)).toBe(
      "I-94 for your case expires on October 15, 2027. To stay past that day on a temporary status, an extension or a change of status has to be filed before the I-94 ends. USCIS recommends at least 45 days before, and an employer can file an H-1B extension from six months before.",
    );
    expect(say("passport_expiration", false)).toBe("Passport for your case expires on October 15, 2027.");
    const row = { userId: "u" as Id<"users">, to: "o@example.com", userName: "O", caseId: "c" as Id<"cases">, employerName: "Acme", beneficiaryIdentifier: "", deadlineType: "i94_expiration", deadlineDate: "2027-10-15", daysUntil: 213 };
    expect(reminderToDigestItem({ ...row, early: true }).note).toBe(EARLY_REMINDER_NOTES.i94_expiration);
    expect(reminderToDigestItem(row).note).not.toBe(EARLY_REMINDER_NOTES.i94_expiration);
  });
});
