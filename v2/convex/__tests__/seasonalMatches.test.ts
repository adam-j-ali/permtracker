import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The next-step match for the seasonal programs with its switch on (src/lib/stepAfter.ts): what's read and picked for an
 * H-2B or CW-1 wage request and an H-2A job order (convex/lib/pipelineMatchReads.ts), and the email, browser, Telegram
 * and in-app paths that tell it. The switch off is held by src/lib/__tests__/stepAfter.test.ts.
 */
vi.mock("../../src/lib/alertChannels", async (original) => ({ ...(await original<object>()), SEASONAL_MATCHES_OPEN: true }));
const query = vi.fn();
vi.mock("../lib/publicMirror", () => ({ one: vi.fn(), query, rows: vi.fn(), placeholders: (n: number) => (n > 0 ? new Array(n).fill("?").join(",") : null) }));

const { settleScheduled, trackedTestContext: createTestContext } = await import("../../test-utils/convexSettle");
const { internal } = await import("../_generated/api");
const { matchesToTell, wageRequests } = await import("../lib/pipelineMatchReads");
const { subscribedReply } = await import("../casePushAlerts");
const { linkedReply, caseMessage } = await import("../lib/telegramWords");
const { matchPromises } = await import("../lib/matchWords");
const { consentKey } = await import("../lib/policyConsentStore");
const { NVC_SEASONAL_VERSION } = await import("../lib/policyConsent");
const { caseWatchStep } = await import("../lib/caseWatchRules");

const H2B = "P-400-26240-000101";
const CW1 = "P-500-26240-000101";
const ORDER = "JO-A-300-26300-000301";
const ISSUED_AT = Date.parse("2026-10-05T18:30:00Z");
const NOW = Date.parse("2026-12-07T17:00:00Z");
type Filing = { case_number: string; filing_date: string; employer_name: string; job_title: string };
const filing = (n: string, title = "Laborer", day = "2026-11-02"): Filing => ({ case_number: n, filing_date: day, employer_name: "EXAMPLE INC", job_title: title });

/** What the mirror holds: the employer's filings, and the earlier number DOL's feed prints on some of them. */
let filings: Filing[];
let feed: Record<string, string>;
let asked: string[];
/** When DOL's record showed the followed filing final; null for one it hasn't shown so. */
let issuedAt: number | null;
let orderStatus: string;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  filings = [];
  feed = {};
  asked = [];
  issuedAt = ISSUED_AT;
  orderStatus = "APPROVED";
  query.mockReset();
  query.mockImplementation(async (statements: { sql: string; args?: unknown[] }[]) =>
    statements.map(({ sql, args = [] }) => {
      const s = sql.replace(/\s+/g, " ");
      const a = args.map(String);
      asked.push(s);
      if (s.includes("FROM seasonal_case_status WHERE case_number IN")) {
        return a.map((n) => ({
          case_number: n, employer_slug: "example-inc", employer_name: "Example Inc", job_title: "Laborer",
          current_status: orderStatus, submitted_date: "2026-10-27T18:00:00.000Z", filing_date: "2026-10-27",
        }));
      }
      if (s.includes("FROM seasonal_case_events")) return issuedAt === null ? [] : a.map((n) => ({ case_number: n, seen: issuedAt }));
      if (s.includes("WHERE pwd_number = ?") || s.includes("job_order_number = ?")) return filings.filter((f) => feed[f.case_number] === a[a.length - 1]);
      if (s.includes("SELECT case_number, pwd_number")) return a.filter((n) => feed[n]).map((n) => ({ case_number: n, pwd_number: feed[n] }));
      if (s.includes("FROM seasonal_case_status WHERE employer_slug")) {
        const from = /case_number >= '([^']+)'/.exec(s)![1]!;
        return filings.filter((f) => f.case_number.startsWith(from) && f.filing_date >= a[a.length - 1]!);
      }
      return [];
    }),
  );
  vi.stubEnv("UNSUBSCRIBE_SECRET", "test-unsubscribe-secret");
  vi.stubEnv("CONVEX_SITE_URL", "https://example.convex.site");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "");
  vi.stubEnv("ALERT_USES_TEXT_DAY", "2026-12-01");
});
afterEach(async () => {
  await settleScheduled();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const fresh = { told: new Set<string>(), watched: new Set<string>(), toldCount: 0 };
async function found(caseNumber: string) {
  const request = (await wageRequests([caseNumber])).get(caseNumber)!;
  return (await matchesToTell(request, fresh)).map((r) => [r.caseNumber, r.named === true]);
}

describe("which application may follow", () => {
  it("an H-2B wage request: the one DOL's feed names it on, however many share the title", async () => {
    filings = [1, 2, 3, 4, 5].map((n) => filing(`H-400-26306-00000${n}`));
    feed = { "H-400-26306-000004": H2B };
    expect(await found(H2B)).toEqual([["H-400-26306-000004", true]]);
  });

  it("an H-2B wage request before the feed lists it: the same title, leaving out one the feed ties to another request", async () => {
    filings = [filing("H-400-26306-000001"), filing("H-400-26306-000002"), filing("H-400-26306-000003", "Cook"), filing("C-500-26306-000001")];
    feed = { "H-400-26306-000002": "P-400-26240-000999" };
    expect(await found(H2B)).toEqual([["H-400-26306-000001", false]]);
  });

  it("a CW-1 wage request: by title alone, never asking the feed", async () => {
    filings = [filing("C-500-26306-000001"), filing("H-400-26306-000001")];
    expect(await found(CW1)).toEqual([["C-500-26306-000001", false]]);
    expect(asked.some((s) => s.includes("seasonal_postings"))).toBe(false);
  });

  it("an H-2A job order: only the application that names it, never one by title", async () => {
    filings = [filing("H-300-26306-000001")];
    expect(await found(ORDER)).toEqual([]);
    feed = { "H-300-26306-000001": ORDER };
    expect(await found(ORDER)).toEqual([["H-300-26306-000001", true]]);
  });
});

describe("telling it", () => {
  it("emails the follower of a job order once, saying DOL names it", async () => {
    filings = [filing("H-300-26306-000001")];
    feed = { "H-300-26306-000001": ORDER };
    const sends: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init?: { body?: string }) => {
      sends.push(JSON.parse(init?.body ?? "{}") as Record<string, unknown>);
      return new Response(JSON.stringify({ id: "stub" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    const t = createTestContext();
    await t.run((ctx) =>
      ctx.db.insert("caseStatusAlerts", { email: "grower@example.com", caseNumber: ORDER, createdAt: NOW, confirmedAt: NOW, lastSeenStatus: "APPROVED" }),
    );
    expect(await t.action(internal.pipelineMatches.sweep, {})).toMatchObject({ looked: 1, sent: 1, failed: 0 });
    expect(await t.action(internal.pipelineMatches.sweep, {})).toMatchObject({ looked: 1, sent: 0 });
    const mail = sends.find((s) => String(s.subject).includes("H-2A"))!;
    expect(mail.subject).toBe("An H-2A application filed on your job order");
    for (const part of [String(mail.text), String(mail.html)]) {
      expect(part).toContain("H-300-26306-000001");
      expect(part).not.toMatch(/PERM application|prevailing wage/);
    }
  });

  it("emails it the day the application shows, whatever DOL has done with the job order, and never again", async () => {
    filings = [filing("H-300-26306-000001")];
    feed = { "H-300-26306-000001": ORDER };
    const sends: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init?: { body?: string }) => {
      sends.push(JSON.parse(init?.body ?? "{}") as Record<string, unknown>);
      return new Response(JSON.stringify({ id: "stub" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    // Not approved yet; denied, which DOL's record dates too; approved before our record began, with no day.
    for (const [status, actedAt] of [["AVAILABLE FOR 9142A LINKING", null], ["DENIED", ISSUED_AT], ["APPROVED", null]] as const) {
      [orderStatus, issuedAt, sends.length] = [status, actedAt, 0];
      const t = createTestContext();
      const id = await t.run((ctx) => ctx.db.insert("caseStatusAlerts", { email: "grower@example.com", caseNumber: ORDER, createdAt: NOW, confirmedAt: NOW, lastSeenStatus: status }));
      expect(await t.action(internal.pipelineMatches.sweep, {}), status).toMatchObject({ looked: 1, sent: 1 });
      const { subject, text, html } = sends[0]! as { subject: string; text: string; html: string };
      expect(subject).toBe("An H-2A application filed on your job order");
      expect(text).toContain(`Job order ${ORDER} was submitted on October 27, 2026. Example Inc has filed an H-2A application that uses it:`);
      expect(text + html, status).not.toMatch(/approve/i);
      // DOL's approval after it isn't a second notice.
      [orderStatus, issuedAt] = ["APPROVED", NOW];
      await t.run((ctx) => ctx.db.patch(id, { lastSeenStatus: "APPROVED" }));
      expect(await t.action(internal.pipelineMatches.sweep, {}), status).toMatchObject({ looked: 1, sent: 0 });
    }
  });

  it("looks 90 days from a job order's filing, and 90 from its approval once that's on record", async () => {
    filings = [filing("H-300-26306-000001")];
    feed = { "H-300-26306-000001": ORDER };
    [orderStatus, issuedAt] = ["IN PROCESS", null];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: "stub" }), { status: 200, headers: { "Content-Type": "application/json" } })));
    vi.setSystemTime(Date.parse("2027-01-26T17:00:00Z"));
    const t = createTestContext();
    await t.run((ctx) => ctx.db.insert("caseStatusAlerts", { email: "grower@example.com", caseNumber: ORDER, createdAt: NOW, confirmedAt: NOW, lastSeenStatus: "IN PROCESS" }));
    expect(await t.action(internal.pipelineMatches.sweep, {})).toMatchObject({ looked: 1, sent: 0 });
    [orderStatus, issuedAt] = ["APPROVED", Date.parse("2026-11-20T18:00:00Z")];
    expect(await t.action(internal.pipelineMatches.sweep, {})).toMatchObject({ looked: 1, sent: 1 });
  });

  it("on its first run, sends nothing to a follow from before the text, then one email at most once its owner agreed", async () => {
    filings = [1, 2, 3].map((n) => filing(`H-400-26306-00000${n}`));
    const sends: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init?: { body?: string }) => {
      sends.push(JSON.parse(init?.body ?? "{}") as Record<string, unknown>);
      return new Response(JSON.stringify({ id: "stub" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    const t = createTestContext();
    const long = NOW - 300 * 86_400_000;
    await t.run((ctx) =>
      ctx.db.insert("caseStatusAlerts", { email: "crew@example.com", caseNumber: H2B, createdAt: long, confirmedAt: long, decidedAt: long, lastSeenStatus: "DETERMINATION ISSUED" }),
    );
    expect(await t.action(internal.pipelineMatches.sweep, {})).toEqual({ looked: 0, sent: 0, queued: 0, failed: 0 });
    await t.run(async (ctx) => ctx.db.insert("alertUseConsents", { key: await consentKey("crew@example.com"), use: "seasonalNext", shown: 1, agreedAt: NOW }));
    // Issued more than a year before the applications were filed: not this wage's.
    issuedAt = Date.parse("2025-10-05T18:30:00Z");
    expect(await t.action(internal.pipelineMatches.sweep, {})).toMatchObject({ looked: 1, sent: 0 });
    issuedAt = ISSUED_AT;
    expect(await t.action(internal.pipelineMatches.sweep, {})).toMatchObject({ looked: 1, sent: 1 });
    expect(await t.action(internal.pipelineMatches.sweep, {})).toMatchObject({ looked: 1, sent: 0 });
    expect(sends).toHaveLength(1);
    for (const f of filings) expect(String(sends[0]!.text)).toContain(f.case_number);
  });

  it("puts it in the account's notifications for a saved case, once the account allows it", async () => {
    filings = [filing("C-500-26306-000001")];
    const t = createTestContext();
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { email: "firm@example.com", signupPolicyVersion: "2026-12-26" });
      await ctx.db.insert("cases", {
        userId, employerName: "Example Inc", positionTitle: "Laborer", beneficiaryIdentifier: "Client 1", caseNumber: CW1, liveStatus: "DETERMINATION ISSUED",
        caseStatus: "pwd", progressStatus: "working", rfiEntries: [], rfeEntries: [], notes: [], isProfessionalOccupation: false, isFavorite: false,
        priorityLevel: "normal", tags: [], calendarSyncEnabled: true, documents: [], recruitmentApplicantsCount: 0, additionalRecruitmentMethods: [],
        createdAt: 0, updatedAt: 0,
      } as never);
    });
    expect(await t.action(internal.savedCaseMatches.sweep, {})).toEqual({ looked: 0, told: 0 });
    await t.run(async (ctx) => ctx.db.patch((await ctx.db.query("users").first())!._id, { signupPolicyVersion: NVC_SEASONAL_VERSION }));
    expect(await t.action(internal.savedCaseMatches.sweep, {})).toEqual({ looked: 1, told: 1 });
    const [note] = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(note!.title).toBe("A CW-1 application that may be for this case");
    expect(note!.message).toContain("We can't tell which wage request it uses");
  });

  it("keeps a browser's or a chat's follow open for it after DOL acts, and says so when it starts", () => {
    expect(caseWatchStep({ caseNumber: ORDER, lastSeenStatus: "APPROVED" }, { status: "APPROVED", isFinal: true }, NOW, "decision")).toBe("match");
    expect(caseWatchStep({ caseNumber: ORDER, lastSeenStatus: "WITHDRAWN" }, { status: "WITHDRAWN", isFinal: true }, NOW, "decision")).toBe("retire");
    expect(subscribedReply(H2B)).toContain("about an H-2B application that may follow it");
    expect(linkedReply({ kind: "case", caseNumber: ORDER })).toContain(`when DOL's status for ${ORDER} changes, and about an H-2A application that may follow it`);
    expect(caseMessage({ caseNumber: ORDER, from: "NOD ISSUED", to: "APPROVED", isFinal: true }).text).toContain("For 90 days");
    expect(matchPromises([H2B, ORDER])).toMatch(/After DOL issues the wage, .*H-2B application that follows it.*We'll also look for the H-2A application that follows the job order/);
  });
});
