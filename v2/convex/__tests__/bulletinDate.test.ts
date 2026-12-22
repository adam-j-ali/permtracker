/**
 * A reader's own priority date on their bulletin alert: whether it's current must follow the bulletin's own words
 * ("earlier than the final action date"), and the date must be gone once the alert is stopped, however it's stopped.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import { bulletinDateProblem, ownDateVerdict } from "../lib/bulletinDate";
import { turnOffAlerts } from "../lib/listMailOff";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";

const open = vi.hoisted(() => ({ value: true }));
vi.mock("../lib/bulletinDateOpen", () => ({
  get BULLETIN_DATE_OPEN() {
    return open.value;
  },
}));

const SECRET = "test-unsubscribe-secret";
const EMAIL = "reader@example.com";

describe("ownDateVerdict", () => {
  it.each([
    ["2013-08-31", "01SEP13", true, /is current: it's earlier than the new cutoff, September 1, 2013\./],
    ["2013-09-01", "01SEP13", false, /is the cutoff day itself, so it isn't current yet/],
    ["2013-09-02", "01SEP13", false, /isn't current yet: it's 1 day after the new cutoff/],
    ["2014-09-01", "01SEP13", false, /it's 365 days after the new cutoff/],
    ["2026-01-05", "C", true, /every date in this line is/],
    ["2001-01-05", "U", false, /no visas are available in this line this month/],
  ])("%s against %s", (date, cell, current, words) => {
    const verdict = ownDateVerdict(date, cell);
    expect(verdict?.current).toBe(current);
    expect(verdict?.line).toMatch(words);
  });

  it("says nothing when the cell can't be read", () => {
    expect(ownDateVerdict("2013-09-01", "see note")).toBeNull();
  });
});

describe("bulletinDateProblem", () => {
  it.each(["2026-02-30", "2027-01-01", "0214-03-01", "March 2014", ""])("refuses %j", (value) => {
    expect(bulletinDateProblem(value, "2026-12-21")).toBeTruthy();
  });
  it("takes a real past date, today included", () => {
    expect(bulletinDateProblem("2014-03-03", "2026-12-21")).toBeNull();
    expect(bulletinDateProblem("2026-12-21", "2026-12-21")).toBeNull();
  });
});

describe("the date on the alert", () => {
  const originalSecret = process.env.UNSUBSCRIBE_SECRET;
  beforeEach(() => {
    vi.useFakeTimers();
    process.env.UNSUBSCRIBE_SECRET = SECRET;
    open.value = true;
  });
  afterEach(() => {
    vi.useRealTimers();
    process.env.UNSUBSCRIBE_SECRET = originalSecret;
  });

  const ask = (t: ReturnType<typeof createTestContext>, priorityDate?: string) =>
    t.mutation(internal.bulletinAlerts.subscribe, { email: EMAIL, category: "EB2", country: "india", priorityDate });
  const row = (t: ReturnType<typeof createTestContext>) => t.run((ctx) => ctx.db.query("bulletinAlerts").first());
  const confirm = async (t: ReturnType<typeof createTestContext>) =>
    t.mutation(internal.bulletinAlerts.confirmByToken, { token: await makeUnsubscribeToken(EMAIL, SECRET, "bulletin-confirm") });

  it("waits for the confirm click", async () => {
    const t = createTestContext();
    await ask(t, "2014-03-03");
    expect(await row(t)).toMatchObject({ pendingPriorityDate: "2014-03-03" });
    expect((await row(t))?.priorityDate).toBeUndefined();
    await confirm(t);
    expect((await row(t))?.priorityDate).toBe("2014-03-03");
    expect((await row(t))?.pendingPriorityDate).toBeUndefined();
  });

  it("keeps nothing while it's closed", async () => {
    open.value = false;
    const t = createTestContext();
    expect((await ask(t, "2014-03-03")).ok).toBe(true);
    await confirm(t);
    const kept = await row(t);
    expect(kept?.priorityDate).toBeUndefined();
    expect(kept?.pendingPriorityDate).toBeUndefined();
  });

  it("refuses a date that isn't one, and writes no alert", async () => {
    const t = createTestContext();
    expect((await ask(t, "2026-02-30")).ok).toBe(false);
    expect(await row(t)).toBeNull();
  });

  it.each(["the email's link", "the preferences page", "stop everything"])("is deleted by %s", async (how) => {
    const t = createTestContext();
    await ask(t, "2014-03-03");
    await confirm(t);
    if (how === "the email's link") {
      await t.mutation(internal.bulletinAlerts.unsubscribeByToken, {
        token: await makeUnsubscribeToken(EMAIL, SECRET, "bulletin-unsubscribe"),
      });
    } else if (how === "the preferences page") {
      const { disableForEmail } = await import("../emailPrefs");
      const id = (await row(t))!._id;
      await t.run((ctx) => disableForEmail(ctx, EMAIL, "bulletin", id));
    } else {
      await t.run((ctx) => turnOffAlerts(ctx, EMAIL, Date.now()));
    }
    const kept = await row(t);
    expect(kept?.unsubscribedAt).toBeDefined();
    expect(kept?.priorityDate).toBeUndefined();
    expect(kept?.pendingPriorityDate).toBeUndefined();
  });
});
