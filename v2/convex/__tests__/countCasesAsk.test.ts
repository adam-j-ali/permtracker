/**
 * "Count my cases in the public figures" is off until a person switches it on (Privacy Policy; USCIS's attestation
 * wants active consent for any disclosure, de-identified data included). The app asks once, on the dashboard, an
 * account that has a saved case and hasn't chosen yet: Yes switches it on, Not now is never asked again, and a choice
 * made in Settings ends the asking too. An account holding more than three cases is most likely a firm keeping its
 * clients' cases, which aren't its own to count, so it isn't asked (Settings still has the switch).
 */
import { describe, it, expect, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";

/** An account made before Dec 10 2026, when counting became the default (userDefaults.ts); `madeAt` sets another day. */
async function setup(withCase: boolean, madeAt = "2026-12-01T12:00:00-05:00") {
  vi.setSystemTime(new Date(madeAt));
  const t = createTestContext();
  const user = await createAuthenticatedContext(t, "Asked");
  await user.mutation(api.users.ensureUserProfile, {});
  if (withCase) {
    await user.mutation(api.cases.create, { employerName: "Acme", beneficiaryIdentifier: "Person", positionTitle: "Engineer" });
    await finishScheduledFunctions(t);
  }
  return { t, user };
}

describe("asking once to count an account's cases", () => {
  setupSchedulerTests();

  it("asks an account with a saved case that hasn't chosen", async () => {
    const { user } = await setup(true);
    expect(await user.query(api.users.countCasesAsk, {})).toBe(true);
  });

  it("doesn't ask an account made from Dec 10: counting is already on, with its switch in Settings", async () => {
    const { user } = await setup(true, "2026-12-10T09:00:00-05:00");
    expect(await user.query(api.users.countCasesAsk, {})).toBe(false);
    expect((await user.query(api.users.currentUserProfile, {}))?.countCaseDates).toBe(true);
  });

  it("doesn't ask an account with no case", async () => {
    const { user } = await setup(false);
    expect(await user.query(api.users.countCasesAsk, {})).toBe(false);
  });

  it("Yes switches counting on and ends the asking", async () => {
    const { user } = await setup(true);
    await user.mutation(api.users.answerCountCasesAsk, { yes: true });
    const p = await user.query(api.users.currentUserProfile, {});
    expect(p?.countCaseDates).toBe(true);
    expect(await user.query(api.users.countCasesAsk, {})).toBe(false);
  });

  it("Not now leaves it off and never asks again", async () => {
    const { user } = await setup(true);
    await user.mutation(api.users.answerCountCasesAsk, { yes: false });
    const p = await user.query(api.users.currentUserProfile, {});
    // A no is recorded as one: off, explicitly.
    expect(p?.countCaseDates).toBe(false);
    expect(p?.countCaseDatesAskedAt).toBeTypeOf("number");
    expect(await user.query(api.users.countCasesAsk, {})).toBe(false);
  });

  it("a choice made in Settings ends the asking", async () => {
    const { user } = await setup(true);
    await user.mutation(api.users.setCountCaseDates, { on: false });
    expect(await user.query(api.users.countCasesAsk, {})).toBe(false);
  });

  it("doesn't ask an account holding more than three cases, most likely a firm's clients", async () => {
    const { t, user } = await setup(true);
    for (const n of [2, 3, 4]) {
      await user.mutation(api.cases.create, { employerName: `Acme ${n}`, beneficiaryIdentifier: `Person ${n}`, positionTitle: "Engineer" });
    }
    await finishScheduledFunctions(t);
    expect(await user.query(api.users.countCasesAsk, {})).toBe(false);
  });

  it("a signed-out visitor is never asked", async () => {
    const t = createTestContext();
    expect(await t.query(api.users.countCasesAsk, {})).toBe(false);
  });
});
