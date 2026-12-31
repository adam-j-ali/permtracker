/**
 * The spam filter's database half (convex/inboundFilter.ts): the verdict route
 * the mail Worker asks before it forwards, held mail stored and listed for the
 * admin, "Not spam" sending it on and trusting the sender, "Delete", "Spam" on
 * mail that got through, the 30-day clean-up, and the contact form's own hold.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { emailPreview } from "../lib/mailRows";
import { HELD_KEEP_DAYS } from "../lib/spamCheck";
import { MS_PER_DAY } from "../lib/time";

type T = ReturnType<typeof createTestContext>;

const KEY = "test-inbound-key-0123456789";
const ADMIN = "admin@filter-test.com";

const PITCH = {
  from: "outreach@growthlinks.example",
  subject: "Guest posts on high-DR sites",
  text: "We offer do-follow backlinks and guest posts. Message us on WhatsApp.",
};
const PERSON = {
  from: "maria@gmail.com",
  subject: "My case",
  text: "My PERM case has said analyst review since March. Is that normal?",
};

const askVerdict = (t: T, body: unknown, key: string | undefined = KEY) =>
  t.fetch("/inbound-email/verdict", {
    method: "POST",
    headers: { "content-type": "application/json", ...(key ? { "x-inbound-key": key } : {}) },
    body: JSON.stringify(body),
  });

const store = (t: T, body: Record<string, unknown>) =>
  t.fetch("/inbound-email", {
    method: "POST",
    headers: { "content-type": "application/json", "x-inbound-key": KEY },
    body: JSON.stringify({ to: "support@permtracker.app", messageId: `<${Math.random()}@x>`, ...body }),
  });

async function adminAuth(t: T) {
  const id = await t.run(async (ctx) => ctx.db.insert("users", { email: ADMIN }));
  return t.withIdentity({ subject: id, email: ADMIN });
}

const rows = (t: T) => t.run(async (ctx) => ctx.db.query("supportEmails").collect());
const verdicts = (t: T) => t.run(async (ctx) => ctx.db.query("mailSenderVerdicts").collect());

beforeEach(() => {
  vi.stubEnv("INBOUND_EMAIL_SECRET", KEY);
  vi.stubEnv("ADMIN_EMAIL", ADMIN);
  vi.stubEnv("SECURITY_ALERT_EMAIL", "owner@example.com");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("/inbound-email/verdict", () => {
  // The first request in a file loads the whole HTTP router (about 6 s on this Mac, alone), so this test gets
  // room for a loaded machine: under a load average near 26 it passed 15 s (Nov 4 2026).
  it("is off without its secret and shut to a wrong key", async () => {
    const t = createTestContext();
    expect((await askVerdict(t, PITCH, "wrong")).status).toBe(401);
    vi.stubEnv("INBOUND_EMAIL_SECRET", "");
    expect((await askVerdict(t, PITCH)).status).toBe(503);
  }, 60_000);

  it("holds a pitch and forwards a person", async () => {
    const t = createTestContext();
    expect(await (await askVerdict(t, PITCH)).json()).toMatchObject({ ok: true, action: "hold" });
    expect(await (await askVerdict(t, PERSON)).json()).toMatchObject({ ok: true, action: "forward", score: 0 });
  });

  it("forwards a reply to a message we answered, whatever it says", async () => {
    const t = createTestContext();
    await t.run(async (ctx) => {
      await ctx.db.insert("supportEmails", {
        fromEmail: "outreach@growthlinks.example",
        toEmail: "support@permtracker.app",
        subject: "Earlier",
        messageId: "<earlier@growthlinks.example>",
        resendEmailId: "x",
        status: "replied",
        repliedAt: 1,
        createdAt: 1,
      });
    });
    const res = await askVerdict(t, { ...PITCH, thread: "<earlier@growthlinks.example>" });
    expect(await res.json()).toMatchObject({ action: "forward", reasons: ["answers a message we sent"] });
  });

  it("weighs the AI's opinion it's given", async () => {
    const t = createTestContext();
    const onePitch = { from: "x@y.example", subject: "Web design", text: "We do web design." };
    expect(await (await askVerdict(t, onePitch)).json()).toMatchObject({ action: "forward" });
    expect(await (await askVerdict(t, { ...onePitch, ai: "spam" })).json()).toMatchObject({ action: "hold" });
    // An answer that isn't one of the three is ignored.
    expect(await (await askVerdict(t, { ...onePitch, ai: "definitely" })).json()).toMatchObject({ action: "forward" });
  });
});

describe("held mail", () => {
  it("is stored as held with its reasons, and listed for the admin only", async () => {
    const t = createTestContext();
    await store(t, { ...PITCH, held: true, forwarded: false, spamScore: 6, spamReasons: ["sells links or SEO"] });
    await store(t, { ...PERSON, forwarded: true });
    await store(t, { from: "noreply@medium.com", subject: "Stats", forwarded: true, notice: true });
    const [held] = (await rows(t)).filter((r) => r.status === "held");
    expect(held).toMatchObject({ fromEmail: PITCH.from, spamScore: 6, spamReasons: ["sells links or SEO"] });
    expect(held!.heldAt).toBeTypeOf("number");

    await expect(t.query(api.inboundFilter.forAdmin, {})).rejects.toThrow();
    const admin = await adminAuth(t);
    const list = await admin.query(api.inboundFilter.forAdmin, {});
    expect(list.held.map((r) => r.fromEmail)).toEqual([PITCH.from]);
    // The person's mail is in the recent list; the service's notice isn't.
    expect(list.recent.map((r) => r.fromEmail)).toEqual([PERSON.from]);
  });

  it("Not spam sends it to the owner and lets the sender through from then on", async () => {
    vi.useFakeTimers();
    vi.stubEnv("OWNER_MAIL_URL", "https://mail.example.com/owner");
    vi.stubEnv("OWNER_MAIL_KEY", "key");
    const calls = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", calls);
    const t = createTestContext();
    await store(t, { ...PITCH, held: true, forwarded: false });
    const admin = await adminAuth(t);
    const [held] = (await admin.query(api.inboundFilter.forAdmin, {})).held;
    await admin.mutation(api.inboundFilter.release, { id: held!.id });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const sent = calls.mock.calls.filter(([u]) => String(u) === "https://mail.example.com/owner");
    expect(sent).toHaveLength(1);
    expect(JSON.parse(String(sent[0]![1]?.body))).toMatchObject({
      to: "owner@example.com",
      replyTo: PITCH.from,
      subject: PITCH.subject,
    });
    const [row] = await rows(t);
    expect(row).toMatchObject({ status: "forwarded" });
    expect(row!.releasedAt).toBeTypeOf("number");
    expect(row!.heldAt).toBeUndefined();
    expect((await verdicts(t)).map((v) => [v.key, v.verdict])).toEqual([["@growthlinks.example", "allow"]]);
    expect(await (await askVerdict(t, PITCH)).json()).toMatchObject({ action: "forward" });
  });

  // A service writes from more than one subdomain: the owner's word on one covers the rest, and the closest word wins.
  it("Not spam on a service's domain covers its subdomains, and a nearer word outranks it", async () => {
    const t = createTestContext();
    await t.mutation(internal.inboundFilter.setSenderVerdict, { key: "@growthlinks.example", verdict: "allow" });
    expect(await (await askVerdict(t, { ...PITCH, from: "news@mail.growthlinks.example" })).json()).toMatchObject({ action: "forward" });
    expect(await (await askVerdict(t, { ...PITCH, from: "x@em.eu.growthlinks.example" })).json()).toMatchObject({ action: "forward" });
    // Another company whose name merely ends the same way isn't covered.
    expect(await (await askVerdict(t, { ...PITCH, from: "x@notgrowthlinks.example" })).json()).toMatchObject({ action: "hold" });
    // The owner's word on one subdomain outranks the word on its parent.
    await t.mutation(internal.inboundFilter.setSenderVerdict, { key: "@bulk.growthlinks.example", verdict: "block" });
    expect(await (await askVerdict(t, { ...PERSON, from: "a@bulk.growthlinks.example" })).json()).toMatchObject({ action: "hold" });
    expect(await (await askVerdict(t, { ...PITCH, from: "news@mail.growthlinks.example" })).json()).toMatchObject({ action: "forward" });
  });

  it("one person's word at a free-mail address never covers the rest of that service", async () => {
    const t = createTestContext();
    await t.mutation(internal.inboundFilter.setSenderVerdict, { key: "maria@gmail.com", verdict: "allow" });
    expect(await (await askVerdict(t, { ...PITCH, from: "maria@gmail.com" })).json()).toMatchObject({ action: "forward" });
    expect(await (await askVerdict(t, { ...PITCH, from: "other@gmail.com" })).json()).toMatchObject({ action: "hold" });
  });

  it("a sender's word can be set and taken back from the command line, and a malformed key is refused", async () => {
    const t = createTestContext();
    await t.mutation(internal.inboundFilter.setSenderVerdict, { key: " @Growthlinks.Example ", verdict: "allow" });
    expect((await verdicts(t)).map((v) => [v.key, v.verdict])).toEqual([["@growthlinks.example", "allow"]]);
    await t.mutation(internal.inboundFilter.setSenderVerdict, { key: "@growthlinks.example", verdict: "block" });
    expect((await verdicts(t)).map((v) => [v.key, v.verdict])).toEqual([["@growthlinks.example", "block"]]);
    expect(await t.mutation(internal.inboundFilter.setSenderVerdict, { key: "@growthlinks.example", verdict: "clear" })).toBe("cleared");
    expect(await verdicts(t)).toEqual([]);
    expect(await (await askVerdict(t, PITCH)).json()).toMatchObject({ action: "hold" });
    expect(await t.mutation(internal.inboundFilter.setSenderVerdict, { key: "@growthlinks.example", verdict: "clear" })).toBe("nothing to clear");
    await expect(t.mutation(internal.inboundFilter.setSenderVerdict, { key: "growthlinks", verdict: "allow" })).rejects.toThrow(/an address or @domain/);
    await expect(t.mutation(internal.inboundFilter.setSenderVerdict, { key: "@com", verdict: "allow" })).rejects.toThrow(/an address or @domain/);
    await expect(t.mutation(internal.inboundFilter.setSenderVerdict, { key: "@gmail.com", verdict: "allow" })).rejects.toThrow(/free-mail/);
  });

  it("Delete removes only held mail", async () => {
    const t = createTestContext();
    await store(t, { ...PITCH, held: true, forwarded: false });
    await store(t, { ...PERSON, forwarded: true });
    const admin = await adminAuth(t);
    for (const r of await rows(t)) await admin.mutation(api.inboundFilter.deleteHeld, { id: r._id });
    expect((await rows(t)).map((r) => r.fromEmail)).toEqual([PERSON.from]);
  });

  it("Spam on mail that got through holds that sender from then on", async () => {
    const t = createTestContext();
    await store(t, { ...PERSON, forwarded: true });
    const admin = await adminAuth(t);
    const [r] = await rows(t);
    await admin.mutation(api.inboundFilter.markSpam, { id: r!._id });
    expect((await verdicts(t)).map((v) => [v.key, v.verdict])).toEqual([["maria@gmail.com", "block"]]);
    expect(await (await askVerdict(t, PERSON)).json()).toMatchObject({ action: "hold" });
    // Another Gmail sender is not caught by it.
    expect(await (await askVerdict(t, { ...PERSON, from: "someone.else@gmail.com" })).json()).toMatchObject({
      action: "forward",
    });
  });

  it("Delete and Spam on many at once erase nothing, touch only the picked ones, and can be undone exactly", async () => {
    const t = createTestContext();
    const admin = await adminAuth(t);
    await store(t, { ...PITCH, held: true, forwarded: false, messageId: "<h1@x>" });
    await store(t, { ...PERSON, forwarded: true, messageId: "<p1@x>" });
    await store(t, { ...PERSON, from: "sam@known.example", forwarded: true, messageId: "<k1@x>" });
    await store(t, { ...PERSON, from: "other@gmail.com", forwarded: true, messageId: "<o1@x>" });
    await t.mutation(internal.inboundFilter.setSenderVerdict, { key: "@known.example", verdict: "allow" });
    const list = async (folder: "open" | "held" | "trash") =>
      (await admin.query(api.supportInbox.threads, { folder, q: "", cursor: null })).rows;
    const words = async () => Object.fromEntries((await verdicts(t)).map((v) => [v.key, v.verdict]));
    const keys = (await list("open")).filter((r) => r.address !== "other@gmail.com").map((r) => r.key);
    const held = (await list("held")).map((r) => r.key);

    expect(await admin.mutation(api.inboundFilter.act, { keys, what: "spam" })).toBe(2);
    expect(await admin.mutation(api.inboundFilter.act, { keys: held, what: "delete" })).toBe(1);
    expect(await words()).toEqual({ "maria@gmail.com": "block", "@known.example": "block" });
    expect((await list("open")).map((r) => r.address)).toEqual(["other@gmail.com"]);
    expect(await list("held")).toEqual([]);
    expect((await admin.query(api.inboundFilter.forAdmin, {})).held).toEqual([]);
    expect(await list("trash")).toHaveLength(3);
    expect(await rows(t)).toHaveLength(4);

    expect(await admin.mutation(api.inboundFilter.act, { keys: [...keys, ...held], what: "restore" })).toBe(3);
    expect(await words()).toEqual({ "@known.example": "allow" });
    expect([(await list("open")).length, (await list("held")).length, (await list("trash")).length]).toEqual([3, 1, 0]);
  });

  it("Delete for good erases from Deleted alone, for the admin alone, a few at a time", async () => {
    const t = createTestContext();
    const admin = await adminAuth(t);
    await store(t, { ...PERSON, forwarded: true, messageId: "<p1@x>" });
    await store(t, { ...PERSON, from: "other@gmail.com", forwarded: true, messageId: "<o1@x>" });
    const [other, maria] = (await admin.query(api.supportInbox.threads, { folder: "open", q: "", cursor: null })).rows.map((r) => r.key);
    const reader = t.withIdentity({ subject: await t.run((ctx) => ctx.db.insert("users", { email: "reader@example.com" })), email: "reader@example.com" });
    for (const what of ["release", "delete", "spam", "restore", "purge"] as const) {
      await expect(t.mutation(api.inboundFilter.act, { keys: [maria!], what })).rejects.toThrow();
      await expect(reader.mutation(api.inboundFilter.act, { keys: [maria!], what })).rejects.toThrow();
    }
    expect(await admin.mutation(api.inboundFilter.act, { keys: [maria!, other!], what: "purge" })).toBe(0);
    await admin.mutation(api.inboundFilter.act, { keys: [maria!], what: "delete" });
    expect(await admin.mutation(api.inboundFilter.act, { keys: [maria!, other!], what: "purge" })).toBe(1);
    expect((await rows(t)).map((r) => r.fromEmail)).toEqual(["other@gmail.com"]);
    expect(await t.run((ctx) => ctx.db.query("mailRows").collect())).toHaveLength(1);
    await expect(admin.mutation(api.inboundFilter.act, { keys: Array.from({ length: 11 }, (_, i) => `k${i}`), what: "delete" })).rejects.toThrow("Up to 10");
  });

  it("Not spam on many at once lets each held sender through, and leaves other mail alone", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: "sent" }), { status: 200, headers: { "content-type": "application/json" } })));
    const t = createTestContext();
    const admin = await adminAuth(t);
    await store(t, { ...PITCH, held: true, forwarded: false, messageId: "<h1@x>" });
    await store(t, { ...PERSON, held: true, forwarded: false, messageId: "<h2@x>" });
    await store(t, { ...PERSON, from: "other@gmail.com", forwarded: true, messageId: "<o1@x>" });
    const keys = (await admin.query(api.supportInbox.threads, { folder: "held", q: "", cursor: null })).rows.map((r) => r.key);
    const open = (await admin.query(api.supportInbox.threads, { folder: "open", q: "", cursor: null })).rows.map((r) => r.key);
    expect(await admin.mutation(api.inboundFilter.act, { keys: [...keys, ...open], what: "release" })).toBe(2);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await verdicts(t)).map((v) => [v.key, v.verdict]).sort()).toEqual([["@growthlinks.example", "allow"], ["maria@gmail.com", "allow"]]);
    expect((await rows(t)).map((r) => r.status)).toEqual(["forwarded", "forwarded", "forwarded"]);
  });

  it("is deleted 30 days after it was held, and nothing else is", async () => {
    const t = createTestContext();
    const now = Date.now();
    await t.run(async (ctx) => {
      const base = { toEmail: "support@permtracker.app", subject: "s", resendEmailId: "x", createdAt: 1 };
      await ctx.db.insert("supportEmails", { ...base, fromEmail: "old@x.example", messageId: "<1>", status: "held", heldAt: now - (HELD_KEEP_DAYS + 1) * MS_PER_DAY });
      await ctx.db.insert("supportEmails", { ...base, fromEmail: "new@x.example", messageId: "<2>", status: "held", heldAt: now - MS_PER_DAY });
      await ctx.db.insert("supportEmails", { ...base, fromEmail: "kept@x.example", messageId: "<3>", status: "forwarded" });
    });
    expect(await t.mutation(internal.inboundFilter.pruneHeld, {})).toBe(1);
    expect((await rows(t)).map((r) => r.fromEmail).sort()).toEqual(["kept@x.example", "new@x.example"]);
  });
});

describe("the contact form", () => {
  it("holds a pitch sent without the human check, and sends nothing", async () => {
    const t = createTestContext();
    const calls = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", calls);
    const id = await t.run(async (ctx) =>
      ctx.db.insert("contactMessages", {
        name: "SEO team",
        email: "outreach@growthlinks.example",
        message: "We offer guest posts and backlinks on high-DR sites.",
        ip: "203.0.113.5",
        createdAt: Date.now(),
        checkSignals: [{ weight: 2, why: "sent without the form's check that it's a person" }],
      }),
    );
    await t.action(internal.contactForm.forward, { id });
    const [row] = await rows(t);
    expect(row).toMatchObject({ status: "held", fromEmail: "outreach@growthlinks.example" });
    expect(row!.spamReasons).toContain("sent without the form's check that it's a person");
    expect(calls).not.toHaveBeenCalled();
  });

  // The Privacy Policy says a held message is deleted 30 days later, and says it of the
  // contact form too. The form keeps its own row (with the sender's IP) beside the copy
  // filed with support mail, so both have to go.
  const heldContactMessage = async (t: T) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    const id = await t.run(async (ctx) =>
      ctx.db.insert("contactMessages", {
        name: "SEO team",
        email: "outreach@growthlinks.example",
        message: "We offer guest posts and backlinks on high-DR sites.",
        ip: "203.0.113.5",
        createdAt: Date.now(),
        checkSignals: [{ weight: 2, why: "sent without the form's check that it's a person" }],
      }),
    );
    await t.action(internal.contactForm.forward, { id });
    return id;
  };
  const contactRows = (t: T) => t.run(async (ctx) => ctx.db.query("contactMessages").collect());

  it("deletes a held message's own row with its copy, 30 days after it was held", async () => {
    const t = createTestContext();
    await heldContactMessage(t);
    expect(await contactRows(t)).toHaveLength(1);
    // Inside the 30 days nothing goes.
    expect(await t.mutation(internal.inboundFilter.pruneHeld, {})).toBe(0);
    expect(await contactRows(t)).toHaveLength(1);
    await t.run(async (ctx) => {
      const [copy] = await ctx.db.query("supportEmails").collect();
      await ctx.db.patch(copy!._id, { heldAt: Date.now() - (HELD_KEEP_DAYS + 1) * MS_PER_DAY });
    });
    expect(await t.mutation(internal.inboundFilter.pruneHeld, {})).toBe(1);
    expect(await rows(t)).toEqual([]);
    expect(await contactRows(t)).toEqual([]);
  });

  it("Delete on a held message removes its own row too", async () => {
    const t = createTestContext();
    await heldContactMessage(t);
    const admin = await adminAuth(t);
    const [copy] = await rows(t);
    await admin.mutation(api.inboundFilter.deleteHeld, { id: copy!._id });
    expect(await rows(t)).toEqual([]);
    expect(await contactRows(t)).toEqual([]);
  });

  it("keeps a message that was sent on, and one whose copy names no row of the form", async () => {
    const t = createTestContext();
    const now = Date.now();
    const kept = await t.run(async (ctx) => {
      const id = await ctx.db.insert("contactMessages", { name: "Maria", email: "maria@gmail.com", message: "Hi", ip: "203.0.113.9", createdAt: now });
      const base = { toEmail: "support@permtracker.app", subject: "s", resendEmailId: "x", createdAt: 1 };
      // The copy of a message that reached the owner: never pruned, so its row stays.
      await ctx.db.insert("supportEmails", { ...base, fromEmail: "maria@gmail.com", messageId: `<contact-form-${id}@permtracker.app>`, status: "forwarded" });
      // Old held mail whose id only looks like the form's: nothing of the form's is touched.
      await ctx.db.insert("supportEmails", { ...base, fromEmail: "x@x.example", messageId: "<contact-form-not-an-id@permtracker.app>", status: "held", heldAt: now - (HELD_KEEP_DAYS + 1) * MS_PER_DAY });
      await ctx.db.insert("supportEmails", { ...base, fromEmail: "y@x.example", messageId: "<abc@mail.example>", status: "held", heldAt: now - (HELD_KEEP_DAYS + 1) * MS_PER_DAY });
      return id;
    });
    expect(await t.mutation(internal.inboundFilter.pruneHeld, {})).toBe(2);
    expect((await contactRows(t)).map((r) => r._id)).toEqual([kept]);
  });

  it("flags a message whose AI check failed, so the morning report counts it", async () => {
    vi.stubEnv("OWNER_MAIL_URL", "https://mail.example.com/owner");
    vi.stubEnv("OWNER_MAIL_KEY", "key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).endsWith("/classify")
          ? new Response(JSON.stringify({ verdict: null, error: "5028: model retired" }), { status: 200 })
          : new Response(JSON.stringify({ ok: true }), { status: 200 }),
      ),
    );
    const t = createTestContext();
    const id = await t.run(async (ctx) =>
      ctx.db.insert("contactMessages", {
        name: "Maria Lopez",
        email: "maria@gmail.com",
        message: "Hi, my PERM case shows analyst review. What does that mean for my I-140?",
        ip: "203.0.113.9",
        createdAt: Date.now(),
      }),
    );
    await t.action(internal.contactForm.forward, { id });
    const [row] = await rows(t);
    expect(row).toMatchObject({ fromEmail: "maria@gmail.com", aiFailed: true });
  });

  it("refuses a Turnstile token that doesn't pass", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] }), { status: 200 })),
    );
    const t = createTestContext();
    const res = await t.fetch("/contact", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "A Person", email: "person@example.com", message: "A question about my case.", turnstile: "bad" }),
    });
    expect(res.status).toBe(400);
    expect(await t.run(async (ctx) => ctx.db.query("contactMessages").collect())).toHaveLength(0);
  });
});

describe("the admin page's preview of a message", () => {
  it("reads the words, tags out", () => {
    expect(emailPreview({ bodyHtml: "<p>Hello <b>there</b></p>" })).toBe("Hello there");
    expect(emailPreview({ bodyText: "  plain\n\n words ", bodyHtml: "<p>other</p>" })).toBe("plain words");
  });

  // A stranger's stored HTML of 300,000 opening brackets ran the tag regex for about 77 s, past Convex's query limit,
  // so the admin page failed while that message was among the newest (Nov 19 2026 security review).
  it("reads a hostile message quickly", () => {
    const started = performance.now();
    emailPreview({ bodyHtml: "<".repeat(300_000) });
    expect(performance.now() - started).toBeLessThan(200);
  });
});
