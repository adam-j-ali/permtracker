/** Who has the assistant: the managing side always, the waiting side only while its switch is on. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import { createAuthenticatedContext, createTestContext } from "../../test-utils/convex";
import { MANAGING_ROLE, OWN_CASE_ROLE } from "../lib/audience";

afterEach(() => vi.unstubAllEnvs());

const has = async (role: typeof OWN_CASE_ROLE | typeof MANAGING_ROLE) => {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Somebody");
  await me.mutation(api.users.ensureUserProfile, {});
  await me.mutation(api.onboarding.saveOnboardingRole, { role });
  return (await me.query(api.users.currentUserProfile, {}))?.hasAssistant;
};

describe("the assistant's switch", () => {
  it("is off for someone waiting on their own case until it's turned on", async () => {
    vi.stubEnv("WAITING_ASSISTANT_OPEN", "");
    expect(await has(OWN_CASE_ROLE)).toBe(false);
    vi.stubEnv("WAITING_ASSISTANT_OPEN", "on");
    expect(await has(OWN_CASE_ROLE)).toBe(true);
  });

  it("is on for someone who manages cases, whatever the switch says", async () => {
    vi.stubEnv("WAITING_ASSISTANT_OPEN", "");
    expect(await has(MANAGING_ROLE)).toBe(true);
  });
});
