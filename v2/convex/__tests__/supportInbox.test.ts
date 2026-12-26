import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { threadOf } from "../lib/supportThreads";

/** The admin mail screen's data: nobody but an admin reads it, no HTML leaves the database, and a conversation is one row. */
const ADMIN = "admin@mail-screen.example";
type T = ReturnType<typeof createTestContext>;
const FIRST = { folder: "open" as const, q: "", cursor: null };

setupSchedulerTests();
beforeEach(() => {
  vi.stubEnv("ADMIN_EMAIL", ADMIN);
});
afterEach(() => vi.unstubAllEnvs());

async function admin(t: T) {
  const id = await t.run((ctx) => ctx.db.insert("users", { email: ADMIN }));
  return t.withIdentity({ subject: id, email: ADMIN });
}
const store = (t: T, over: Record<string, unknown> = {}) => t.mutation(internal.supportEmail.storeCloudflareInbound, mail(over));
const rowsOf = (t: T) => t.run((ctx) => ctx.db.query("supportEmails").collect());

function mail(over: Record<string, unknown> = {}) {
  return {
    fromEmail: "reader@example.com",
    fromName: "Sample Reader",
    toEmail: "support@permtracker.app",
    subject: "A question",
    bodyText: "How long does it take?",
    messageId: "<a1@example.com>",
    forwarded: true,
    ...over,
  };
}

describe("threadOf", () => {
  it("is the mail that started the conversation, or the message itself", () => {
    expect(threadOf({ messageId: "<b@x.example>", inReplyTo: "<a@x.example>", references: "<root@x.example> <a@x.example>" })).toBe("<root@x.example>");
    expect(threadOf({ messageId: "<b@x.example>", inReplyTo: "<a@x.example>" })).toBe("<a@x.example>");
    expect(threadOf({ messageId: "<b@x.example>" })).toBe("<b@x.example>");
  });
});

describe("the admin mail screen", () => {
  it("answers nobody but an admin", async () => {
    const t = createTestContext();
    await store(t);
    const reader = await createAuthenticatedContext(t, "Reader");
    for (const who of [t, reader]) {
      await expect(who.query(api.supportInbox.threads, FIRST)).rejects.toThrow();
      await expect(who.query(api.supportInbox.thread, { key: "<a1@example.com>" })).rejects.toThrow();
      await expect(who.mutation(api.supportInbox.setRead, { keys: ["<a1@example.com>"], read: true })).rejects.toThrow();
      await expect(who.mutation(api.supportInbox.setAllRead, {})).rejects.toThrow();
    }
  });

  it("lists a conversation once, open again when the person writes after our reply", async () => {
    const t = createTestContext();
    const a = await admin(t);
    await store(t);
    const [first] = await rowsOf(t);
    await t.mutation(internal.supportEmail.markReplied, { id: first!._id, replyBody: "About a year.", replyMessageId: "r1" });
    expect((await a.query(api.supportInbox.threads, FIRST)).rows).toEqual([]);
    expect((await a.query(api.supportInbox.threads, { ...FIRST, folder: "answered" })).rows).toMatchObject([{ count: 2, replied: true, unread: false }]);
    vi.advanceTimersByTime(1000);
    await store(t, { messageId: "<a2@example.com>", references: "<a1@example.com> <r1@permtracker.app>", bodyText: "Thank you!" });
    const open = await a.query(api.supportInbox.threads, FIRST);
    expect(open.rows).toMatchObject([{ key: "<a1@example.com>", count: 3, unread: true, replied: false, snippet: "Thank you!" }]);
    expect(open.unread).toBe(1);
    const talk = await a.query(api.supportInbox.thread, { key: "<a1@example.com>" });
    expect(talk?.messages.map((m) => [m.way, m.text])).toEqual([["in", "How long does it take?"], ["out", "About a year."], ["in", "Thank you!"]]);
  });

  it("gives an HTML message as its words, with no tag left", async () => {
    const t = createTestContext();
    const a = await admin(t);
    await store(t, { bodyText: undefined, bodyHtml: '<p>Hello</p><script>steal()</script><img src=x onerror="steal()"><scr<b></b>ipt>x' });
    const talk = await a.query(api.supportInbox.thread, { key: "<a1@example.com>" });
    expect(talk?.messages[0]?.text).toContain("Hello");
    expect(talk?.messages[0]?.text).not.toMatch(/<|steal|onerror/);
  });

  it("keeps held mail in its own folder and machine mail out of every list and count", async () => {
    const t = createTestContext();
    const a = await admin(t);
    await store(t, { messageId: "<held@example.com>", held: true, forwarded: false });
    await store(t, { messageId: "<dmarc@example.com>", toEmail: "dmarc@permtracker.app" });
    await store(t, { messageId: "<notice@example.com>", notice: true });
    expect(await a.query(api.supportInbox.threads, { ...FIRST, folder: "all" })).toMatchObject({ rows: [], unread: 0 });
    expect((await a.query(api.supportInbox.threads, { ...FIRST, folder: "held" })).rows).toMatchObject([{ key: "<held@example.com>", held: true }]);
  });

  it("goes through every conversation once, page by page", async () => {
    const t = createTestContext();
    const a = await admin(t);
    for (let i = 0; i < 30; i++) {
      await store(t, { messageId: `<m${i}@example.com>`, subject: `Question ${i}` });
      vi.advanceTimersByTime(1000);
    }
    const one = await a.query(api.supportInbox.threads, FIRST);
    const two = await a.query(api.supportInbox.threads, { ...FIRST, cursor: one.next });
    expect([one.rows.length, two.rows.length, two.next]).toEqual([25, 5, null]);
    expect(new Set([...one.rows, ...two.rows].map((r) => r.key)).size).toBe(30);
  });

  it("marks one conversation, puts it back to new, and marks all", async () => {
    const t = createTestContext();
    const a = await admin(t);
    for (let i = 0; i < 3; i++) await store(t, { messageId: `<m${i}@example.com>` });
    const unread = async () => (await a.query(api.supportInbox.threads, FIRST)).unread;
    await a.mutation(api.supportInbox.setRead, { keys: ["<m0@example.com>"], read: true });
    expect(await unread()).toBe(2);
    await a.mutation(api.supportInbox.setRead, { keys: ["<m0@example.com>"], read: false });
    expect(await unread()).toBe(3);
    await a.mutation(api.supportInbox.setAllRead, {});
    expect(await unread()).toBe(0);
  });

  it("fills in the mail stored before it, read already, and changes nothing the second time", async () => {
    const t = createTestContext();
    const a = await admin(t);
    await t.run(async (ctx) => {
      for (let i = 0; i < 120; i++) {
        const { forwarded: _, ...old } = mail({ messageId: `<old${i}@example.com>` });
        await ctx.db.insert("supportEmails", { ...old, resendEmailId: "x", status: "forwarded", createdAt: 1_760_000_000_000 + i });
      }
    });
    await t.mutation(internal.supportInbox.fillIn, {});
    await finishScheduledFunctions(t);
    const rows = await rowsOf(t);
    expect(rows.every((r) => r.thread === r.messageId && r.readAt === r.createdAt && r.find?.includes("reader@example.com"))).toBe(true);
    expect(await t.mutation(internal.supportInbox.fillIn, {})).toBe(0);
    expect((await a.query(api.supportInbox.threads, FIRST)).unread).toBe(0);
  });
});
