/**
 * The new uses of facts an account already saved (convex/lib/savedFactUses.ts): on for an account that signed up under
 * the policy naming them, asked once in the feature for one from before, and each its own yes or no.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { allowsUse, namedIn, SAVED_FACT_USES } from "../lib/savedFactUses";
import { LATER_DATES_VERSION, POLICY_CONSENT_VERSION, ROAD_DAYS_VERSION, SAVED_FACTS_VERSION, signupPolicyVersion } from "../lib/policyConsent";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

const SWITCHES = ["OPT_REMINDERS_OPEN", "N400_REMINDERS_OPEN", "INQUIRY_REMINDER_EMAIL", "CLIENT_FIRM_NAME_OPEN", "SHARED_VISA_STEP_OPEN", "ROAD_DAYS_REMINDERS_OPEN"];
/** What an account with no firm's page sees. */
const PERSON_USES = SAVED_FACT_USES.filter((use) => use !== "firmName");
const allOpen = () => SWITCHES.forEach((s) => vi.stubEnv(s, "on"));

describe("whether an account allows a new use of its saved facts", () => {
  it("is the person's own answer, else the policy they signed up under", () => {
    for (const use of SAVED_FACT_USES) {
      expect(allowsUse(null, use)).toBe(false);
      expect(allowsUse({}, use)).toBe(false);
      expect(allowsUse({ signupPolicyVersion: LATER_DATES_VERSION }, use)).toBe(false);
      expect(allowsUse({ signupPolicyVersion: namedIn(use) }, use)).toBe(true);
      expect(allowsUse({ savedFactUses: { [use]: { yes: true, at: 1, version: SAVED_FACTS_VERSION } } }, use)).toBe(true);
      expect(allowsUse({ signupPolicyVersion: SAVED_FACTS_VERSION, savedFactUses: { [use]: { yes: false, at: 1, version: SAVED_FACTS_VERSION } } }, use)).toBe(false);
    }
  });

  it("counts a new account as agreeing only once the text naming the uses is on the site", () => {
    vi.stubEnv("SAVED_FACTS_TEXT_LIVE", "");
    for (const use of SAVED_FACT_USES) expect(allowsUse({ signupPolicyVersion: signupPolicyVersion() }, use)).toBe(false);
    vi.stubEnv("SAVED_FACTS_TEXT_LIVE", "on");
    // The text live first names every use but the DACA, TPS and asylum days, which the next one names.
    for (const use of SAVED_FACT_USES) expect(allowsUse({ signupPolicyVersion: signupPolicyVersion() }, use), use).toBe(use !== "roadDays");
    vi.stubEnv("ROAD_DAYS_TEXT_LIVE", "on");
    for (const use of SAVED_FACT_USES) expect(allowsUse({ signupPolicyVersion: signupPolicyVersion() }, use), use).toBe(true);
    vi.unstubAllEnvs();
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
    await t.run((ctx) => ctx.db.patch(me.userId, { signupPolicyVersion: ROAD_DAYS_VERSION }));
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
    expect((await me.query(api.savedFactUses.mine, {})).map((s) => s.use)).toEqual([...SAVED_FACT_USES]);
  });

  it("says nothing about a use whose switch is off, signed out, and refuses an answer to one", async () => {
    for (const s of SWITCHES) vi.stubEnv(s, "");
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
  });
});

it("the version that puts up the banner stays where it was", () => {
  expect(POLICY_CONSENT_VERSION).toBe(LATER_DATES_VERSION);
});
