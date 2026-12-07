import { describe, expect, it } from "vitest";

import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestContext } from "../../test-utils/convex";
import { tokenFromPath } from "../calendarFeeds";

/**
 * A saved case's private calendar address: made in an action, stored only as a hash, one per case, ended by a new one
 * or by turning it off, and serving the case's own deadline dates as a calendar file.
 */
type T = ReturnType<typeof createTestContext>;

async function userWithCase(t: T, email: string, extra: Record<string, unknown> = {}) {
  return t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email });
    const caseId = await ctx.db.insert("cases", {
      userId,
      employerName: "Acme, Inc.",
      beneficiaryIdentifier: "J.D.",
      positionTitle: "Engineer",
      caseStatus: "pwd",
      progressStatus: "working",
      rfiEntries: [],
      rfeEntries: [],
      notes: [],
      isProfessionalOccupation: false,
      isFavorite: false,
      priorityLevel: "normal",
      tags: [],
      calendarSyncEnabled: false,
      documents: [],
      recruitmentApplicantsCount: 0,
      additionalRecruitmentMethods: [],
      // A wage determination expiring in the future gives the calendar one dated event.
      pwdFilingDate: "2026-01-05",
      pwdDeterminationDate: "2026-03-01",
      pwdExpirationDate: "2099-06-30",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ...extra,
    } as never);
    return { userId, caseId };
  });
}

const as = (t: T, userId: Id<"users">) => t.withIdentity({ subject: userId });
const tokenOf = (url: string) => tokenFromPath(new URL(url).pathname)!;

async function fetchFeed(t: T, url: string) {
  return t.fetch(new URL(url).pathname, { method: "GET" });
}

describe("calendar addresses", () => {
  it("makes an address once, serves the case's dates as a calendar, and keeps only a hash", async () => {
    // Arrange
    const t = createTestContext();
    const { userId, caseId } = await userWithCase(t, "a@example.com");
    // Act
    const made = await as(t, userId).action(api.calendarFeeds.create, { caseId });
    // Assert
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(made.url).toMatch(/^https:\/\/permtracker\.app\/cal\/[A-Za-z0-9]{40}\.ics$/);
    const stored = await t.run((ctx) => ctx.db.query("calendarFeeds").collect());
    expect(stored).toHaveLength(1);
    expect(JSON.stringify(stored)).not.toContain(tokenOf(made.url));
    const res = await fetchFeed(t, made.url);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/calendar/);
    const body = await res.text();
    expect(body).toContain("BEGIN:VCALENDAR");
    expect(body).toContain("DTSTART;VALUE=DATE:20990630");
  });

  it("stops the old address when a new one is made, and stops both when turned off", async () => {
    const t = createTestContext();
    const { userId, caseId } = await userWithCase(t, "b@example.com");
    const first = await as(t, userId).action(api.calendarFeeds.create, { caseId });
    const second = await as(t, userId).action(api.calendarFeeds.create, { caseId });
    if (!first.ok || !second.ok) throw new Error("both should be made");
    expect((await fetchFeed(t, first.url)).status).toBe(404);
    expect((await fetchFeed(t, second.url)).status).toBe(200);
    await as(t, userId).mutation(api.calendarFeeds.turnOff, { caseId });
    expect((await fetchFeed(t, second.url)).status).toBe(404);
  });

  it("refuses someone else's case, and answers nothing for a deleted case or a made-up address", async () => {
    const t = createTestContext();
    const owner = await userWithCase(t, "c@example.com");
    const other = await userWithCase(t, "d@example.com");
    const refused = await as(t, other.userId).action(api.calendarFeeds.create, { caseId: owner.caseId });
    expect(refused).toEqual({ ok: false, message: "That case isn't one of yours." });
    const made = await as(t, owner.userId).action(api.calendarFeeds.create, { caseId: owner.caseId });
    if (!made.ok) throw new Error("should be made");
    await t.run((ctx) => ctx.db.patch("cases", owner.caseId, { deletedAt: Date.now() } as never));
    expect((await fetchFeed(t, made.url)).status).toBe(404);
    expect((await t.fetch(`/cal/${"A".repeat(40)}.ics`, { method: "GET" })).status).toBe(404);
    expect((await t.fetch("/cal/short.ics", { method: "GET" })).status).toBe(404);
  });

  it("serves each immigration court hearing ahead as its own event once the person turns hearings on", async () => {
    const t = createTestContext();
    const { userId, caseId } = await userWithCase(t, "f@example.com", {
      courtHearings: [
        { id: "hearing-1765000000000-a1", date: "2099-02-01", kind: "master" },
        { id: "hearing-1765000000000-b2", date: "2099-05-01", kind: "individual" },
      ],
    });
    const made = await as(t, userId).action(api.calendarFeeds.create, { caseId });
    if (!made.ok) throw new Error("should be made");
    // Opt-in, like the appointments: a profile made before hearings (the switch unset) gets none; a new one has it on.
    await t.mutation(internal.users.ensureUserProfileInternal, { userId });
    const profile = await t.run((ctx) =>
      ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).unique(),
    );
    expect(profile!.calendarSyncHearings).toBe(true);
    await t.run((ctx) => ctx.db.patch("userProfiles", profile!._id, { calendarSyncHearings: undefined }));
    expect(await (await fetchFeed(t, made.url)).text()).not.toContain("hearing");
    await t.run((ctx) => ctx.db.patch("userProfiles", profile!._id, { calendarSyncHearings: true }));
    // Unfolded: a calendar file breaks a line past 75 bytes, carrying on after a space (RFC 5545 3.1).
    const body = (await (await fetchFeed(t, made.url)).text()).replace(/\r\n /g, "");
    expect(body).toContain(`UID:${caseId}-court_hearing-hearing-1765000000000-a1@permtracker.app`);
    expect(body).toContain(`UID:${caseId}-court_hearing-hearing-1765000000000-b2@permtracker.app`);
    expect(body).toContain("SUMMARY:Master calendar hearing: Acme\\, Inc.");
    expect(body).toContain("DTSTART;VALUE=DATE:20990501");
  });

  it("lists your cases with whether each address is on, never the address", async () => {
    const t = createTestContext();
    const { userId, caseId } = await userWithCase(t, "e@example.com");
    await as(t, userId).action(api.calendarFeeds.create, { caseId });
    const list = await as(t, userId).query(api.calendarFeeds.listMine, {});
    expect(list).toHaveLength(1);
    expect(list[0]!.onSince).toEqual(expect.any(Number));
    expect(JSON.stringify(list)).not.toMatch(/\/cal\//);
    expect(await t.query(internal.calendarFeeds.ownsCase, { userId, caseId })).toBe(true);
  });
});
