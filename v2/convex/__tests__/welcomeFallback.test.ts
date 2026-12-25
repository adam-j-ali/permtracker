import { describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { sendOrQueue } from "../lib/email";
import type { Id } from "../_generated/dataModel";

vi.mock("../lib/email", async (original) => ({
  ...(await original<typeof import("../lib/email")>()),
  getResend: vi.fn(),
  sendOrQueue: vi.fn(async () => ({ data: { id: "sent" }, error: null })),
}));

// The welcome email hangs on a browser reporting the first sign-in. When none does (a Google sign-in that lands on a
// public page, a tab closed at once), the server sends it, once, and only to a proven address.

describe("the welcome email no browser asked for", () => {
  setupSchedulerTests();

  type T = ReturnType<typeof createTestContext>;
  const welcomes = (t: T) =>
    t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("sendWelcomeEmail")).length);

  /** An account as the sign-up leaves it: a user, a profile, one way to sign in, no login reported. */
  async function account(t: T, provider: "google" | "password", emailVerified?: string): Promise<Id<"users">> {
    const userId = await t.run((ctx) => ctx.db.insert("users", { email: "new@example.com", name: "New" }));
    await t.run((ctx) =>
      ctx.db.insert("authAccounts", { userId, provider, providerAccountId: "x", ...(emailVerified ? { emailVerified } : {}) }),
    );
    await t.mutation(internal.users.ensureUserProfileInternal, { userId });
    return userId;
  }

  it("goes once to a Google account nobody reported", async () => {
    const t = createTestContext();
    const userId = await account(t, "google");
    expect(await t.mutation(internal.users.welcomeIfUnreported, { userId })).toBe(true);
    expect(await t.mutation(internal.users.welcomeIfUnreported, { userId })).toBe(false);
    expect(await welcomes(t)).toBe(1);
  });

  it("goes to a password account whose code was entered, never to one whose wasn't", async () => {
    const t = createTestContext();
    expect(await t.mutation(internal.users.welcomeIfUnreported, { userId: await account(t, "password", "new@example.com") })).toBe(true);
    const u = createTestContext();
    expect(await u.mutation(internal.users.welcomeIfUnreported, { userId: await account(u, "password") })).toBe(false);
    expect(await welcomes(u)).toBe(0);
  });

  it("stays quiet once a browser has reported the sign-in, and that report never sends a second one", async () => {
    const t = createTestContext();
    const authT = await createAuthenticatedContext(t, "Test User");
    await authT.mutation(api.users.ensureUserProfile, {});
    await authT.mutation(api.users.recordMyLogin, {});
    expect(await welcomes(t)).toBe(1);
    const profile = await t.run((ctx) => ctx.db.query("userProfiles").first());
    expect(await t.mutation(internal.users.welcomeIfUnreported, { userId: profile!.userId })).toBe(false);

    // The server first, the browser's report after: still one email, and the account still counts as new.
    const u = createTestContext();
    const authU = await createAuthenticatedContext(u, "Test User");
    await authU.mutation(api.users.ensureUserProfile, {});
    const late = await u.run((ctx) => ctx.db.query("userProfiles").first());
    await u.run((ctx) => ctx.db.insert("authAccounts", { userId: late!.userId, provider: "google", providerAccountId: "y" }));
    expect(await u.mutation(internal.users.welcomeIfUnreported, { userId: late!.userId })).toBe(true);
    expect(await authU.mutation(api.users.recordMyLogin, {})).toEqual({ newAccount: true });
    expect(await welcomes(u)).toBe(1);
  });

  it("never writes to an account more than a day old, or one being deleted or suspended", async () => {
    const t = createTestContext();
    const userId = await account(t, "google");
    vi.setSystemTime(Date.now() + 25 * 60 * 60 * 1000);
    expect(await t.mutation(internal.users.welcomeIfUnreported, { userId })).toBe(false);
    for (const field of ["deletedAt", "suspendedAt"] as const) {
      const u = createTestContext();
      const id = await account(u, "google");
      await u.run(async (ctx) => {
        const p = await ctx.db.query("userProfiles").first();
        await ctx.db.patch(p!._id, { [field]: Date.now() });
      });
      expect(await u.mutation(internal.users.welcomeIfUnreported, { userId: id })).toBe(false);
    }
  });

  it("reads the age from the account, never from a profile made later", async () => {
    const t = createTestContext();
    const userId = await t.run((ctx) => ctx.db.insert("users", { email: "old@example.com", name: "Old" }));
    await t.run((ctx) => ctx.db.insert("authAccounts", { userId, provider: "google", providerAccountId: "x" }));
    vi.setSystemTime(Date.now() + 90 * 24 * 60 * 60 * 1000);
    await t.mutation(internal.users.ensureUserProfileInternal, { userId });
    expect(await t.mutation(internal.users.welcomeIfUnreported, { userId })).toBe(false);
    expect(await welcomes(t)).toBe(0);
  });

  it("looks at the account again as it sends: none for one deleted, suspended or gone since", async () => {
    const send = async (change: (t: T, userId: Id<"users">) => Promise<unknown>) => {
      const t = createTestContext();
      const userId = await account(t, "google");
      expect(await t.mutation(internal.users.welcomeIfUnreported, { userId })).toBe(true);
      await change(t, userId);
      vi.mocked(sendOrQueue).mockClear();
      await t.action(internal.welcomeEmail.sendWelcomeEmail, { to: "new@example.com", userName: "New", userId });
      const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
      expect(jobs.filter((j) => j.name.includes("systemErrors"))).toEqual([]);
      return vi.mocked(sendOrQueue).mock.calls.length;
    };
    const patchProfile = (field: "deletedAt" | "suspendedAt") => (t: T) =>
      t.run(async (ctx) => ctx.db.patch((await ctx.db.query("userProfiles").first())!._id, { [field]: Date.now() }));
    expect(await send(async () => null)).toBe(1);
    expect(await send(patchProfile("deletedAt"))).toBe(0);
    expect(await send(patchProfile("suspendedAt"))).toBe(0);
    expect(await send((t, id) => t.run((ctx) => ctx.db.patch(id, { deletedAt: Date.now() })))).toBe(0);
    expect(await send((t, id) => t.run((ctx) => ctx.db.delete(id)))).toBe(0);
  });
});
