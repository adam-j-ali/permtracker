/**
 * The new uses of facts an account already saved (convex/lib/savedFactUses.ts): on for an account that signed up under
 * the policy naming them, asked once in the feature for one from before, and each its own yes or no.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { extractCalendarEvents } from "../lib/calendarEventExtractor";
import { buildDefaultProfile } from "../lib/userDefaults";
import { allowsUse, namedIn, SAVED_FACT_USES } from "../lib/savedFactUses";
import { ASYLUM_USES_VERSION, LATER_DATES_VERSION, POLICY_CONSENT_VERSION, SAVED_FACTS_VERSION, signupPolicyVersion, TODO_REMINDERS_VERSION } from "../lib/policyConsent";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

const SWITCHES = ["OPT_REMINDERS_OPEN", "N400_REMINDERS_OPEN", "INQUIRY_REMINDER_EMAIL", "CLIENT_FIRM_NAME_OPEN", "SHARED_VISA_STEP_OPEN", "ROAD_DAYS_REMINDERS_OPEN", "CASE_CONSULATE_STEPS_OPEN", "PAUSE_COUNT_OPEN", "ASYLEE_RELATIVE_OPEN", "STEP_DETAILS_OPEN", "PRIORITY_DATE_OUTSIDE_OPEN", "FIRM_ROAD_ESTIMATES_OPEN", "EMPLOYER_WEEK_OPEN", "ASYLUM_FEE_REMINDER_OPEN", "FILING_DAY_OUTSIDE_OPEN", "VISA_ISSUED_REMINDER_OPEN", "TRAVEL_BAN_NOTICE_OPEN", "INTERVIEWS_AGAIN_NOTICE_OPEN", "NVC_DAY_NOTICE_OPEN", "PERM_REVIEW_FIGURES_OPEN", "ASYLUM_WAIT_BESIDE_OPEN", "TODO_REMINDERS_OPEN"];
/** The one use whose switch is a constant of the code. */
const seasonal = vi.hoisted(() => ({ on: true }));
vi.mock("../../src/lib/alertChannels", async (original) => ({
  ...(await original<object>()),
  get SEASONAL_MATCHES_OPEN() {
    return seasonal.on;
  },
}));
/** What an account sees while its cases don't count in the public figures (countedFacts.test.ts). */
const UNCOUNTED_USES = SAVED_FACT_USES.filter((use) => use !== "permReviews" && use !== "asylumWait");
/** The same, for an account with no firm's page. */
const PERSON_USES = UNCOUNTED_USES.filter((use) => use !== "firmName");
const allOpen = () => ((seasonal.on = true), SWITCHES.forEach((s) => vi.stubEnv(s, "on")));

describe("whether an account allows a new use of its saved facts", () => {
  it("is the person's own answer, else the policy they signed up under", () => {
    for (const use of SAVED_FACT_USES) {
      expect(allowsUse(null, use)).toBe(false);
      expect(allowsUse({}, use)).toBe(false);
      expect(allowsUse({ signupPolicyVersion: LATER_DATES_VERSION }, use)).toBe(false);
      expect(allowsUse({ signupPolicyVersion: namedIn(use) }, use)).toBe(true);
      expect(allowsUse({ savedFactUses: { [use]: { yes: true, at: 1, version: SAVED_FACTS_VERSION } } }, use)).toBe(true);
      expect(allowsUse({ signupPolicyVersion: ASYLUM_USES_VERSION, savedFactUses: { [use]: { yes: false, at: 1, version: SAVED_FACTS_VERSION } } }, use)).toBe(false);
    }
  });

  it("counts a new account as agreeing only once the text naming the uses is on the site", () => {
    const allowed = () => SAVED_FACT_USES.filter((use) => allowsUse({ signupPolicyVersion: signupPolicyVersion() }, use));
    const first = ["opt", "n400", "inquiry", "firmName", "sharedVisa"];
    const texts = ["SAVED_FACTS_TEXT_LIVE", "ROAD_DAYS_TEXT_LIVE", "CASE_USES_TEXT_LIVE", "ASYLUM_USES_TEXT_LIVE", "ASYLUM_FEE_TEXT_LIVE", "PUBLIC_FIGURES_TEXT_LIVE", "FILING_DAY_TEXT_LIVE", "VISA_ISSUED_TEXT_LIVE", "TRAVEL_BAN_TEXT_LIVE", "INTERVIEWS_AGAIN_TEXT_LIVE", "NVC_SEASONAL_TEXT_LIVE", "PERM_REVIEWS_TEXT_LIVE", "ASYLUM_WAIT_TEXT_LIVE", "TODO_REMINDERS_TEXT_LIVE"];
    for (const text of texts) vi.stubEnv(text, "");
    expect(allowed()).toEqual([]);
    // A later text's flag set before an earlier one names nothing: that page isn't the one on the site.
    vi.stubEnv("ASYLUM_USES_TEXT_LIVE", "on");
    expect(allowed()).toEqual([]);
    vi.stubEnv("ASYLUM_USES_TEXT_LIVE", "");
    // From the fourth text on, each names the uses that follow in the list.
    const upTo = (last: (typeof SAVED_FACT_USES)[number]) => SAVED_FACT_USES.slice(0, SAVED_FACT_USES.indexOf(last) + 1);
    const named = texts.map((text) => (vi.stubEnv(text, "on"), allowed()));
    expect(named).toEqual([
      first,
      [...first, "roadDays"],
      [...first, "roadDays", "consulateTimes", "visaCount", "priorityOutside"].sort((a, b) => SAVED_FACT_USES.indexOf(a as never) - SAVED_FACT_USES.indexOf(b as never)),
      upTo("employerWeek"),
      upTo("asylumFee"),
      // The public figures' own text names none of these uses (lib/countedFacts.ts).
      upTo("asylumFee"),
      upTo("filingDayOutside"),
      upTo("visaIssued"),
      upTo("travelBan"),
      upTo("interviewsAgain"),
      upTo("seasonalNext"),
      upTo("permReviews"),
      upTo("asylumWait"),
      [...SAVED_FACT_USES],
    ]);
  });

  it("never comes from accepting a policy change: that text doesn't name these uses", () => {
    expect(allowsUse({ policyAcceptedVersion: "2099-01-01" } as never, "opt")).toBe(false);
  });
});

describe("the question inside a feature", () => {
  it("is asked of an account from before, for that one use, and never again after a no", async () => {
    allOpen();
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Before");
    const state = async () => await me.query(api.savedFactUses.mine, {});
    expect(await state()).toEqual(PERSON_USES.map((use) => ({ use, on: false, ask: true })));
    await me.mutation(api.savedFactUses.answer, { use: "opt", yes: true });
    await me.mutation(api.savedFactUses.answer, { use: "n400", yes: false });
    const now = Object.fromEntries((await state()).map((s) => [s.use, [s.on, s.ask]]));
    expect(now).toMatchObject({ opt: [true, false], n400: [false, false], inquiry: [false, true] });
    const user = await t.run((ctx) => ctx.db.get(me.userId));
    expect(user!.savedFactUses!.opt).toMatchObject({ yes: true, version: SAVED_FACTS_VERSION });
    // One use's yes is not the policy change's.
    expect(user!.policyAcceptedVersion).toBeUndefined();
  });

  it("isn't asked of an account that signed up under the policy naming it, which can turn each off", async () => {
    allOpen();
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "New");
    await t.run((ctx) => ctx.db.patch(me.userId, { signupPolicyVersion: TODO_REMINDERS_VERSION }));
    expect(await me.query(api.savedFactUses.mine, {})).toEqual(PERSON_USES.map((use) => ({ use, on: true, ask: false })));
    await me.mutation(api.savedFactUses.answer, { use: "sharedVisa", yes: false });
    expect((await me.query(api.savedFactUses.mine, {})).find((s) => s.use === "sharedVisa")).toEqual({ use: "sharedVisa", on: false, ask: false });
  });

  it("asks about the firm's name only of an account that holds one firm's page", async () => {
    allOpen();
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Firm");
    const email = "partner@x.test";
    await t.run(async (ctx) => {
      await ctx.db.patch(me.userId, { email });
      await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: email, emailVerified: email });
      await ctx.db.insert("firmClaims", { slug: "a", firmName: "Firm A", email, domain: "x.test", role: "partner", status: "verified", domainFilings: 0, draft: { languages: [], offices: [], focus: [] }, createdAt: 1 });
    });
    expect((await me.query(api.savedFactUses.mine, {})).map((s) => s.use)).toEqual(UNCOUNTED_USES);
  });

  it("says nothing about a use whose switch is off, signed out, and refuses an answer to one", async () => {
    for (const s of SWITCHES) vi.stubEnv(s, "");
    seasonal.on = false;
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Off");
    expect(await me.query(api.savedFactUses.mine, {})).toEqual([]);
    await me.mutation(api.savedFactUses.answer, { use: "opt", yes: true });
    expect((await t.run((ctx) => ctx.db.get(me.userId)))!.savedFactUses).toBeUndefined();
    allOpen();
    expect(await t.query(api.savedFactUses.mine, {})).toEqual([]);
  });

  it("takes the days off Google Calendar when a use of them is turned off", async () => {
    allOpen();
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Calendar");
    const deletions = async () =>
      (await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("bulkDeleteEventsByType")))).map((j) => (j.args[0] as { eventSchemaFields: string[] }).eventSchemaFields);
    await me.mutation(api.savedFactUses.answer, { use: "n400", yes: false });
    expect(await deletions()).toEqual([]);
    await me.mutation(api.savedFactUses.answer, { use: "n400", yes: true });
    await me.mutation(api.savedFactUses.answer, { use: "n400", yes: false });
    expect(await deletions()).toEqual([["n400_filing_opens"]]);
    // Only an asylum case's and an I-130's appointments: the I-485's and the consulate's stay on it.
    await me.mutation(api.savedFactUses.answer, { use: "appointments", yes: true });
    await me.mutation(api.savedFactUses.answer, { use: "appointments", yes: false });
    expect((await deletions())[1]).toEqual(["asylum_biometrics", "asylum_interview", "i130_interview"]);
  });

  it("puts an asylum or I-130 appointment on an outside calendar only for an account that allows it", async () => {
    allOpen();
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Appointments");
    const { asylum, other } = await t.run(async (ctx) => {
      const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", me.userId)).unique();
      const on = { googleCalendarConnected: true, calendarSyncEnabled: true, calendarSyncBiometrics: true, calendarSyncInterviews: true };
      if (profile) await ctx.db.patch(profile._id, on);
      else await ctx.db.insert("userProfiles", { ...buildDefaultProfile(me.userId as never), ...on } as never);
      const base = { userId: me.userId, employerName: "", positionTitle: "", caseStatus: "i485" as const, progressStatus: "working" as const, calendarSyncEnabled: true, isProfessionalOccupation: false, additionalRecruitmentMethods: [], recruitmentApplicantsCount: 0, priorityLevel: "normal" as const, isFavorite: false, notes: [], tags: [], documents: [], rfiEntries: [], rfeEntries: [], createdAt: 1, updatedAt: 1 };
      const asylum = await ctx.db.insert("cases", { ...base, caseBasis: "asylum", asylumInterviewDate: "2099-02-01" } as never);
      const other = await ctx.db.insert("cases", { ...base, caseBasis: "employment", i485InterviewDate: "2099-03-01" } as never);
      return { asylum, other };
    });
    const sent = async (caseId: typeof asylum) => {
      const data = await t.query(internal.googleCalendarSync.getCaseForCalendarSync, { caseId });
      const prefs = await t.query(internal.googleCalendarSync.getUserCalendarPreferences, { userId: me.userId });
      return extractCalendarEvents(data!, prefs, "2098-01-01", { appointments: true }).events.map((e) => e.eventType);
    };
    const syncs = async () =>
      (await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("syncCaseCalendarEvents")))).map((j) => (j.args[0] as { caseId: string }).caseId);
    expect(await sent(asylum)).toEqual([]);
    expect(await sent(other)).toEqual(["i485_interview"]);
    await me.mutation(api.savedFactUses.answer, { use: "appointments", yes: true });
    expect(await sent(asylum)).toEqual(["asylum_interview"]);
    // A yes sends what's saved already, that case alone.
    expect(await syncs()).toEqual([asylum]);
    await me.mutation(api.savedFactUses.answer, { use: "appointments", yes: false });
    expect(await sent(asylum)).toEqual([]);
    expect(await sent(other)).toEqual(["i485_interview"]);
  });

  it("lets a tab opened before the question read the visa count only for an account that allows it", async () => {
    allOpen();
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Count");
    expect(await me.query(api.myRoad.pauseCountOpen, {})).toBe(false);
    await me.mutation(api.savedFactUses.answer, { use: "visaCount", yes: true });
    expect(await me.query(api.myRoad.pauseCountOpen, {})).toBe(true);
  });
});

it("the version that puts up the banner stays where it was", () => {
  expect(POLICY_CONSENT_VERSION).toBe(LATER_DATES_VERSION);
});
