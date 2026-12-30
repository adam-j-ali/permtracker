import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { ACCOUNT_MAIL_RULES } from "../lib/accountMailWanted";
import { buildDefaultProfile } from "../lib/userDefaults";

const TO = "pat@example.com";

/** Which of `kinds` the retry worker hands over to send, for an account with these switches. */
async function sent(kinds: string[], switches: Partial<Doc<"userProfiles">>) {
  const t = createTestContext();
  await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email: TO });
    await ctx.db.insert("userProfiles", { ...buildDefaultProfile(userId, {}), ...switches });
    for (const kind of kinds) {
      const now = Date.now();
      await ctx.db.insert("emailRetries", { kind, to: TO, payload: "{}", queuedAt: now, nextAttemptAt: now - 1, attempts: 0, lastError: "x" });
    }
  });
  const rows = await t.mutation(internal.emailLedger.claimRetries, { limit: 50 });
  const left = await t.run((ctx) => ctx.db.query("emailRetries").collect());
  expect(left).toHaveLength(rows.length);
  return rows.map((r) => r.kind).sort();
}

const ALL = Object.keys(ACCOUNT_MAIL_RULES).sort();
const without = (...off: string[]) => ALL.filter((k) => !off.includes(k));

describe("an account email waiting for a retry", () => {
  it("goes while its switches are on", async () => {
    expect(await sent(ALL, { emailStatusUpdates: true })).toEqual(ALL);
  });

  it("is dropped once its own switch is off, and the others still go", async () => {
    expect(await sent(ALL, { emailStatusUpdates: false })).toEqual(without("notification:status change", "notification:case day"));
    expect(await sent(ALL, { emailStatusUpdates: true, emailClientDates: false })).toEqual(without("notification:suggested dates"));
    expect(await sent(ALL, { emailStatusUpdates: true, emailDeadlineReminders: false })).toEqual(
      without("notification:sendDeadlineDigestEmail"),
    );
    expect(await sent(ALL, { emailStatusUpdates: true, emailWeeklyDigest: false })).toEqual(
      without("notification:sendWeeklyDigestEmail"),
    );
  });

  it("is dropped with every other once email is off, and mail no switch covers still goes", async () => {
    expect(await sent([...ALL, "notification:sendAccountDeletionEmail"], { emailNotificationsEnabled: false })).toEqual([
      "notification:sendAccountDeletionEmail",
    ]);
  });

  it("has a rule for every saved-case email, so a new one can't go out after its switch is off", () => {
    const named = [...readFileSync("convex/notificationActions.ts", "utf8").matchAll(/logContext: "([^"]+)"/g)].map((m) => `notification:${m[1]}`);
    expect(named.length).toBeGreaterThan(2);
    expect(named.filter((k) => !(k in ACCOUNT_MAIL_RULES))).toEqual([]);
  });

  it("names every kind as its send does", () => {
    const code = ["notificationActions", "daySevenEmail", "checkInEmail", "caseDayEmail"].map((f) => readFileSync(`convex/${f}.ts`, "utf8")).join("\n");
    for (const kind of ALL) {
      const named = code.includes(`sendOrQueue(ctx, "${kind}"`) || code.includes(`logContext: "${kind.replace("notification:", "")}"`);
      expect(named, kind).toBe(true);
    }
  });
});
