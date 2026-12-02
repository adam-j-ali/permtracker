import { describe, it, expect } from "vitest";
import {
  createTestContext,
  createAuthenticatedContext,
  setupSchedulerTests,
  finishScheduledFunctions,
} from "../../test-utils/convex";
import { api } from "../_generated/api";

// The chat's one-time "I agree" (Privacy Policy section 6: Gemini's free tier may use what's sent): kept on the
// account with when; /api/chat sends nothing to a model until it's there.

describe("the chat's consent", () => {
  setupSchedulerTests();

  it("a new account hasn't agreed, and nobody signed out has an answer", async () => {
    const t = createTestContext();
    expect(await t.query(api.users.getAiChatConsent, {})).toBeNull();
    const authT = await createAuthenticatedContext(t, "Test User");
    await authT.mutation(api.users.ensureUserProfile, {});
    await finishScheduledFunctions(t);
    expect(await authT.query(api.users.getAiChatConsent, {})).toEqual({ accepted: false });
  });

  it("agreeing is kept with its time, and agreeing again keeps the first time", async () => {
    const t = createTestContext();
    const authT = await createAuthenticatedContext(t, "Test User");
    await authT.mutation(api.users.ensureUserProfile, {});
    await finishScheduledFunctions(t);
    const first = await authT.mutation(api.users.acceptAiChat, {});
    expect(first.acceptedAt).toBeTypeOf("number");
    expect(await authT.query(api.users.getAiChatConsent, {})).toEqual({ accepted: true });
    const again = await authT.mutation(api.users.acceptAiChat, {});
    expect(again.acceptedAt).toBe(first.acceptedAt);
  });

  it("one account's yes is its own", async () => {
    const t = createTestContext();
    const a = await createAuthenticatedContext(t, "User A");
    const b = await createAuthenticatedContext(t, "User B");
    await a.mutation(api.users.ensureUserProfile, {});
    await b.mutation(api.users.ensureUserProfile, {});
    await finishScheduledFunctions(t);
    await a.mutation(api.users.acceptAiChat, {});
    expect(await b.query(api.users.getAiChatConsent, {})).toEqual({ accepted: false });
  });

  it("can't be given without signing in", async () => {
    const t = createTestContext();
    await expect(t.mutation(api.users.acceptAiChat, {})).rejects.toThrow();
  });
});
