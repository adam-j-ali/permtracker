/**
 * What the chat's storage holds, and what a delete leaves (Oct 12 2026).
 *
 * Every read of a conversation's messages used to collect the whole table
 * slice, message parts had no length limit, a deleted conversation's title and
 * summary stayed in the audit log for good, and its cached tool answers stayed
 * behind. Each rule below is said where it bites (convex/lib/chatLimits.ts).
 */
import { describe, it, expect } from "vitest";
import { ConvexError } from "convex/values";
import {
  createTestContext,
  createAuthenticatedContext,
  setupSchedulerTests,
  finishScheduledFunctions,
} from "../../test-utils/convex";
import { api } from "../_generated/api";
import { CHAT_LIMITS } from "../lib/chatLimits";

const codeOf = async (p: Promise<unknown>): Promise<string | undefined> => {
  try {
    await p;
    return undefined;
  } catch (e) {
    return e instanceof ConvexError ? (e.data as { code?: string }).code : String(e);
  }
};

describe("chat storage limits", () => {
  setupSchedulerTests();

  it("refuses a message longer than the composer allows", async () => {
    const t = createTestContext();
    const asUser = await createAuthenticatedContext(t);
    const conversationId = await asUser.mutation(api.conversations.create, {});
    expect(
      await codeOf(
        asUser.mutation(api.conversationMessages.createUserMessage, {
          conversationId,
          content: "x".repeat(CHAT_LIMITS.userMessageChars + 1),
        }),
      ),
    ).toBe("message_too_long");
  });

  it("refuses a new question in a full conversation", async () => {
    const t = createTestContext();
    const asUser = await createAuthenticatedContext(t);
    const conversationId = await asUser.mutation(api.conversations.create, {});
    await t.run(async (ctx) => {
      for (let i = 0; i < CHAT_LIMITS.messagesPerConversation; i++) {
        await ctx.db.insert("conversationMessages", { conversationId, role: "user", content: `m${i}`, createdAt: i });
      }
    });
    expect(
      await codeOf(
        asUser.mutation(api.conversationMessages.createUserMessage, { conversationId, content: "one more" }),
      ),
    ).toBe("conversation_full");
  });

  it("keeps each part of a reply to its limit, saying where it was cut", async () => {
    const t = createTestContext();
    const asUser = await createAuthenticatedContext(t);
    const conversationId = await asUser.mutation(api.conversations.create, {});
    await asUser.mutation(api.conversationMessages.createAssistantMessage, {
      conversationId,
      content: "a".repeat(CHAT_LIMITS.assistantMessageChars + 50),
      toolCalls: [{ tool: "queryCases", arguments: "{}", result: "r".repeat(CHAT_LIMITS.toolResultChars + 50), status: "success" }],
    });
    const [saved] = await asUser.query(api.conversationMessages.list, { conversationId });
    expect(saved!.content.startsWith("a".repeat(CHAT_LIMITS.assistantMessageChars))).toBe(true);
    expect(saved!.content).toMatch(/\[cut at 60,000 characters\]$/);
    expect(saved!.toolCalls![0]!.result).toMatch(/\[cut at 40,000 characters\]$/);
  });

  it("keeps a long JSON tool result as JSON the chat can still read, saying it was cut", async () => {
    // The app parses every stored tool result (useToolOrchestrator); a JSON answer cut mid-string failed there.
    const t = createTestContext();
    const asUser = await createAuthenticatedContext(t);
    const conversationId = await asUser.mutation(api.conversations.create, {});
    const rows = Array.from({ length: 3000 }, (_, i) => ({ case: `case ${i}`, note: "line one\nline two" }));
    const result = JSON.stringify({ rows });
    expect(result.length).toBeGreaterThan(CHAT_LIMITS.toolResultChars);
    await asUser.mutation(api.conversationMessages.createAssistantMessage, {
      conversationId,
      content: "ok",
      toolCalls: [{ tool: "queryCases", arguments: "{}", result, status: "success" }],
    });
    const [saved] = await asUser.query(api.conversationMessages.list, { conversationId });
    const stored = saved!.toolCalls![0]!.result!;
    const parsed = JSON.parse(stored) as { cut?: boolean; chars?: number; start?: string };
    expect(parsed.cut).toBe(true);
    expect(parsed.chars).toBe(result.length);
    expect(result.startsWith(parsed.start!)).toBe(true);
    expect(stored.length).toBeLessThanOrEqual(CHAT_LIMITS.toolResultChars + 500);
  });

  it("deletes a conversation's cached tool answers, and logs no words from it", async () => {
    const t = createTestContext();
    const asUser = await createAuthenticatedContext(t);
    const conversationId = await asUser.mutation(api.conversations.create, { title: "Acme Corp worker Jane" });
    await t.run(async (ctx) => {
      await ctx.db.patch(conversationId, {
        summary: { content: "Discussed Jane's PWD", tokenCount: 5, messageCountAtSummary: 2, lastSummarizedAt: 1 },
      });
      await ctx.db.insert("toolCache", {
        conversationId,
        toolName: "query_cases",
        queryHash: "h",
        queryParams: "{}",
        result: '{"cases":[{"employerName":"Acme Corp"}]}',
        createdAt: 1,
        expiresAt: Date.now() + 60_000,
      });
    });

    await asUser.mutation(api.conversations.deleteConversation, { id: conversationId });

    const { cached, audit } = await t.run(async (ctx) => ({
      cached: await ctx.db.query("toolCache").collect(),
      audit: await ctx.db.query("auditLogs").collect(),
    }));
    expect(cached).toHaveLength(0);
    const logged = JSON.stringify(audit);
    expect(logged).not.toContain("Acme");
    expect(logged).not.toContain("Jane");
    expect(audit.length).toBeGreaterThan(0);
  });

  it("deletes every conversation, past one transaction's batch", async () => {
    const t = createTestContext();
    const asUser = await createAuthenticatedContext(t);
    await t.run(async (ctx) => {
      for (let i = 0; i < 23; i++) {
        await ctx.db.insert("conversations", {
          userId: asUser.userId,
          title: `c${i}`,
          isArchived: false,
          createdAt: i,
          updatedAt: i,
        });
      }
    });
    await asUser.mutation(api.conversations.deleteAll, {});
    await finishScheduledFunctions(t);
    const left = await t.run(async (ctx) => ctx.db.query("conversations").collect());
    expect(left).toHaveLength(0);
  });

  it("lists conversations newest first", async () => {
    const t = createTestContext();
    const asUser = await createAuthenticatedContext(t);
    await t.run(async (ctx) => {
      for (const [title, updatedAt] of [["old", 1], ["newest", 3], ["middle", 2]] as const) {
        await ctx.db.insert("conversations", { userId: asUser.userId, title, isArchived: false, createdAt: 1, updatedAt });
      }
    });
    const list = await asUser.query(api.conversations.list, {});
    expect(list.map((c) => c.title)).toEqual(["newest", "middle", "old"]);
  });
});

describe("chat quota", () => {
  it("answers ok until the hourly bucket is spent, then says how long to wait", async () => {
    const t = createTestContext();
    const asUser = await createAuthenticatedContext(t);
    for (let i = 0; i < 20; i++) {
      expect(await asUser.mutation(api.chatQuota.takeTurn, {})).toEqual({ ok: true });
    }
    const refused = await asUser.mutation(api.chatQuota.takeTurn, {});
    expect(refused).toMatchObject({ ok: false, window: "hour" });
    expect((refused as { retryAfterMs: number }).retryAfterMs).toBeGreaterThan(0);
  });

  it("counts each account on its own", async () => {
    const t = createTestContext();
    const first = await createAuthenticatedContext(t, "First");
    const second = await createAuthenticatedContext(t, "Second");
    for (let i = 0; i < 20; i++) await first.mutation(api.chatQuota.takeTurn, {});
    expect(await second.mutation(api.chatQuota.takeTurn, {})).toEqual({ ok: true });
  });
});

describe("the assistant's tool counts", () => {
  setupSchedulerTests();

  it("counts calls, failures and refusals by tool, and stores nothing a person wrote", async () => {
    const t = createTestContext();
    const asUser = await createAuthenticatedContext(t);
    const conversationId = await asUser.mutation(api.conversations.create, {});
    const ask = (id: string) => JSON.stringify({ requiresPermission: true, toolCallId: id });
    await asUser.mutation(api.conversationMessages.createAssistantMessage, {
      conversationId,
      content: "Done.",
      toolCalls: [
        { tool: "lookupDolCase", arguments: '{"caseNumber":"G-100-00000-000001"}', result: "{}", status: "success" },
        { tool: "lookupDolCase", arguments: "{}", result: '{"error":"Pat Doe not found"}', status: "error" },
        { tool: "deleteCase", arguments: "{}", result: ask("a"), status: "pending" },
        { tool: "updateCase", arguments: "{}", result: ask("b"), status: "pending" },
        // The browser names the tool, so a name that isn't one of ours is never written down.
        { tool: "Pat Doe, G-100-00000-000001", arguments: "{}", status: "success" },
      ],
    });
    const answer = (toolCallId: string, result: unknown) =>
      asUser.mutation(api.conversationMessages.updateToolCallResult, { conversationId, toolCallId, result: JSON.stringify(result), status: "error" });
    await answer("a", { denied: true });
    await answer("b", { error: "Couldn't save" });
    const rows = await t.run((ctx) => ctx.db.query("chatToolDays").collect());
    expect(rows.map(({ tool, called, failed, declined }) => [tool, called, failed, declined]).sort()).toEqual([
      ["deleteCase", 1, 0, 1],
      ["lookupDolCase", 2, 1, 0],
      ["other", 1, 0, 0],
      ["updateCase", 1, 1, 0],
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/Pat|G-100/);
    await expect(asUser.query(api.chatToolCounts.forAdmin, { since: "2026-01-01" })).rejects.toThrow();
  });
});
