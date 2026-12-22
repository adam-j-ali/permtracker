/**
 * One reminder, once, the day after, and only to a sign-up nobody confirmed: the promise in the Privacy Policy's
 * "Email Alerts Without an Account". A second reminder, or one to someone who confirmed or stopped, breaks it.
 */
import { describe, expect, it } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import { reminderEmail } from "../confirmReminder";

// Tue Dec 15 2026, 10:30 AM Eastern: the run. Yesterday is Mon Dec 14, Eastern.
const NOW = Date.UTC(2026, 11, 15, 15, 30);
const YESTERDAY_9PM_ET = Date.UTC(2026, 11, 15, 2, 0);
const TODAY_1AM_ET = Date.UTC(2026, 11, 15, 6, 0);
const TWO_DAYS_AGO = Date.UTC(2026, 11, 13, 20, 0);

type Extra = { confirmedAt?: number; unsubscribedAt?: number };
async function follow(t: ReturnType<typeof createTestContext>, email: string, createdAt: number, extra: Extra = {}) {
  await t.run(async (ctx) => {
    await ctx.db.insert("bulletinAlerts", { email, category: "EB-2", country: "india", createdAt, ...extra } as never);
  });
}

describe("the one reminder to confirm", () => {
  it("names yesterday's unconfirmed sign-ups, by the Eastern day, and nobody else's", async () => {
    const t = createTestContext();
    await follow(t, "late@example.com", YESTERDAY_9PM_ET);
    await follow(t, "today@example.com", TODAY_1AM_ET);
    await follow(t, "older@example.com", TWO_DAYS_AGO);
    await follow(t, "done@example.com", YESTERDAY_9PM_ET, { confirmedAt: YESTERDAY_9PM_ET + 1000 });
    await follow(t, "stopped@example.com", YESTERDAY_9PM_ET, { unsubscribedAt: YESTERDAY_9PM_ET + 1000 });
    const due = await t.mutation(internal.confirmReminder.claimDue, { now: NOW });
    expect(due.map((d) => d.email)).toEqual(["late@example.com"]);
    expect(due[0]!.asked[0]!.kind).toBe("bulletin");
  });

  it("never reminds twice, even when the first run died before it sent", async () => {
    const t = createTestContext();
    await follow(t, "once@example.com", YESTERDAY_9PM_ET);
    expect(await t.mutation(internal.confirmReminder.claimDue, { now: NOW })).toHaveLength(1);
    expect(await t.mutation(internal.confirmReminder.claimDue, { now: NOW + 60_000 })).toEqual([]);
  });

  it("puts everything one address asked for in one email", async () => {
    const t = createTestContext();
    await follow(t, "both@example.com", YESTERDAY_9PM_ET);
    await t.run(async (ctx) => {
      await ctx.db.insert("monthAlerts", { email: "both@example.com", form: "I-485", month: "2026-05", createdAt: YESTERDAY_9PM_ET } as never);
      await ctx.db.insert("caseStatusAlerts", { email: "both@example.com", caseNumber: "G-100-26001-000001", createdAt: YESTERDAY_9PM_ET } as never);
    });
    const due = await t.mutation(internal.confirmReminder.claimDue, { now: NOW });
    expect(due).toHaveLength(1);
    expect(due[0]!.asked.map((a) => a.kind).sort()).toEqual(["bulletin", "case", "month"]);
  });

  it("names what the click will apply: the newest choice, the date it saves, and a list ticked beside it", async () => {
    const t = createTestContext();
    await t.run(async (ctx) => {
      const at = { email: "x@example.com", createdAt: YESTERDAY_9PM_ET };
      await ctx.db.insert("monthAlerts", { ...at, form: "I-485", month: "2026-05", pendingMonth: "2026-07" } as never);
      await ctx.db.insert("bulletinAlerts", { ...at, category: "EB-2", country: "india", pendingPriorityDate: "2024-01-11" } as never);
      await ctx.db.insert("newsletterSubscribers", at as never);
    });
    const [due] = await t.mutation(internal.confirmReminder.claimDue, { now: NOW });
    const words = due!.asked.flatMap((a) => a.what).join(" | ");
    expect(words).toContain("July 2026");
    expect(words).toContain("January 11, 2024");
    expect(due!.also).toEqual(["the weekly digest"]);
    expect(reminderEmail([{ what: ["x"], confirmUrl: "u" }], due!.also).text).toContain("You also asked for the weekly digest.");
  });

  it("says it's the only one, and gives each kind its own link", () => {
    const { subject, text } = reminderEmail([
      { what: ["When the visa bulletin moves EB-2 India"], confirmUrl: "https://permtracker.app/a" },
      { what: ["The weekly digest"], confirmUrl: "https://permtracker.app/b" },
    ]);
    expect(subject).toBe("Your PERM Tracker alerts aren't on yet");
    expect(text).toContain("Confirm: https://permtracker.app/a");
    expect(text).toContain("Confirm: https://permtracker.app/b");
    expect(text).toContain("This is the only reminder");
  });
});
