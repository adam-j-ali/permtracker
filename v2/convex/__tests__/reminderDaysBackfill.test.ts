/**
 * Accounts still on the five reminder days every account had before Dec 1 2026 (30, 14, 7, 3 and 1 day) move to the
 * schedule a new account gets: a month, a week and a day before (owner, Dec 1 2026, 9:05 PM). A one-time change run by
 * hand, a page at a time: `dryRun` counts and writes nothing, a second run changes nothing, and any other list (one a
 * person chose) stays as it is.
 */
import { describe, it, expect } from "vitest";
import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { buildDefaultProfile, DEFAULT_REMINDER_DAYS, isOldReminderDays } from "../lib/userDefaults";

type T = ReturnType<typeof createTestContext>;

async function profileWith(t: T, name: string, days: number[], deleted = false): Promise<Id<"userProfiles">> {
  return t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { name, email: `${name.toLowerCase().replace(/\s+/g, ".")}@example.com` });
    return ctx.db.insert("userProfiles", {
      ...buildDefaultProfile(userId),
      reminderDaysBefore: days,
      ...(deleted ? { deletedAt: Date.now() } : {}),
    });
  });
}

async function daysOf(t: T, id: Id<"userProfiles">): Promise<number[]> {
  const p = await t.run((ctx) => ctx.db.get(id));
  return [...(p?.reminderDaysBefore ?? [])].map(Number);
}

/** Every page, as someone running it by hand would: the cursor each page prints, until it says done. */
async function runAllPages(t: T, dryRun: boolean, numItems = 2) {
  let cursor: string | null = null;
  let read = 0;
  let changed = 0;
  for (let i = 0; i < 50; i++) {
    const page: { read: number; changed: number; cursor: string; done: boolean } = await t.mutation(
      internal.reminderDaysBackfill.moveOldFiveDays,
      { cursor, dryRun, numItems },
    );
    read += page.read;
    changed += page.changed;
    if (page.done) return { read, changed };
    cursor = page.cursor;
  }
  throw new Error("never finished");
}

describe("moving accounts off the old five reminder days", () => {
  it("knows the old five days in any order, and nothing else", () => {
    expect(isOldReminderDays([1, 3, 7, 14, 30])).toBe(true);
    expect(isOldReminderDays([30, 14, 7, 3, 1])).toBe(true);
    expect(isOldReminderDays([1, 7, 30])).toBe(false);
    expect(isOldReminderDays([3, 14])).toBe(false);
    expect(isOldReminderDays([1, 3, 7, 14, 30, 60])).toBe(false);
    expect(isOldReminderDays([1, 3, 7, 14])).toBe(false);
    expect(isOldReminderDays([])).toBe(false);
  });

  it("a dry run counts the accounts on the old five days and writes nothing", async () => {
    const t = createTestContext();
    const old = await profileWith(t, "Old One", [1, 3, 7, 14, 30]);
    const reordered = await profileWith(t, "Old Two", [30, 14, 7, 3, 1]);
    await profileWith(t, "New One", [1, 7, 30]);
    await profileWith(t, "Chosen", [3, 14]);

    const { read, changed } = await runAllPages(t, true);

    expect(read).toBe(4);
    expect(changed).toBe(2);
    expect(await daysOf(t, old)).toEqual([1, 3, 7, 14, 30]);
    expect(await daysOf(t, reordered)).toEqual([30, 14, 7, 3, 1]);
  });

  it("moves those accounts to a month, a week and a day, keeps a chosen list, and a second run changes nothing", async () => {
    const t = createTestContext();
    const old = await profileWith(t, "Old One", [1, 3, 7, 14, 30]);
    const reordered = await profileWith(t, "Old Two", [30, 14, 7, 3, 1]);
    const chosen = await profileWith(t, "Chosen", [3, 14]);
    const already = await profileWith(t, "New One", [1, 7, 30]);
    const gone = await profileWith(t, "Deleted", [1, 3, 7, 14, 30], true);

    const first = await runAllPages(t, false);
    expect(first.changed).toBe(2);
    expect(await daysOf(t, old)).toEqual([...DEFAULT_REMINDER_DAYS]);
    expect(await daysOf(t, reordered)).toEqual([...DEFAULT_REMINDER_DAYS]);
    expect(await daysOf(t, chosen)).toEqual([3, 14]);
    expect(await daysOf(t, already)).toEqual([1, 7, 30]);
    // A deleted account's profile is left alone: nobody is reminded from it.
    expect(await daysOf(t, gone)).toEqual([1, 3, 7, 14, 30]);

    const second = await runAllPages(t, false);
    expect(second.changed).toBe(0);
  });

  it("the one-go runner walks every page: a dry-run count first, then the change", async () => {
    const t = createTestContext();
    const old = await profileWith(t, "Old One", [1, 3, 7, 14, 30]);
    await profileWith(t, "Chosen", [3, 14]);

    const dry = await t.action(internal.reminderDaysBackfill.moveOldFiveDaysAll, { dryRun: true });
    expect(dry).toMatchObject({ dryRun: true, read: 2, changed: 1 });
    expect(await daysOf(t, old)).toEqual([1, 3, 7, 14, 30]);

    const done = await t.action(internal.reminderDaysBackfill.moveOldFiveDaysAll, {});
    expect(done).toMatchObject({ dryRun: false, changed: 1 });
    expect(await daysOf(t, old)).toEqual([...DEFAULT_REMINDER_DAYS]);
  });

  it("never touches a profile's updatedAt: nobody edited it", async () => {
    const t = createTestContext();
    const old = await profileWith(t, "Old One", [1, 3, 7, 14, 30]);
    const before = (await t.run((ctx) => ctx.db.get(old)))!.updatedAt;
    await runAllPages(t, false);
    expect((await t.run((ctx) => ctx.db.get(old)))!.updatedAt).toBe(before);
  });
});
