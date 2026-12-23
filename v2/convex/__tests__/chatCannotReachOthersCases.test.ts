/**
 * The chat assistant reads and changes cases only through the signed-in person's own token (src/app/api/chat
 * create-tools.ts and src/lib/ai/caseActions.ts call these functions with it). This proves, through those same
 * functions, that a second person signed in can never read, list or change the first person's case, notices,
 * templates or conversation, whichever function the chat calls.
 */
import { describe, expect, it } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";

setupSchedulerTests();

const CASE = { employerName: "Acme Robotics", positionTitle: "Engineer", eta9089FilingDate: "2026-05-28" };

describe("the chat can't reach another person's cases", () => {
  it("reads, lists and changes only the signed-in person's own", async () => {
    const t = createTestContext();
    const owner = await createAuthenticatedContext(t, "Owner");
    const other = await createAuthenticatedContext(t, "Someone Else");
    const caseId = await owner.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);

    // The owner sees it, through the chat's own reads.
    expect(await owner.query(api.cases.get, { id: caseId })).not.toBeNull();

    // Someone else: the read answers nothing, the chat's case search lists none of it.
    expect(await other.query(api.cases.get, { id: caseId })).toBeNull();
    const listed = await other.query(api.chatCaseData.queryCases, {});
    expect(JSON.stringify(listed ?? {})).not.toContain("Acme Robotics");

    // And every change the chat can make on a case is refused.
    await expect(other.mutation(api.cases.update, { id: caseId, employerName: "Changed" } as never)).rejects.toThrow(/do not own/);
    await expect(other.mutation(api.cases.remove, { id: caseId } as never)).rejects.toThrow(/do not own/);
    const after = await owner.query(api.cases.get, { id: caseId });
    expect(after?.employerName).toBe("Acme Robotics");
  });
});

/** A change a stranger asks for either fails or leaves the owner's record as it was; both are checked by the caller. */
async function tryAs(run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch {
    // Refused: the record is checked unchanged after.
  }
}

describe("every other function the chat calls", () => {
  it("never lets a stranger change, close, reopen, sync or find the owner's cases", async () => {
    const t = createTestContext();
    const owner = await createAuthenticatedContext(t, "Owner");
    const other = await createAuthenticatedContext(t, "Someone Else");
    const caseId = await owner.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    const before = await owner.query(api.cases.get, { id: caseId });

    await tryAs(() => other.mutation(api.cases.bulkUpdateStatus, { ids: [caseId], status: "closed", closureReason: "withdrawn" } as never));
    await tryAs(() => other.mutation(api.cases.bulkUpdateCalendarSync, { ids: [caseId], calendarSyncEnabled: !before?.calendarSyncEnabled }));
    expect(await other.mutation(api.cases.bulkMark, { ids: [caseId], isFavorite: true, onTimeline: false })).toEqual({ successCount: 0, failedCount: 1 });
    await tryAs(() => other.mutation(api.cases.disableCalendarSync, { id: caseId }));
    await tryAs(() => other.mutation(api.cases.enableCalendarSync, { id: caseId }));
    await tryAs(() => other.mutation(api.cases.bulkRemove, { ids: [caseId] }));
    await finishScheduledFunctions(t);

    const after = await owner.query(api.cases.get, { id: caseId });
    expect(after).not.toBeNull();
    expect(after?.caseStatus).toBe(before?.caseStatus);
    expect(after?.calendarSyncEnabled).toBe(before?.calendarSyncEnabled);
    expect(after?.deletedAt).toBeUndefined();
    expect(after?.isFavorite).toBe(before?.isFavorite);
    expect(after?.showOnTimeline).toBeUndefined();
    expect(await owner.mutation(api.cases.bulkMark, { ids: [caseId], isFavorite: true, onTimeline: false })).toEqual({ successCount: 1, failedCount: 0 });
    expect(await owner.query(api.cases.get, { id: caseId })).toMatchObject({ isFavorite: true, showOnTimeline: false, updatedAt: after?.updatedAt });

    // A closed case can't be reopened by anyone but its owner.
    await owner.mutation(api.cases.bulkUpdateStatus, { ids: [caseId], status: "closed", closureReason: "withdrawn" } as never);
    await expect(other.mutation(api.cases.reopenCase, { id: caseId })).rejects.toThrow();
    expect((await owner.query(api.cases.get, { id: caseId }))?.caseStatus).toBe("closed");

    // The preview of a change and the duplicate check say nothing about a case that isn't theirs.
    await expect(other.query(api.cases.previewUpdate, { id: caseId, employerName: "Changed" } as never)).rejects.toThrow();
    const dupes = await other.query(api.cases.checkDuplicates, { cases: [{ employerName: CASE.employerName }] });
    expect(dupes.duplicates).toHaveLength(0);
  });

  it("never lets a stranger read, mark or delete the owner's notices", async () => {
    const t = createTestContext();
    const owner = await createAuthenticatedContext(t, "Owner");
    const other = await createAuthenticatedContext(t, "Someone Else");
    const noticeId = await t.mutation(internal.notifications.createNotification, {
      userId: owner.userId,
      type: "system",
      title: "Private notice",
      message: "For the owner only",
      priority: "low",
    });
    expect(noticeId).not.toBeNull();

    await tryAs(() => other.mutation(api.notifications.markAsRead, { notificationId: noticeId! }));
    await tryAs(() => other.mutation(api.notifications.markAllAsRead, {}));
    await tryAs(() => other.mutation(api.notifications.deleteNotification, { notificationId: noticeId! }));
    await tryAs(() => other.mutation(api.notifications.deleteAllRead, {}));

    const row = await t.run((ctx) => ctx.db.get(noticeId!));
    expect(row).not.toBeNull();
    expect(row?.isRead).toBe(false);
  });

  it("never lets a stranger read, list, change or delete the owner's job description templates", async () => {
    const t = createTestContext();
    const owner = await createAuthenticatedContext(t, "Owner");
    const other = await createAuthenticatedContext(t, "Someone Else");
    const templateId = await owner.mutation(api.jobDescriptionTemplates.create, { name: "Owner template", description: "Private duties" });

    expect(await other.query(api.jobDescriptionTemplates.get, { id: templateId })).toBeNull();
    expect(JSON.stringify(await other.query(api.jobDescriptionTemplates.list, {}))).not.toContain("Owner template");
    expect(JSON.stringify(await other.query(api.jobDescriptionTemplates.searchByName, { query: "Owner" }))).not.toContain("Owner template");
    await tryAs(() => other.mutation(api.jobDescriptionTemplates.update, { id: templateId, name: "Changed", description: "Changed" }));
    await tryAs(() => other.mutation(api.jobDescriptionTemplates.remove, { id: templateId }));

    const kept = await owner.query(api.jobDescriptionTemplates.get, { id: templateId });
    expect(kept?.name).toBe("Owner template");
    expect(kept?.description).toBe("Private duties");
  });

  it("never lets a stranger read the owner's conversation through its summary or the tool cache", async () => {
    const t = createTestContext();
    const owner = await createAuthenticatedContext(t, "Owner");
    const other = await createAuthenticatedContext(t, "Someone Else");
    const conversationId = await owner.mutation(api.conversations.create, {});
    await owner.mutation(api.toolCache.set, { conversationId, toolName: "queryCases", queryHash: "h", queryParams: "{}", result: "Acme Robotics secret" });

    let cached: unknown = null;
    await tryAs(async () => {
      cached = await other.query(api.toolCache.get, { conversationId, toolName: "queryCases", queryHash: "h" });
    });
    expect(cached).toBeNull();
    let context: unknown = null;
    await tryAs(async () => {
      context = await other.query(api.conversationSummary.getContextMessages, { conversationId });
    });
    expect(JSON.stringify(context ?? null)).not.toContain("Acme");
    await tryAs(() =>
      other.mutation(api.conversationSummary.saveSummary, { conversationId, content: "planted", tokenCount: 1, messageCountAtSummary: 1 }),
    );
    // A summary is stored on the conversation itself.
    const conversation = await t.run((ctx) => ctx.db.get(conversationId));
    expect(JSON.stringify(conversation)).not.toContain("planted");
  });
});
