/**
 * Follow an employer's open jobs (convex/lib/jobsFollow.ts, convex/jobFollows.ts): closed until its switch is on, told a
 * new job once and never an old one, never at once, honest when a list can't be read, silent about an employer withheld
 * at its own request, and never a typed word in an email to an address that hasn't confirmed.
 *
 * A followed search of open jobs is told by the same run, and is held to the same.
 *
 * The run's own SQL is asked of a real database here, over the tables the ingest makes (scripts/ingest_job_boards.py).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { finishScheduledNow, settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { BUDGETS, windowFor } from "../lib/alertBudgets";
import { SEARCH_NAME, jobSearchKey, jobStateOf, jobTitleOf, jobsClosing, jobsDue, jobsFollowKey, jobsLine } from "../lib/jobsFollow";
import { recordRateLimitAttempt } from "../lib/rateLimit";
import { MS_PER_DAY, MS_PER_HOUR, easternDay } from "../lib/time";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";

// The policy sentence a followed search waits on reads as live here.
vi.mock("../lib/jobSearchText", () => ({ JOB_SEARCH_TEXT_LIVE: true }));

const SECRET = "test-unsubscribe-secret";
const EMPLOYER = "acme-robotics-inc";
const NAME = "Acme Robotics Inc";
const originalFetch = global.fetch;
const ago = (days: number) => Date.now() - days * MS_PER_DAY;
const day = (days: number) => easternDay(ago(days));

const DDL = /\nDDL = \[\n([\s\S]*?)\n\]/.exec(readFileSync(join(process.cwd(), "scripts/ingest_job_boards.py"), "utf8"))![1]!
  .replace(/^\s*#.*$/gm, "")
  .replace(/"\s*\n\s*f?"/g, "")
  .replaceAll("{TABLE}", "job_openings")
  .match(/"[^"]+"/g)!
  .map((s) => s.slice(1, -1));

let db: DatabaseSync;
let down = false;
let sends: { to: string | string[]; subject: string; text: string; html: string; headers?: Record<string, string> }[] = [];

const cell = (x: unknown) => (x === null || x === undefined ? { type: "null" } : typeof x === "number" ? { type: "integer", value: String(x) } : { type: "text", value: String(x) });
interface Asked {
  type: string;
  stmt?: { sql: string; args?: { type: string; value?: string }[] };
}

function answer({ type, stmt }: Asked) {
  if (type !== "execute" || !stmt) return { type: "ok", response: { type: "close" } };
  if (down) return { type: "error", error: { message: "database is locked" } };
  const args = (stmt.args ?? []).map((a) => (a.type === "null" ? null : a.type === "integer" ? Number(a.value) : a.value!));
  const rows = db.prepare(stmt.sql).all(...args) as Record<string, unknown>[];
  const cols = Object.keys(rows[0] ?? {});
  return { type: "ok", response: { type: "execute", result: { cols: cols.map((name) => ({ name })), rows: rows.map((r) => cols.map((c) => cell(r[c]))) } } };
}

beforeEach(() => {
  for (const [k, v] of Object.entries({
    UNSUBSCRIBE_SECRET: SECRET, CONVEX_SITE_URL: "https://example.convex.site", AUTH_RESEND_KEY: "re_test_key", BLOCKED_EMAILS: "", EMAIL_DAILY_LIMIT: "1600",
    DATABASE_URL: "https://example.turso.io", DATABASE_AUTH_TOKEN: "stub", JOBS_FOLLOW_OPEN: "on", JOB_SEARCH_FOLLOW_OPEN: "on", WITHHELD_FIRMS: "", WITHHELD_EMPLOYERS: "",
  })) vi.stubEnv(k, v);
  down = false;
  sends = [];
  db = new DatabaseSync(":memory:");
  for (const sql of DDL) db.exec(sql);
  db.exec(`CREATE TABLE employer_page_map (source_slug TEXT PRIMARY KEY, page_slug TEXT, page_kind TEXT);
    CREATE TABLE sponsor_index (slug TEXT PRIMARY KEY, perm_recent INTEGER, name TEXT, latest_filed TEXT, debarred INTEGER);
    CREATE INDEX sponsor_index_find ON sponsor_index (slug);
    CREATE TABLE careers_links (employer_slug TEXT PRIMARY KEY, url TEXT NOT NULL, seen_day TEXT NOT NULL, gone_day TEXT);
    CREATE TABLE perm_entities (kind TEXT, slug TEXT, name TEXT);
    CREATE TABLE perm_live_only_index (slug TEXT, name TEXT);
    CREATE TABLE employer_other_index (slug TEXT, name TEXT);
    INSERT INTO employer_page_map VALUES ('${EMPLOYER}', '${EMPLOYER}', 'perm');
    INSERT INTO sponsor_index VALUES ('${EMPLOYER}', 8, '${NAME}', NULL, 0);
    INSERT INTO perm_entities VALUES ('employer', '${EMPLOYER}', '${NAME}');`);
  list();
  global.fetch = (async (url: unknown, init?: { body?: string }) => {
    const body = JSON.parse(init?.body ?? "{}");
    if (String(url).includes("/v2/pipeline")) return new Response(JSON.stringify({ results: (body.requests as Asked[]).map(answer) }), { status: 200 });
    sends.push(...[body].flat());
    return new Response(JSON.stringify({ id: "stub" }), { status: 200 });
  }) as unknown as typeof fetch;
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
});

/** An employer's list: first read 30 days ago and last read an hour ago, unless said. */
function list(o: { slug?: string; board?: string; firstRead?: number | null; read?: number; listed?: number } = {}) {
  db.prepare("INSERT OR REPLACE INTO job_lists (employer_slug, system, board, name, main, listed, first_read_at, read_at) VALUES (?, 'lever', ?, 'x', 1, ?, ?, ?)")
    .run(o.slug ?? EMPLOYER, o.board ?? "acme", o.listed ?? 1, o.firstRead === undefined ? ago(30) : o.firstRead, o.read ?? Date.now() - MS_PER_HOUR);
}
let made = 0;
/** A job on it: new today, posted today, open and in Texas, unless said. */
function job(title: string, o: { board?: string; first?: number; posted?: string | null; open?: number; us?: number | null; states?: string; place?: string; sponsor?: string | null; read?: string } = {}) {
  const first = o.first ?? Date.now() - 1000;
  db.prepare(`INSERT INTO job_openings (system, board, job_id, title, place, states, us, posted, url, sponsor, open, first_day, read_day, read_at, first_at)
    VALUES ('lever', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(o.board ?? "acme", String(++made), title, o.place ?? "Austin, TX", o.states ?? ",TX,", o.us === undefined ? 1 : o.us, o.posted === undefined ? day(0) : o.posted,
      `https://jobs.example/${made}`, o.sponsor ?? null, o.open ?? 1, easternDay(first), o.read ?? day(0), Date.now(), first);
}

type T = ReturnType<typeof createTestContext>;
/** A follow confirmed ten days ago and told nothing yet. */
const follow = (t: T, extra: Partial<Doc<"employerAlerts">> = {}) =>
  t.run((ctx) => ctx.db.insert("employerAlerts", { email: "a@example.com", slug: jobsFollowKey(EMPLOYER), employerName: NAME, createdAt: 1, confirmedAt: ago(10), caseToldThrough: ago(10), ...extra }));
const run = (t: T) => t.action(internal.jobFollows.sweep, {});
const ask = (t: T, extra: object = {}) => t.fetch("/employer-alert/subscribe", { method: "POST", body: JSON.stringify({ email: "a@example.com", slug: EMPLOYER, kind: "jobs", ...extra }) });
const follows = (t: T) => t.run((ctx) => ctx.db.query("employerAlerts").collect());

describe("what counts as a new job", () => {
  it("is never a list's first read, however many jobs it holds", async () => {
    const t = createTestContext();
    // The run stamps a list's first read and the jobs it found with one time.
    const read = Date.now() - 2 * MS_PER_HOUR;
    list({ firstRead: read });
    job("Controls Engineer", { first: read });
    job("Account Manager", { first: read });
    await follow(t);
    expect(await run(t)).toMatchObject({ checked: 1, sent: 0, queued: 0 });
    list({ firstRead: null });
    expect(await run(t)).toMatchObject({ sent: 0, queued: 0 });
    // One added after that read is.
    list({ firstRead: read });
    job("Test Engineer");
    await run(t);
    expect(sends.map((s) => s.subject)).toEqual([`1 new job at ${NAME}`]);
    expect(sends[0]!.text).toContain("Test Engineer");
  });

  it("is never one posted more than 14 days before it reached us, or with no day", async () => {
    const t = createTestContext();
    await follow(t);
    job("Old Posting", { posted: day(15) });
    job("Undated Posting", { posted: null });
    expect(await run(t)).toMatchObject({ sent: 0, queued: 0 });
    job("Recent Posting", { posted: day(13) });
    await run(t);
    expect(sends.map((s) => s.subject)).toEqual([`1 new job at ${NAME}`]);
    expect(sends[0]!.text).toContain("Recent Posting");
    expect(sends[0]!.text).not.toMatch(/Old Posting|Undated/);
  });

  it("is never one that was there when the follow was confirmed", async () => {
    const t = createTestContext();
    await follow(t, { caseToldThrough: ago(1), confirmedAt: ago(1) });
    job("Already There", { first: ago(2), posted: day(2) });
    expect(await run(t)).toMatchObject({ sent: 0, queued: 0 });
  });

  it("is told once, and the next email holds only what came after", async () => {
    const t = createTestContext();
    const id = await follow(t, { scope: "each" });
    job("Controls Engineer");
    await run(t);
    await run(t);
    expect(sends).toHaveLength(1);
    // A day later, the same job is still open.
    await t.run((ctx) => ctx.db.patch(id, { lastAlertSentAt: ago(1) }));
    expect(await run(t)).toMatchObject({ sent: 0, queued: 0 });
    job("Test Engineer", { first: Date.now() });
    // The address had its one email of the day, so this one waits for the next.
    expect(await run(t)).toMatchObject({ sent: 0, queued: 1 });
    const waiting = (await t.run((ctx) => ctx.db.query("alertOutbox").collect())).filter((r) => r.status === "queued");
    expect(waiting.map((r) => r.subject)).toEqual([`1 new job at ${NAME}`]);
    expect(waiting[0]!.text).toContain("Test Engineer");
    expect(waiting[0]!.text).not.toContain("Controls Engineer");
  });

  it("leaves out a job that closed before the email, one abroad and one not read lately, and none left is no email", async () => {
    const t = createTestContext();
    await follow(t);
    job("Closed Since", { open: 0 });
    job("Abroad", { us: 0, states: "" });
    job("Not Read Lately", { read: day(4) });
    expect(await run(t)).toMatchObject({ sent: 0, queued: 0, failed: 0 });
    job("Still Open");
    await run(t);
    expect(sends.map((s) => s.subject)).toEqual([`1 new job at ${NAME}`]);
    expect(sends[0]!.text).not.toMatch(/Closed Since|Abroad|Not Read Lately/);
  });

  it("keeps to the title and the state picked", async () => {
    const t = createTestContext();
    await follow(t, { jobTitle: "engineers", jobState: "TX" });
    job("Controls Engineer");
    job("Account Manager");
    job("Test Engineer", { states: ",CA,", place: "San Jose, CA" });
    await run(t);
    expect(sends.map((s) => s.subject)).toEqual([`1 new job at ${NAME}`]);
    expect(sends[0]!.text).toContain("Controls Engineer (Austin, TX, posted");
    expect(sends[0]!.text).toContain("Matching “engineers” in Texas, new since");
  });
});

describe("a list we can't read any more", () => {
  const lost = () => list({ read: ago(8) });

  it("gets its followers one email that says so and links its careers page, and the follow ends", async () => {
    const t = createTestContext();
    const id = await follow(t, { jobTitle: "nurse", jobState: "TX" });
    lost();
    list({ slug: "other-inc", board: "other" });
    db.exec(`INSERT INTO careers_links VALUES ('${EMPLOYER}', 'https://acme.example/careers', '${day(1)}', NULL)`);
    job("Controls Engineer");
    expect(await run(t)).toMatchObject({ sent: 1, ended: 1 });
    await run(t);
    expect(sends.map((s) => s.subject)).toEqual([`We can't read the job list at ${NAME} any more`]);
    expect(sends[0]!.text).toContain("See its careers page: https://acme.example/careers");
    expect(sends[0]!.text).not.toContain("Controls Engineer");
    const row = (await t.run((ctx) => ctx.db.get(id)))!;
    expect(row.unsubscribedAt).toBeTypeOf("number");
    expect([row.jobTitle, row.jobState]).toEqual([undefined, undefined]);
  });

  it("is told apart from a day none of the lists was read, which ends nobody's follow", async () => {
    const t = createTestContext();
    await follow(t);
    lost();
    list({ slug: "other-inc", board: "other", read: ago(8) });
    expect(await run(t)).toMatchObject({ sent: 0, ended: 0 });
    expect(sends).toHaveLength(0);
  });

  it("can't be followed", async () => {
    const t = createTestContext();
    lost();
    list({ slug: "other-inc", board: "other" });
    expect((await ask(t)).status).toBe(400);
    expect(await follows(t)).toHaveLength(0);
  });

  it("isn't a read that failed: that says nothing and moves nothing", async () => {
    const t = createTestContext();
    await follow(t);
    job("Controls Engineer");
    down = true;
    expect(await run(t)).toMatchObject({ sent: 0, ended: 0 });
    await finishScheduledNow(t);
    expect(sends.filter((s) => s.subject.includes(NAME))).toHaveLength(0);
    down = false;
    expect(await run(t)).toMatchObject({ sent: 1 });
  });
});

describe("an employer withheld at its own request", () => {
  const withhold = () => vi.stubEnv("WITHHELD_EMPLOYERS", `${EMPLOYER}|${NAME}|Employer||4||${NAME.toUpperCase()}`);

  it("can't be followed, by its own address or its neutral one", async () => {
    const t = createTestContext();
    withhold();
    expect((await ask(t)).status).toBe(400);
    expect((await ask(t, { slug: "employer-4" })).status).toBe(400);
    expect(await follows(t)).toHaveLength(0);
  });

  it("ends the follows already made, with no email and nothing left waiting", async () => {
    const t = createTestContext();
    const id = await follow(t);
    // Something else followed, so the job news waits in the day's email.
    await t.run((ctx) => ctx.db.insert("employerAlerts", { email: "a@example.com", slug: "other-inc", employerName: "Other Inc", createdAt: 1, confirmedAt: ago(10) }));
    job("Controls Engineer");
    expect(await run(t)).toMatchObject({ queued: 1 });
    withhold();
    expect(await run(t)).toMatchObject({ ended: 1, sent: 0, queued: 0 });
    expect((await t.run((ctx) => ctx.db.get(id)))!.unsubscribedAt).toBeTypeOf("number");
    expect((await t.run((ctx) => ctx.db.query("alertOutbox").collect())).filter((r) => r.status === "queued")).toHaveLength(0);
    expect(sends).toHaveLength(0);
  });

  it("isn't told of through another employer that shares its list", async () => {
    const t = createTestContext();
    vi.stubEnv("WITHHELD_EMPLOYERS", "quiet-co|Quiet Co|Employer||4||QUIET CO");
    list({ slug: "quiet-co" });
    expect((await ask(t)).status).toBe(400);
  });
});

describe("asking for it", () => {
  const link = () => makeUnsubscribeToken("a@example.com", SECRET, "employer-confirm");

  it("is refused while the switch is off, and a follow made before it closed is sent nothing", async () => {
    const t = createTestContext();
    vi.stubEnv("JOBS_FOLLOW_OPEN", "");
    expect((await ask(t)).status).toBe(400);
    expect((await t.mutation(internal.employerAlerts.subscribe, { email: "a@example.com", slug: jobsFollowKey(EMPLOYER), employerName: NAME })).ok).toBe(false);
    expect(await follows(t)).toHaveLength(0);
    await follow(t);
    job("Controls Engineer");
    expect(await run(t)).toMatchObject({ checked: 0, sent: 0 });
    expect(sends).toHaveLength(0);
  });

  it("never sends the typed words to an address that hasn't confirmed, and prints them on the page its link opens", async () => {
    const t = createTestContext();
    expect((await ask(t, { title: "Zebra Wrangler", state: "TX", scope: "each" })).status).toBe(200);
    await finishScheduledNow(t);
    expect(sends).toHaveLength(1);
    expect(sends[0]!.text).toContain(`You asked for an email when ${NAME} posts new jobs in Texas with the job title you picked.`);
    expect(JSON.stringify(sends)).not.toMatch(/zebra|wrangler/i);

    // The next-day reminder, and a second employer's confirmation, are emails to the same unconfirmed address.
    expect(JSON.stringify(await t.run(async (ctx) => (await import("../lib/waitingSignups")).waitingSignups(ctx, "a@example.com", SECRET)))).not.toMatch(/zebra/i);
    db.exec("INSERT INTO perm_entities VALUES ('employer', 'other-inc', 'Other Inc')");
    await t.run(async (ctx) => {
      const row = (await ctx.db.query("employerAlerts").first())!;
      await ctx.db.patch(row._id, { lastConfirmationSentAt: ago(1) });
    });
    expect((await ask(t, { slug: "other-inc", kind: undefined })).status).toBe(200);
    await finishScheduledNow(t);
    expect(sends.length).toBeGreaterThan(1);
    expect(JSON.stringify(sends)).not.toMatch(/zebra|wrangler/i);

    const page = await (await t.fetch(`/employer-alert/confirm?token=${await link()}`)).text();
    expect(page).toContain("matching “Zebra Wrangler” in Texas");
    expect(page).toContain("one email a day at most");
  });

  it("confirms the title, the state and how often, and starts from that click", async () => {
    const t = createTestContext();
    await ask(t, { title: "  controls <b>engineer</b> ", state: "tx" });
    job("Before The Click", { first: Date.now() - 1000 });
    const before = Date.now();
    expect(await t.mutation(internal.employerAlerts.confirmByToken, { token: await link() })).toMatchObject({
      jobs: [`${NAME} matching “controls b engineer /b” in Texas, once a week at most`], groups: [], everyCase: [], h1b: [],
    });
    const [row] = await follows(t);
    expect(row).toMatchObject({ slug: jobsFollowKey(EMPLOYER), jobState: "TX", scope: "group" });
    expect(row!.caseToldThrough).toBeGreaterThanOrEqual(before);
    expect([row!.pendingSlug, row!.pendingJobTitle, row!.pendingJobState, row!.pendingScope]).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("changes nothing for a confirmed follower until their own click, and then all of it", async () => {
    const t = createTestContext();
    await follow(t, { jobTitle: "nurse", jobState: "TX" });
    await ask(t);
    expect((await follows(t))[0]).toMatchObject({ jobTitle: "nurse", jobState: "TX" });
    await t.mutation(internal.employerAlerts.confirmByToken, { token: await link() });
    const [row] = await follows(t);
    expect([row!.jobTitle, row!.jobState]).toEqual([undefined, undefined]);
  });

  it("refuses a title with no word in it and a state that isn't one", async () => {
    const t = createTestContext();
    expect((await ask(t, { title: "$$$" })).status).toBe(400);
    expect((await ask(t, { state: "Ontario" })).status).toBe(400);
    expect(jobTitleOf("Nurse; DROP TABLE x")).toBe("Nurse DROP TABLE x");
    expect(jobTitleOf("a".repeat(200))).toHaveLength(60);
    expect(jobStateOf("constructor")).toBeNull();
  });

  it("is stopped by the same link as the rest, and the title goes with it", async () => {
    const t = createTestContext();
    await follow(t, { jobTitle: "nurse", jobState: "TX" });
    expect(await t.mutation(internal.employerAlerts.unsubscribeByToken, { token: await makeUnsubscribeToken("a@example.com", SECRET, "employer-unsubscribe") })).toBe(true);
    const [row] = await follows(t);
    expect([row!.jobTitle, row!.jobState]).toEqual([undefined, undefined]);
    job("Nurse");
    await run(t);
    expect(sends).toHaveLength(0);
  });
});

describe("when it goes", () => {
  it("waits for the day's one email when the person follows something else too, on the paid plan as well", async () => {
    const t = createTestContext();
    await follow(t);
    await t.run((ctx) => ctx.db.insert("employerAlerts", { email: "a@example.com", slug: "other-inc", employerName: "Other Inc", createdAt: 1, confirmedAt: ago(10) }));
    job("Controls Engineer");
    job("Test Engineer", { sponsor: "yes" });
    expect(await run(t)).toMatchObject({ sent: 0, queued: 1 });
    expect(sends).toHaveLength(0);
    const queued = await t.run((ctx) => ctx.db.query("alertOutbox").collect());
    expect(queued.map((r) => [r.status, r.summary.title, r.summary.line])).toEqual([["queued", NAME, "2 new jobs, Test Engineer and 1 more"]]);
  });

  it("leaves half the day's pool to the other alerts, and what couldn't go is still owed", async () => {
    const t = createTestContext();
    const id = await follow(t);
    job("Controls Engineer");
    const { limit } = windowFor("caseAlert");
    await t.run(async (ctx) => {
      for (let i = 0; i < Math.ceil(limit / 2); i++) await recordRateLimitAttempt(ctx, "all", BUDGETS.caseAlert.key);
    });
    expect(await run(t)).toMatchObject({ sent: 0, queued: 0 });
    expect((await t.run((ctx) => ctx.db.get(id)))!.lastAlertSentAt).toBeUndefined();
    // Another alert may still take from it.
    expect(await t.mutation(internal.employerAlerts.claimAlertBudget, { want: 1 })).toBe(1);
  });

  it("is once a week at most over all of an address's weekly follows, which arrive together, and once a day for a daily one", () => {
    const now = Date.parse("2026-12-26T23:22:00Z");
    const on = (iso: string) => Date.parse(`${iso}T23:22:00Z`);
    const weekly = (lastSent?: number, address?: number) => jobsDue({ scope: "group", lastSent }, address, now);
    expect(weekly()).toBe(true);
    expect(weekly(on("2026-12-20"), on("2026-12-20"))).toBe(false);
    expect(weekly(on("2026-12-19"), on("2026-12-19"))).toBe(true);
    // Another weekly follow of theirs was told this week, or earlier today.
    expect(weekly(undefined, on("2026-12-22"))).toBe(false);
    expect(weekly(undefined, now - 1000)).toBe(true);
    expect(jobsDue({ scope: "each", lastSent: now - 1000 }, undefined, now)).toBe(false);
    expect(jobsDue({ scope: "each", lastSent: on("2026-12-25") }, undefined, now)).toBe(true);
  });

  it("never lets a daily follow hold a weekly one back", async () => {
    const t = createTestContext();
    db.exec("INSERT INTO employer_page_map VALUES ('other-inc', 'other-inc', 'perm')");
    list({ slug: "other-inc", board: "other" });
    await follow(t, { scope: "each", lastAlertSentAt: ago(1) });
    await follow(t, { slug: jobsFollowKey("other-inc"), employerName: "Other Inc" });
    job("Controls Engineer", { board: "other" });
    expect(await run(t)).toMatchObject({ queued: 1 });
  });
});

describe("the email", () => {
  it("names at most eight, the ones that say they sponsor first and the ones that say no last, and counts the rest", async () => {
    const t = createTestContext();
    await follow(t);
    job("Says No", { sponsor: "no" });
    for (let i = 1; i <= 8; i++) job(`Says Nothing ${i}`, { posted: day(i) });
    job("Says Yes", { sponsor: "yes", posted: day(9) });
    await run(t);
    const { subject, text, html } = sends[0]!;
    expect(subject).toBe(`10 new jobs at ${NAME}`);
    expect([...text.matchAll(/^(Says .*?) \(Austin/gm)].map((m) => m[1])).toEqual(["Says Yes", ...[1, 2, 3, 4, 5, 6, 7].map((i) => `Says Nothing ${i}`)]);
    expect(text).toContain("Says it sponsors visas.");
    // A posting that says nothing gets no line, and what that means is said once.
    expect(text).toMatch(/Says Nothing 1 \(Austin, TX, posted \w+ \d+\)\.$/m);
    expect(text.match(/doesn't say plainly either way/g)).toHaveLength(1);
    expect(text).toContain("And 2 more on its page.");
    expect(text).toContain("It filed 8 PERM cases in the last 12 months. A past filing doesn't promise sponsorship for any job here, so ask before you count on it.");
    expect(text).toMatch(/Stop this alert: https:\/\/\S+/);
    expect(html).toContain("https://jobs.example/");
  });

  it("names a job posted in several places once, with its places, and counts it once", async () => {
    const t = createTestContext();
    const id = await follow(t);
    const last = Date.now() - 500;
    for (const place of ["Reno, NV", "Austin, TX 78701, United States", "Boston, MA", "Denver, CO", "Miami, FL"]) job("Field Technician", { place, first: place.startsWith("Miami") ? last : undefined });
    job("Controls Engineer");
    await run(t);
    const { subject, text, html } = sends[0]!;
    expect(subject).toBe(`2 new jobs at ${NAME}`);
    expect(text.match(/Field Technician/g)).toHaveLength(1);
    expect(text).toContain("Field Technician (Austin, TX; Boston, MA; Denver, CO and 2 more places, posted ");
    // Its postings are listed on the employer's page; a job in one place links its own.
    const link = (title: string) => text.split("\n")[text.split("\n").findIndex((l) => l.startsWith(title)) + 1];
    expect(link("Field Technician")).toMatch(/#jobs-h$/);
    expect(link("Controls Engineer")).toBe(`https://jobs.example/${made}`);
    expect(html).toMatch(/Denver, CO and 2 more places · Posted [A-Z][a-z]{2}\u00a0\d/);
    // Told through the newest of all its postings, so none of them comes back as news.
    expect((await t.run((ctx) => ctx.db.get(id)))!.caseToldThrough).toBeGreaterThanOrEqual(last);
  });

  it("claims no filing an employer didn't make, and counts in words that agree", () => {
    expect(jobsClosing(0)).not.toContain("last 12 months");
    expect(jobsClosing(1)).toContain("It filed 1 PERM case in the last 12 months.");
    expect(jobsLine([{ title: "Nurse" }], 1)).toBe("1 new job, Nurse");
  });
});

describe("a followed search of open jobs", () => {
  const PICK = { title: "nurse", state: "TX" };
  const searchFollow = (t: T, extra: Partial<Doc<"employerAlerts">> = {}) =>
    follow(t, { slug: jobSearchKey(PICK), employerName: SEARCH_NAME, jobTitle: "nurse", jobState: "TX", ...extra });
  const another = (slug: string, name: string, board: string, debarred = 0) => {
    db.prepare("INSERT INTO sponsor_index VALUES (?, 3, ?, NULL, ?)").run(slug, name, debarred);
    db.prepare("INSERT INTO employer_page_map VALUES (?, ?, 'perm')").run(slug, slug);
    list({ slug, board });
  };

  it("hears every employer's new matches once, each named, never a first read, an old posting or a debarred or withheld employer", async () => {
    const t = createTestContext();
    another("beta-health", "Beta Health", "beta");
    another("debarred-co", "Debarred Co", "debarred", 1);
    another("hidden-co", "Hidden Co", "hidden");
    vi.stubEnv("WITHHELD_EMPLOYERS", "hidden-co|Hidden Co|Employer||4||HIDDEN CO");
    const read = Date.now() - 3 * MS_PER_HOUR;
    list({ slug: "gamma-new", board: "gamma", firstRead: read });
    db.prepare("INSERT INTO sponsor_index VALUES ('gamma-new', 1, 'Gamma New', NULL, 0)").run();
    db.prepare("INSERT INTO employer_page_map VALUES ('gamma-new', 'gamma-new', 'perm')").run();
    await searchFollow(t);
    job("Staff Nurse");
    job("Nurse Practitioner", { board: "beta" });
    job("Debarred Nurse", { board: "debarred" });
    job("Hidden Nurse", { board: "hidden" });
    job("First Read Nurse", { board: "gamma", first: read });
    job("Old Nurse", { posted: day(15) });
    job("Closed Nurse", { open: 0 });
    job("Nurse In Ohio", { states: ",OH,", place: "Columbus, OH" });
    job("Software Engineer");
    await run(t);
    expect(sends.map((m) => m.subject)).toEqual(["2 new jobs matching “nurse” in Texas"]);
    const text = sends[0]!.text;
    expect(text).toContain(`Staff Nurse (${NAME}, Austin, TX`);
    expect(text).toContain("Nurse Practitioner (Beta Health, Austin, TX");
    expect(text).not.toMatch(/Debarred|Hidden|First Read|Old Nurse|Closed|Ohio|Engineer/);
    expect(await run(t)).toMatchObject({ sent: 0, queued: 0 });
    expect(sends).toHaveLength(1);
  });

  it("waits for the day's one email when the person follows something else, and stops with the same link", async () => {
    const t = createTestContext();
    await searchFollow(t);
    await follow(t, { slug: EMPLOYER, employerName: NAME });
    job("Staff Nurse");
    expect(await run(t)).toMatchObject({ sent: 0, queued: 1 });
    expect(sends).toHaveLength(0);
    const token = await makeUnsubscribeToken("a@example.com", SECRET, "employer-unsubscribe");
    expect(await t.mutation(internal.employerAlerts.unsubscribeByToken, { token })).toBe(true);
    const rows = await follows(t);
    expect(rows.every((r) => r.unsubscribedAt !== undefined && r.jobTitle === undefined && r.jobState === undefined)).toBe(true);
  });

  it("is refused while its switch is off, and a follow made before is sent nothing", async () => {
    const t = createTestContext();
    await searchFollow(t);
    job("Staff Nurse");
    vi.stubEnv("JOB_SEARCH_FOLLOW_OPEN", "");
    expect((await ask(t, { kind: "search", slug: undefined, title: "nurse" })).status).toBe(400);
    expect(await run(t)).toMatchObject({ sent: 0, queued: 0 });
  });

  it("needs a title or a state, and keeps the typed words from an address that hasn't confirmed", async () => {
    const t = createTestContext();
    expect((await ask(t, { kind: "search", says: "yes" })).status).toBe(400);
    expect((await ask(t, { kind: "search", title: "xylophonist", state: "TX", says: "yes" })).status).toBe(200);
    await finishScheduledNow(t);
    const [sent] = sends;
    expect(`${sent!.subject} ${sent!.text} ${sent!.html}`).not.toContain("xylophonist");
    expect(sent!.text).toContain("in Texas");
    const [row] = await follows(t);
    expect(row).toMatchObject({ pendingSlug: jobSearchKey({ title: "xylophonist", state: "TX", says: "yes" }), pendingJobSays: "yes" });
  });

  it("is left alone by the sweep of the other follows", async () => {
    const t = createTestContext();
    await searchFollow(t);
    expect(await t.query(internal.employerAlerts.dueForCheck, { limit: 10 })).toEqual([]);
  });
});
