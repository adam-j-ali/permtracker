import { readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { namedThread } from "../lib/mailRows";
import { textOfHtml } from "../lib/replyQuote";

/** The admin mail screen's data: nobody but an admin reads it, no HTML leaves the database, and a conversation is one row. */
const ADMIN = "admin@mail-screen.example";
type T = ReturnType<typeof createTestContext>;
/** The key of a conversation the sample reader started with this message. */
const keyOf = (id: string) => `${id}|reader@example.com`;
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

describe("namedThread", () => {
  it("is the mail that started the conversation, or the message itself", () => {
    expect(namedThread({ messageId: "<b@x.example>", inReplyTo: "<a@x.example>", references: "<root@x.example> <a@x.example>" })).toBe("<root@x.example>");
    expect(namedThread({ messageId: "<b@x.example>", inReplyTo: "<a@x.example>" })).toBe("<a@x.example>");
    expect(namedThread({ messageId: "<b@x.example>" })).toBe("<b@x.example>");
  });
});

describe("the admin mail screen", () => {
  it("answers nobody but an admin", async () => {
    const t = createTestContext();
    await store(t);
    const reader = await createAuthenticatedContext(t, "Reader");
    for (const who of [t, reader]) {
      await expect(who.query(api.supportInbox.threads, FIRST)).rejects.toThrow();
      await expect(who.query(api.supportInbox.thread, { key: keyOf("<a1@example.com>") })).rejects.toThrow();
      await expect(who.mutation(api.supportInbox.setRead, { keys: [keyOf("<a1@example.com>")], read: true })).rejects.toThrow();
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
    expect(open.rows).toMatchObject([{ key: keyOf("<a1@example.com>"), count: 3, unread: true, replied: false, snippet: "Thank you!" }]);
    expect(open.unread).toBe(1);
    const talk = await a.query(api.supportInbox.thread, { key: keyOf("<a1@example.com>") });
    expect(talk?.messages.map((m) => [m.way, m.text])).toEqual([["in", "How long does it take?"], ["out", "About a year."], ["in", "Thank you!"]]);
  });

  it("never files a stranger's mail in someone else's conversation, whatever its headers say", async () => {
    const t = createTestContext();
    const a = await admin(t);
    await store(t);
    vi.advanceTimersByTime(1000);
    const stranger = { fromEmail: "stranger@example.org", fromName: "Sample Reader" };
    // Names the reader's message, then takes the id of one the reader answered (our own, never stored here).
    await store(t, { ...stranger, messageId: "<s1@example.org>", references: "<a1@example.com>" });
    vi.advanceTimersByTime(1000);
    await store(t, { messageId: "<a2@example.com>", references: "<ours@permtracker.app>" });
    vi.advanceTimersByTime(1000);
    await store(t, { ...stranger, messageId: "<ours@permtracker.app>" });
    const { rows } = await a.query(api.supportInbox.threads, FIRST);
    expect(rows.map((r) => [r.address, r.count])).toEqual([
      ["stranger@example.org", 1],
      ["reader@example.com", 1],
      ["stranger@example.org", 1],
      ["reader@example.com", 1],
    ]);
  });

  it("keeps a person's conversation open when mail under their address is held", async () => {
    const t = createTestContext();
    const a = await admin(t);
    await store(t);
    vi.advanceTimersByTime(1000);
    await store(t, { messageId: "<spoof@example.org>", references: "<a1@example.com>", held: true, forwarded: false });
    expect((await a.query(api.supportInbox.threads, FIRST)).rows).toMatchObject([{ key: keyOf("<a1@example.com>"), count: 1, unread: true }]);
    expect((await a.query(api.supportInbox.threads, { ...FIRST, folder: "held" })).rows).toHaveLength(1);
  });

  it("gives an HTML message as its words, with no tag left", async () => {
    const t = createTestContext();
    const a = await admin(t);
    await store(t, { bodyText: undefined, bodyHtml: '<p>Hello</p><script>steal()</script><img src=x onerror="steal()"><scr<b></b>ipt>x' });
    const talk = await a.query(api.supportInbox.thread, { key: keyOf("<a1@example.com>") });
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
    expect((await a.query(api.supportInbox.threads, { ...FIRST, folder: "held" })).rows).toMatchObject([{ held: true }]);
  });

  it("goes through every conversation once, page by page", async () => {
    const t = createTestContext();
    const a = await admin(t);
    for (let i = 0; i < 15; i++) {
      await store(t, { messageId: `<m${i}@example.com>`, subject: `Question ${i}` });
      vi.advanceTimersByTime(1000);
    }
    const one = await a.query(api.supportInbox.threads, FIRST);
    const two = await a.query(api.supportInbox.threads, { ...FIRST, cursor: one.next });
    expect([one.rows.length, two.rows.length, two.next]).toEqual([12, 3, null]);
    expect(new Set([...one.rows, ...two.rows].map((r) => r.key)).size).toBe(15);
  });

  it("marks one conversation, puts it back to new, and marks all", async () => {
    const t = createTestContext();
    const a = await admin(t);
    for (let i = 0; i < 3; i++) await store(t, { messageId: `<m${i}@example.com>` });
    const unread = async () => (await a.query(api.supportInbox.threads, FIRST)).unread;
    await a.mutation(api.supportInbox.setRead, { keys: [keyOf("<m0@example.com>")], read: true });
    expect(await unread()).toBe(2);
    await a.mutation(api.supportInbox.setRead, { keys: [keyOf("<m0@example.com>")], read: false });
    expect(await unread()).toBe(3);
    await a.mutation(api.supportInbox.setAllRead, {});
    expect(await unread()).toBe(0);
  });

  it("replies to the newest message once, to the address the screen showed, for the admin alone", async () => {
    const t = createTestContext();
    const a = await admin(t);
    const send = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ id: "sent-1" }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
    await store(t);
    const to = await a.query(api.supportInbox.replyTo, { key: keyOf("<a1@example.com>") });
    expect(to).toEqual({ to: "reader@example.com", name: "Sample", answered: false });
    const words = { key: keyOf("<a1@example.com>"), to: "reader@example.com", name: "Sample", body: "About a year." };
    const reader = await createAuthenticatedContext(t, "Reader");
    await expect(reader.action(api.supportInbox.reply, words)).rejects.toThrow();
    await expect(t.action(api.supportInbox.reply, words)).rejects.toThrow();
    await expect(a.action(api.supportInbox.reply, { ...words, to: "stranger@example.org" })).rejects.toThrow("changed");
    await expect(a.action(api.supportInbox.reply, { ...words, body: "  " })).rejects.toThrow("characters");
    expect(send).not.toHaveBeenCalled();
    await a.action(api.supportInbox.reply, words);
    expect((await rowsOf(t))[0]).toMatchObject({ status: "replied", replyBody: "About a year." });
    await expect(a.action(api.supportInbox.reply, words)).rejects.toThrow("already");
    expect(send).toHaveBeenCalledTimes(1);
    send.mockRestore();
  });

  it("copies a reply to the addresses given, blind ones out of sight, and sends nothing when one isn't an address", async () => {
    const t = createTestContext();
    const a = await admin(t);
    const send = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ id: "sent-1" }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
    await store(t);
    const words = { key: keyOf("<a1@example.com>"), to: "reader@example.com", name: "Sample", body: "About a year." };
    await expect(a.action(api.supportInbox.reply, { ...words, cc: ["not an address"] })).rejects.toThrow("isn't an email address");
    await expect(a.action(api.supportInbox.reply, { ...words, bcc: Array.from({ length: 6 }, (_, i) => `p${i}@example.com`) })).rejects.toThrow("up to 5");
    expect(send).not.toHaveBeenCalled();
    await a.action(api.supportInbox.reply, { ...words, cc: ["Partner@example.com "], bcc: ["quiet@example.com", "partner@example.com"] });
    const sent = JSON.parse(String(send.mock.calls[0]?.[1]?.body)) as { to: string[]; cc: string[]; bcc: string[]; text: string; html: string };
    expect(sent).toMatchObject({ to: ["reader@example.com"], cc: ["partner@example.com"], bcc: ["quiet@example.com"] });
    expect(`${sent.text}${sent.html}`).not.toContain("quiet@example.com");
    const { messages } = (await a.query(api.supportInbox.thread, { key: words.key }))!;
    expect(messages.find((m) => m.way === "out")).toMatchObject({ cc: ["partner@example.com"], bcc: ["quiet@example.com"], original: null });
    expect(messages.find((m) => m.way === "in")).toMatchObject({ original: "a1@example.com" });
    send.mockRestore();
  });

  it("fills in the mail stored before it, read already, and changes nothing the second time", async () => {
    const t = createTestContext();
    const a = await admin(t);
    await t.run(async (ctx) => {
      for (let i = 0; i < 30; i++) {
        const { forwarded: _, ...old } = mail({ messageId: `<old${i}@example.com>`, ...(i === 29 ? { references: "<old0@example.com>" } : {}) });
        await ctx.db.insert("supportEmails", { ...old, resendEmailId: "x", status: "forwarded", createdAt: 1_760_000_000_000 + i });
      }
    });
    const filed = () => t.run((ctx) => ctx.db.query("mailRows").collect());
    await t.mutation(internal.supportInbox.fillIn, {});
    await finishScheduledFunctions(t);
    const once = await filed();
    expect([once.length, new Set(once.map((r) => r.thread)).size, once.every((r) => r.read)]).toEqual([30, 29, true]);
    await t.mutation(internal.supportInbox.fillIn, {});
    await finishScheduledFunctions(t);
    expect(await filed()).toEqual(once);
    expect((await a.query(api.supportInbox.threads, FIRST)).unread).toBe(0);
  });

  it("deletes a held message's row with the message", async () => {
    const t = createTestContext();
    const a = await admin(t);
    await store(t, { held: true, forwarded: false });
    const [held] = await rowsOf(t);
    await a.mutation(api.inboundFilter.deleteHeld, { id: held!._id });
    expect(await t.run((ctx) => ctx.db.query("mailRows").collect())).toEqual([]);
  });
});

describe("textOfHtml", () => {
  it("leaves no tag, however they're nested, and takes no longer for a crafted message", () => {
    expect(textOfHtml("<p>One</p>two<br>three &amp;lt;b&gt;")).toBe("One\ntwo\nthree &lt;b>");
    expect(textOfHtml("a<script>steal()</script>b<style>x{}</style>c")).toBe("abc");
    for (const bad of ["<".repeat(300_000), "<script>".repeat(40_000), "<scr<b></b>ipt>".repeat(20_000), "<!-- ".repeat(60_000)]) {
      const began = performance.now();
      expect(textOfHtml(bad)).not.toContain("<");
      expect(performance.now() - began).toBeLessThan(500);
    }
  });
});

/** Every mutation that writes a stored message files it in the same breath: a list that lags would hide someone's mail. */
describe("the rows follow the messages", () => {
  it("each file that writes supportEmails files or unfiles as often as it writes", () => {
    for (const file of ["supportEmail.ts", "inboundFilter.ts"]) {
      const src = readFileSync(path.join(import.meta.dirname, "..", file), "utf8");
      const writes = [...src.matchAll(/ctx\.db\.insert\("supportEmails"|ctx\.db\.patch\((?:args\.id|id|supportEmailId),|ctx\.db\.delete\(row\._id\)/g)].length;
      const files = [...src.matchAll(/await (?:un)?fileMail\(ctx,/g)].length;
      expect(writes).toBeGreaterThan(0);
      expect([file, files]).toEqual([file, writes]);
    }
  });
});
