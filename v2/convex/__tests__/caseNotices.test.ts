/**
 * The notices about a person's own case in the morning's reminders (convex/lib/caseNotices.ts): each due only on the
 * facts it names, told once in the app and in one email row, to the account alone, and to nobody until its switch is on
 * and the account allows it. Expected days are counted by hand.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { BAN_NEWS_DAYS, caseNoticesDue, interviewsAgainNotice, travelBanNotice, visaIssuedNotice } from "../lib/caseNotices";
import { CASE_NOTICE_TYPES, CASE_NOTICE_WORDS, isCaseNoticeType } from "../lib/caseNoticeWords";
import { digestItemWords } from "../lib/deadlineDigestWords";
import { deadlineReminderNote, formatDeadlineType, generateNotificationMessage, generateNotificationTitle } from "../lib/notificationHelpers";
import { FILING_DAY_VERSION, INTERVIEWS_AGAIN_VERSION, TRAVEL_BAN_VERSION, VISA_ISSUED_VERSION } from "../lib/policyConsent";
import { copiesByCase } from "../lib/reminderRecipients";
import { TRAVEL_BAN_CHANGES, type TravelBanChange } from "../../src/lib/travelBan";
import { FEE_SCHEDULE } from "../lib/perm/calculators/greenCardFees";
import { NO_GREEN_CARD_BASES } from "../lib/perm/greenCard";

const mirror = vi.hoisted(() => ({ body: null as string | null, fails: false, reads: 0 }));
vi.mock("../lib/publicMirror", async (original) => ({
  ...(await original<typeof import("../lib/publicMirror")>()),
  one: async () => {
    mirror.reads++;
    if (mirror.fails) throw new Error("mirror down");
    return mirror.body === null ? null : { body: mirror.body };
  },
}));
const record = vi.hoisted(() => ({ paused: true }));
vi.mock("../../src/lib/consular/facts", async (original) => ({ ...(await original<typeof import("../../src/lib/consular/facts")>()), pauseActive: () => record.paused }));
const product = vi.hoisted(() => ({ off: false }));
vi.mock("../lib/productUpdates", () => ({ productUpdatesOff: async () => product.off }));

setupSchedulerTests();
beforeEach(() => {
  vi.useFakeTimers();
  // A Tuesday, 10 AM Eastern: no weekly summary to hold the email for.
  vi.setSystemTime(new Date("2027-03-02T15:00:00Z"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  product.off = false;
  Object.assign(mirror, { body: null, fails: false, reads: 0 });
  record.paused = true;
});

const ISSUED = { greenCardPath: "consular", caseStatus: "consular", visaIssuedDate: "2027-01-31" };

type T = ReturnType<typeof createTestContext>;
async function setup(facts: Record<string, unknown>, signupPolicyVersion: string, profile: Record<string, unknown> = { jobTitle: "Waiting on my own case" }) {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  await t.run(async (ctx) => {
    await ctx.db.patch(me.userId, { email: "owner@x.test", signupPolicyVersion });
    await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: "owner@x.test", emailVerified: "owner@x.test" });
  });
  await me.mutation(api.users.ensureUserProfile, {});
  await t.run(async (ctx) => {
    const p = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", me.userId)).first();
    await ctx.db.patch(p!._id, profile);
  });
  const id = await me.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer" });
  await finishScheduledFunctions(t);
  await t.run((ctx) => ctx.db.patch(id, facts));
  return { t, me, id };
}
const due = async (t: T) => (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => isCaseNoticeType(r.deadlineType)).map((r) => r.noticeKey);
const told = (t: T) => t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => isCaseNoticeType(n.deadlineType)));
/** The notices' rows in every reminder email the run scheduled. */
const emails = (t: T) =>
  t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((j) => j.name.includes("sendDeadlineDigestEmail"))
      .flatMap((j) => (j.args[0] as { items: { deadlineType: string }[] }).items.map((i) => i.deadlineType))
      .filter((label) => CASE_NOTICE_TYPES.some((type) => CASE_NOTICE_WORDS[type].label === label)),
  );
const run = (t: T) => t.action(internal.deadlineDigest.runDeadlineReminders, {});

describe("whose case a notice is about", () => {
  const ON = { visaIssued: true, travelBan: false, interviewsAgain: false };
  it("is the person's own, never a relative's and never a client's", () => {
    const n = (c: object, waiting: boolean) => caseNoticesDue({ ...ISSUED, ...c }, ON, waiting, "2027-03-02").length;
    expect(n({}, true)).toBe(1);
    expect(n({ ownRoad: true }, false)).toBe(1);
    expect(n({}, false)).toBe(0);
    expect(n({ householdRole: "spouse" }, true)).toBe(0);
    expect(n({ householdRole: "child", ownCase: true }, true)).toBe(0);
  });
});

describe("the reminders after an immigrant visa is issued", () => {
  it("come 3, 30, 90 and 150 days after it, each standing until the next, and end six months on", () => {
    const at = (today: string) => visaIssuedNotice(ISSUED, today);
    expect(at("2027-02-02")).toBeNull();
    expect(at("2027-02-03")).toBe("visa:2027-01-31:3");
    expect(at("2027-03-01")).toBe("visa:2027-01-31:3");
    expect(at("2027-03-02")).toBe("visa:2027-01-31:30");
    expect(at("2027-05-01")).toBe("visa:2027-01-31:90");
    expect(at("2027-06-30")).toBe("visa:2027-01-31:150");
    expect(at("2027-07-31")).toBe("visa:2027-01-31:150");
    expect(at("2027-08-01")).toBeNull();
  });

  it("stop once the person has entered or has the card, after a refusal, and on any case that doesn't end at a consulate", () => {
    const none: Record<string, unknown>[] = [
      { visaIssuedDate: undefined },
      { visaIssuedDate: "soon" },
      { visaIssuedDate: "2027-03-20" },
      { usEntryDate: "2027-02-20" },
      { cardProducedDate: "2027-02-25" },
      { cardReceivedDate: "2027-02-28" },
      { visaRefusalDate: "2027-02-10" },
      { greenCardPath: "adjustment" },
      { caseStatus: "closed" },
      { caseStatus: "complete" },
      ...["asylum", ...NO_GREEN_CARD_BASES].map((caseBasis) => ({ caseBasis })),
    ];
    for (const facts of none) expect(visaIssuedNotice({ ...ISSUED, ...facts }, "2027-03-02"), JSON.stringify(facts)).toBeNull();
    // A refusal the visa came after is over.
    expect(visaIssuedNotice({ ...ISSUED, visaRefusalDate: "2026-11-10" }, "2027-03-02")).not.toBeNull();
    expect(visaIssuedNotice({ ...ISSUED, caseBasis: "family" }, "2027-03-02")).not.toBeNull();
  });

  it("name the fee and the day printed on the visa, and no last day of ours", () => {
    const context = { deadlineType: "visa_issued_next" as const, daysUntilDeadline: 0, deadlineDate: "2027-03-02", caseLabel: "your case" };
    expect(generateNotificationTitle("deadline_reminder", context)).toBe("Before you travel on your immigrant visa");
    const message = generateNotificationMessage("deadline_reminder", context);
    expect(message).toMatch(/^For your case, the immigrant visa has been issued\. Pay USCIS's immigrant fee online/);
    expect(message).toContain(`$${FEE_SCHEDULE.immigrantFee} a person`);
    expect(message).toContain("by the expiration date printed on the visa");
    expect(message).not.toMatch(/2027/);
    expect(deadlineReminderNote("visa_issued_next")).toContain("add the day to your case");
    const row = { urgency: "urgent", daysUntil: 0, deadlineType: formatDeadlineType("visa_issued_next") };
    expect(digestItemWords([row]).subject).toBe("Before you travel on your immigrant visa");
    expect(digestItemWords([row, { urgency: "urgent", daysUntil: 0, deadlineType: "RFE response due" }]).subject).toBe("2 case dates need your attention");
  });

  it("are off until the switch is on, then go to an account that allows this use alone", async () => {
    const { t, me } = await setup(ISSUED, VISA_ISSUED_VERSION);
    vi.stubEnv("VISA_ISSUED_REMINDER_OPEN", "");
    expect(await due(t)).toEqual([]);
    vi.stubEnv("VISA_ISSUED_REMINDER_OPEN", "on");
    expect(await due(t)).toEqual(["visa:2027-01-31:30"]);
    await t.run((ctx) => ctx.db.patch(me.userId, { signupPolicyVersion: FILING_DAY_VERSION }));
    expect(await due(t)).toEqual([]);
    await me.mutation(api.savedFactUses.answer, { use: "visaIssued", yes: true });
    expect(await due(t)).toHaveLength(1);
    await me.mutation(api.savedFactUses.answer, { use: "visaIssued", yes: false });
    expect(await due(t)).toEqual([]);
  });

  it("are one notice and one email row, never again once told, even with the notice deleted", async () => {
    vi.stubEnv("VISA_ISSUED_REMINDER_OPEN", "on");
    const { t, id } = await setup(ISSUED, VISA_ISSUED_VERSION);
    await run(t);
    const [first, ...rest] = await told(t);
    expect(rest).toEqual([]);
    expect(first).toMatchObject({ caseId: id, deadlineType: "visa_issued_next", priority: "normal" });
    expect(await emails(t)).toEqual(["Before you travel on your immigrant visa"]);
    await t.run((ctx) => ctx.db.delete(first!._id as Id<"notifications">));
    await run(t);
    expect(await told(t)).toEqual([]);
    expect(await emails(t)).toHaveLength(1);
    vi.setSystemTime(new Date("2027-05-04T14:00:00Z"));
    await run(t);
    expect(await told(t)).toHaveLength(1);
  });

  it("are, on the first run, the newest one a visa issued long ago has come to, never the ones before it", async () => {
    vi.stubEnv("VISA_ISSUED_REMINDER_OPEN", "on");
    const { t } = await setup({ ...ISSUED, visaIssuedDate: "2026-11-20" }, VISA_ISSUED_VERSION);
    expect(await due(t)).toEqual(["visa:2026-11-20:90"]);
    await run(t);
    await run(t);
    expect(await told(t)).toHaveLength(1);
    expect(await emails(t)).toHaveLength(1);
  });

  it("aren't claimed when the entry was saved after the run read the case", async () => {
    vi.stubEnv("VISA_ISSUED_REMINDER_OPEN", "on");
    const { t, id } = await setup({ ...ISSUED, usEntryDate: "2027-03-01" }, VISA_ISSUED_VERSION);
    expect(await t.mutation(internal.caseNotices.claim, { caseId: id, key: "visa:2027-01-31:30", today: "2027-03-02" })).toBe(false);
  });

  it("stay in the app with reminder emails off, and reach no second recipient", async () => {
    vi.stubEnv("VISA_ISSUED_REMINDER_OPEN", "on");
    const { t } = await setup(ISSUED, VISA_ISSUED_VERSION, { jobTitle: "Waiting on my own case", emailDeadlineReminders: false });
    await run(t);
    expect(await told(t)).toHaveLength(1);
    expect(await emails(t)).toEqual([]);
    const prefs = { emailNotificationsEnabled: true, emailDeadlineReminders: true };
    for (const deadlineType of CASE_NOTICE_TYPES) {
      expect(copiesByCase([{ caseId: "c", deadlineType, deadlineDate: "2027-03-02", daysUntilDeadline: 0, userPrefs: prefs }] as never).size).toBe(0);
    }
  });

  it("go to no locked account", async () => {
    vi.stubEnv("VISA_ISSUED_REMINDER_OPEN", "on");
    const { t } = await setup(ISSUED, VISA_ISSUED_VERSION, { jobTitle: "Waiting on my own case", suspendedAt: 1, suspendedReason: "By hand" });
    expect(await due(t)).toEqual([]);
  });
});

describe("the notice that a proclamation adds or removes the country on a case", () => {
  const change = (c: Partial<TravelBanChange>): TravelBanChange => ({ name: "Proclamation 1", published: "2027-02-26", recorded: "2027-03-01", url: "https://www.federalregister.gov/x", added: [], removed: [], ...c });
  const ABROAD = { greenCardPath: "consular", caseStatus: "consular", countryOfBirth: "KE" };
  const at = (facts: object, c: Partial<TravelBanChange>, today = "2027-03-02", citizenship = true) => travelBanNotice({ ...ABROAD, ...facts }, today, citizenship, [change(c)]);
  const ADDED = { type: "travel_ban_added", key: "ban:2027-02-26:added:KE" };

  it("says which way it moved, once a change", () => {
    expect(at({}, { added: ["UG", "KE"] })).toEqual(ADDED);
    expect(at({}, { removed: ["KE"] })).toEqual({ type: "travel_ban_removed", key: "ban:2027-02-26:removed:KE" });
    expect(at({}, { added: ["UG"], removed: ["CU"] })).toBeNull();
    expect(at({ countryOfBirth: " ke" }, { added: ["KE"] })).toEqual(ADDED);
    expect(at({ countryOfBirth: undefined }, { added: ["KE"] })).toBeNull();
  });

  it("goes by the country of citizenship when the case holds one, as the caution on the page does", () => {
    expect(at({ citizenshipCountry: "GB" }, { added: ["KE"] })).toBeNull();
    expect(at({ citizenshipCountry: "KE", countryOfBirth: "GB" }, { added: ["KE"] })).toEqual(ADDED);
    // While a case can't keep a citizenship, one left on it isn't read.
    expect(at({ citizenshipCountry: "GB" }, { added: ["KE"] }, "2027-03-02", false)).toEqual(ADDED);
  });

  it("is news for 30 days from the day our list took the change, and never before it", () => {
    expect(BAN_NEWS_DAYS).toBe(30);
    expect(at({}, { added: ["KE"] }, "2027-02-28")).toBeNull();
    expect(at({}, { added: ["KE"] }, "2027-03-31")).toEqual(ADDED);
    expect(at({}, { added: ["KE"] }, "2027-04-01")).toBeNull();
  });

  it("tells only the newest of two changes that name the country", () => {
    const first = change({ added: ["KE"] });
    const second = change({ published: "2027-03-01", recorded: "2027-03-02", removed: ["KE"] });
    for (const list of [[first, second], [second, first]]) expect(travelBanNotice(ABROAD, "2027-03-02", true, list)?.type).toBe("travel_ban_removed");
  });

  it("is only for a case that ends at a consulate, until the person has entered or has the card", () => {
    for (const facts of [{ greenCardPath: "adjustment" }, { greenCardPath: undefined, caseStatus: "i485" }, { caseStatus: "closed" }, { usEntryDate: "2027-02-01" }, { cardReceivedDate: "2027-02-01" }, ...["asylum", ...NO_GREEN_CARD_BASES].map((caseBasis) => ({ caseBasis }))]) {
      expect(at(facts, { added: ["KE"] }), JSON.stringify(facts)).toBeNull();
    }
    expect(at({ caseBasis: "family" }, { added: ["KE"] })).toEqual(ADDED);
  });

  it("never names the country, and says what it was read from", () => {
    for (const deadlineType of ["travel_ban_added", "travel_ban_removed"] as const) {
      const message = generateNotificationMessage("deadline_reminder", { deadlineType, daysUntilDeadline: 0, deadlineDate: "2027-03-02", caseLabel: "your case" });
      expect(message).toMatch(/^For your case, /);
      expect(message).toContain("We read it from your country of citizenship if the case has one, and from your country of birth if not.");
      expect(digestItemWords([{ urgency: "urgent", daysUntil: 0, deadlineType: formatDeadlineType(deadlineType) }]).subject).toBe(CASE_NOTICE_WORDS[deadlineType].label);
    }
  });

  it("goes to one account that allows it, once, and to none with product updates off", async () => {
    const list = TRAVEL_BAN_CHANGES as TravelBanChange[];
    list.push(change({ added: ["KE"] }));
    try {
      const { t, me } = await setup(ABROAD, TRAVEL_BAN_VERSION);
      vi.stubEnv("TRAVEL_BAN_NOTICE_OPEN", "");
      expect(await due(t)).toEqual([]);
      vi.stubEnv("TRAVEL_BAN_NOTICE_OPEN", "on");
      expect(await due(t)).toEqual([ADDED.key]);
      await t.run((ctx) => ctx.db.patch(me.userId, { signupPolicyVersion: VISA_ISSUED_VERSION }));
      expect(await due(t)).toEqual([]);
      await me.mutation(api.savedFactUses.answer, { use: "travelBan", yes: true });
      product.off = true;
      await run(t);
      expect(await told(t)).toEqual([]);
      product.off = false;
      await run(t);
      await run(t);
      expect((await told(t)).map((n) => n.deadlineType)).toEqual(["travel_ban_added"]);
      expect(await emails(t)).toEqual([CASE_NOTICE_WORDS.travel_ban_added.label]);
    } finally {
      list.pop();
    }
  });
});

describe("the notice that people report interviews at the case's consulate again", () => {
  const WAITING = { greenCardPath: "consular", caseStatus: "consular", consularPost: "london" };
  const AGAIN = { since: "2026-08-25", posts: ["london", "paris"] };
  const KEY = "interviews:2026-08:london";
  const doc = (d: Record<string, unknown> = {}) =>
    JSON.stringify({ today: "2027-03-02", since: "2026-08-25", posts: [{ post: "london", count: 6, first: "2027-01-20", newest: "2027-02-26", again: "2027-01-20" }, { post: "paris", count: 1, first: "2027-02", newest: "2027-02" }], ...d });

  it("is for a case still waiting for its interview at a consulate on the list, once a pause", () => {
    expect(interviewsAgainNotice(WAITING, AGAIN, "2027-03-02")).toEqual({ type: "interviews_again", key: KEY });
    expect(interviewsAgainNotice({ ...WAITING, consularInterviewDate: "2027-03-02" }, AGAIN, "2027-03-02")).not.toBeNull();
    const none: Record<string, unknown>[] = [
      { consularPost: undefined },
      { consularPost: "seoul" },
      { consularInterviewDate: "2027-03-01" },
      { consularAdminProcessingDate: "2027-02-01" },
      { visaRefusalDate: "2027-02-01" },
      { visaIssuedDate: "2027-02-01" },
      { usEntryDate: "2027-02-01" },
      { greenCardPath: "adjustment" },
      { caseStatus: "closed" },
      ...["asylum", ...NO_GREEN_CARD_BASES].map((caseBasis) => ({ caseBasis })),
    ];
    for (const facts of none) expect(interviewsAgainNotice({ ...WAITING, ...facts }, AGAIN, "2027-03-02"), JSON.stringify(facts)).toBeNull();
    expect(interviewsAgainNotice(WAITING, undefined, "2027-03-02")).toBeNull();
  });

  it("says it rests on people's reports, and names neither the consulate nor a day", () => {
    const message = generateNotificationMessage("deadline_reminder", { deadlineType: "interviews_again", daysUntilDeadline: 0, deadlineDate: "2027-03-02", caseLabel: "your case" });
    expect(message).toMatch(/^For your case, people report immigrant visa interviews at its consulate again\./);
    expect(message).toContain("people's own reports, unchecked");
    expect(message).toContain("State publishes no list of the consulates that have restarted");
    expect(message).not.toMatch(/2027/);
  });

  it("goes once to an account that allows it, and nothing is read while the switch is off", async () => {
    mirror.body = doc();
    const { t, me } = await setup(WAITING, INTERVIEWS_AGAIN_VERSION);
    vi.stubEnv("INTERVIEWS_AGAIN_NOTICE_OPEN", "");
    await run(t);
    expect([mirror.reads, (await told(t)).length]).toEqual([0, 0]);
    vi.stubEnv("INTERVIEWS_AGAIN_NOTICE_OPEN", "on");
    await t.run((ctx) => ctx.db.patch(me.userId, { signupPolicyVersion: TRAVEL_BAN_VERSION }));
    await run(t);
    expect(await told(t)).toEqual([]);
    await me.mutation(api.savedFactUses.answer, { use: "interviewsAgain", yes: true });
    await run(t);
    await run(t);
    expect((await told(t)).map((n) => n.deadlineType)).toEqual(["interviews_again"]);
    expect(await emails(t)).toEqual([CASE_NOTICE_WORDS.interviews_again.label]);
  });

  it("isn't told from a list with no consulate past the rule, an old list, or once the record says the pause is over", async () => {
    vi.stubEnv("INTERVIEWS_AGAIN_NOTICE_OPEN", "on");
    const { t } = await setup(WAITING, INTERVIEWS_AGAIN_VERSION);
    for (const body of [doc({ posts: [{ post: "london", count: 1, first: "2027-02", newest: "2027-02" }] }), doc({ today: "2027-02-26" })]) {
      mirror.body = body;
      await run(t);
      expect(await told(t), body).toEqual([]);
    }
    mirror.body = doc();
    record.paused = false;
    await run(t);
    expect(await told(t)).toEqual([]);
  });

  it("isn't lost when the reports can't be read: the run goes on, and the next one tells it", async () => {
    vi.stubEnv("INTERVIEWS_AGAIN_NOTICE_OPEN", "on");
    const { t } = await setup(WAITING, INTERVIEWS_AGAIN_VERSION);
    mirror.fails = true;
    await expect(run(t)).resolves.toMatchObject({ processed: 0 });
    mirror.fails = false;
    mirror.body = doc();
    await run(t);
    expect(await told(t)).toHaveLength(1);
  });
});
