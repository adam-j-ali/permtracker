/**
 * What a new password leaves on: an API key, a webhook, a calendar address or a linked chat someone else may have made
 * while they were in the account. The reset page names them (src/components/auth/AfterReset.tsx).
 */
import { afterEach, describe, expect, it } from "vitest";

import { settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { api } from "../_generated/api";

const HOUR = 3_600_000;
const NOTHING = { on: [], shared: [], moreShared: 0 };

afterEach(settleScheduled);

describe("what a new password leaves on", () => {
  it("is nothing for most accounts, and says nothing to someone signed out", async () => {
    const t = trackedTestContext();
    const userId = await t.run((ctx) => ctx.db.insert("users", { email: "pat@example.com" }));
    expect(await t.withIdentity({ subject: userId }).query(api.accountLock.stillOn, {})).toEqual(NOTHING);
    expect(await t.query(api.accountLock.stillOn, {})).toBeNull();
  });

  it("names each kind that's there, and none that has stopped or belongs to someone else", async () => {
    const t = trackedTestContext();
    const [pat, sam] = await t.run(async (ctx) => {
      const pat = await ctx.db.insert("users", { email: "pat@example.com" });
      const sam = await ctx.db.insert("users", { email: "sam@example.com" });
      const key = { account: "acct_sam", createdAt: 0, name: "k", userId: sam };
      await ctx.db.insert("apiKeys", { ...key, keyHash: "h1", keyId: "AAAAAAAA", revokedAt: 1 });
      await ctx.db.insert("apiKeys", { ...key, keyHash: "h2", keyId: "BBBBBBBB", expiresAt: Date.now() - HOUR });
      await ctx.db.insert("apiKeys", { ...key, keyHash: "h3", keyId: "CCCCCCCC", graceUntil: Date.now() - HOUR });
      // A code asked for and never used: no chat is linked.
      await ctx.db.insert("telegramAccounts", { userId: sam, createdAt: 0 });
      return [pat, sam];
    });
    expect(await t.withIdentity({ subject: sam }).query(api.accountLock.stillOn, {})).toEqual(NOTHING);

    await t.run(async (ctx) => {
      await ctx.db.insert("apiAccounts", { userId: pat, account: "acct_pat", plan: "free", createdAt: 0 });
      await ctx.db.insert("apiKeys", { userId: pat, account: "acct_pat", keyHash: "h4", keyId: "DDDDDDDD", name: "k", createdAt: 0, expiresAt: Date.now() + HOUR });
      await ctx.db.insert("webhookEndpoints", { userId: pat, account: "acct_pat", url: "https://example.com/hook", events: [], secretEnc: "x", secretHint: "x", createdAt: 0 });
      const caseId = await ctx.db.insert("cases", {
        userId: pat,
        employerName: "Example Widgets LLC",
        positionTitle: "Engineer",
        caseStatus: "pwd",
        progressStatus: "working",
        isProfessionalOccupation: false,
        isFavorite: false,
        priorityLevel: "normal",
        calendarSyncEnabled: false,
        recruitmentApplicantsCount: 0,
        ...{ rfiEntries: [], rfeEntries: [], notes: [], tags: [], documents: [], additionalRecruitmentMethods: [] },
        createdAt: 0,
        updatedAt: 0,
      });
      await ctx.db.insert("calendarFeeds", { userId: pat, caseId, tokenHash: "t", createdAt: 0 });
      await ctx.db.insert("telegramAccounts", { userId: pat, chatId: "111", createdAt: 0 });
    });
    expect(await t.withIdentity({ subject: pat }).query(api.accountLock.stillOn, {})).toMatchObject({ on: ["keys", "webhooks", "calendars", "chat"], shared: [] });
    expect(await t.withIdentity({ subject: sam }).query(api.accountLock.stillOn, {})).toEqual(NOTHING);
  });

  it("names the cases someone else still gets, the newest first, and never an ended share or another account's", async () => {
    const t = trackedTestContext();
    const [pat, sam] = await t.run(async (ctx) => {
      const pat = await ctx.db.insert("users", { email: "pat@example.com" });
      const sam = await ctx.db.insert("users", { email: "sam@example.com" });
      const add = (userId: typeof pat, employerName: string) =>
        ctx.db.insert("cases", {
          userId,
          employerName,
          positionTitle: "Engineer",
          caseStatus: "pwd",
          progressStatus: "working",
          isProfessionalOccupation: false,
          isFavorite: false,
          priorityLevel: "normal",
          calendarSyncEnabled: false,
          recruitmentApplicantsCount: 0,
          ...{ rfiEntries: [], rfeEntries: [], notes: [], tags: [], documents: [], additionalRecruitmentMethods: [] },
          createdAt: 0,
          updatedAt: 0,
        });
      const link = (caseId: Awaited<ReturnType<typeof add>>, ownerId: typeof pat, status: "invited" | "accepted" | "ended", invitedAt: number) =>
        ctx.db.insert("clientCaseLinks", { ownerId, caseId, sharedBy: "Pat", status, invitedAt, lastSentAt: invitedAt, sentCount: 1, expiresAt: Date.now() + HOUR });
      await link(await add(pat, "Linked Widgets"), pat, "accepted", 30);
      await link(await add(pat, "Ended Widgets"), pat, "ended", 90);
      await link(await add(sam, "Sam's Widgets"), sam, "invited", 99);
      await ctx.db.insert("recruitmentShares", { userId: pat, caseId: await add(pat, "Recruiting Widgets"), tokenHash: "a", createdAt: 50 });
      await ctx.db.insert("recruitmentShares", { userId: pat, caseId: await add(pat, "Stopped Widgets"), tokenHash: "b", createdAt: 80, turnedOffAt: 81 });
      const reminded = await add(pat, "Reminded Widgets");
      await ctx.db.insert("reminderRecipients", { userId: pat, caseId: reminded, email: "hr@example.com", status: "confirmed", invitedAt: 40 });
      // The same case shared a second way is one case.
      await link(reminded, pat, "invited", 20);
      return [pat, sam];
    });
    const at = async (who: typeof pat) => (await t.withIdentity({ subject: who }).query(api.accountLock.stillOn, {}))!;
    expect((await at(pat)).shared.map((s) => s.title)).toEqual(["Recruiting Widgets", "Reminded Widgets", "Linked Widgets"]);
    expect((await at(sam)).shared.map((s) => s.title)).toEqual(["Sam's Widgets"]);
  });
});
