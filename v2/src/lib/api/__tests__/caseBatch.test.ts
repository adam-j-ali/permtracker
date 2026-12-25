/**
 * Many case numbers in one request, over a real SQLite database holding a case of every kind: each entry is what the
 * one-case read answers, the tables are read once whatever the list's length, and the plan is charged by the number.
 * Only the key check and the database's address are stood in for.
 */
import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { API_PLANS } from "@convex/lib/apiPlans";

const db = new DatabaseSync(":memory:");
/** Every statement sent, and a table whose reads fail. */
const sent: string[] = [];
let broken: RegExp | null = null;
const authenticate = vi.fn();
const usageRows = vi.fn();
vi.mock("../auth", () => ({ authenticate: (...a: unknown[]) => authenticate(...a) }));
vi.mock("@/lib/db/client", () => {
  const rows = async (sql: string, args: unknown[] = []) => {
    if (/api_usage/.test(sql)) return usageRows();
    sent.push(sql);
    if (broken?.test(sql)) throw new Error("SQLITE_BUSY");
    return db.prepare(sql).all(...(args as string[]));
  };
  return { rows, one: async (sql: string, args: unknown[] = []) => (await rows(sql, args))[0] ?? null, exec: vi.fn(async () => 1), rowsPaged: vi.fn() };
});
vi.mock("@/lib/db/liveCensus", async (orig) => ({
  ...(await orig<object>()),
  getLiveCensus: async () => ({ matrix: [{ month: "2026-02", status: "ANALYST REVIEW", is_final: 0, n: 7 }, { month: "2026-02", status: "CERTIFIED", is_final: 1, n: 3 }, { month: "2026-01", status: "ANALYST REVIEW", is_final: 0, n: 5 }] }),
}));
const discover = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/caseDiscovery", async (orig) => ({ ...(await orig<object>()), askDol: discover, discoverCaseOutcome: discover }));

import { GET } from "@/app/v1/cases/[caseNumber]/route";
import { POST } from "@/app/v1/cases/batch/route";
import { CaseBatchSchema } from "../caseBatchShape";
import { ENDPOINTS } from "../openapi";
import { chargeCalls, resetUsageMemoryForTests, usageFor } from "../usage";

const PENDING = "G-100-26045-123456";
const CERTIFIED = "G-100-25100-111111";
const OLD_PERM = "A-10023-00641";
const WAGE = "P-100-26045-222222";
const LCA = "I-200-26055-173457";
const OLD_LCA = "I-07135-3458699";
const H2A = "H-300-26045-333333";
const H2B_WAGE = "P-400-26045-444444";
const POSTED_ONLY = "JO-A-300-26045-555555";
const EVERY_KIND = [PENDING, CERTIFIED, OLD_PERM, WAGE, LCA, OLD_LCA, H2A, H2B_WAGE, POSTED_ONLY];
const UNKNOWN = "G-100-26045-999999";

const LIVE = "case_number, filing_date, current_status, is_final, employer_name, employer_slug, job_title, visa_type, submitted_date, first_seen_at, last_checked_at";
const PERM_DECIDED = "case_number, status, received_date, decision_date, days, employer_name, employer_slug, job_title, soc_code, soc_title, state, wage";
const PUBLISHED =
  "case_number, case_status, received_date, decision_date, employer_name, employer_slug, job_title, soc_code, soc_title, wage, wage_unit, worksite_state, visa_class, fiscal_year, attorney_name, attorney_slug, naics, worksite_city, source_file, workers, workers_certified, begin_date, end_date, worksite_county";
const POSTED =
  "case_number, feed, employer_name, employer_city, employer_state, job_title, soc_code, soc_title, naics, workers, workers_foreign, begin_date, end_date, wage, wage_unit, worksite_city, worksite_county, worksite_state, job_order_number, pwd_number, submitted_date, accepted_date";
const add = (table: string, row: Record<string, string | number | null>) =>
  db.prepare(`INSERT INTO ${table} (${Object.keys(row).join(", ")}) VALUES (${Object.keys(row).map(() => "?").join(", ")})`).run(...Object.values(row));
const published = (n: string, visa: string) => ({
  case_number: n, case_status: "Certified", received_date: "2026-02-14", decision_date: "2026-03-20", employer_name: "Acme Inc", employer_slug: "acme-inc", job_title: "Engineer",
  soc_code: "15-1252", soc_title: "Software Developers", wage: 150000, wage_unit: "Year", worksite_state: "TX", visa_class: visa, fiscal_year: 2026, attorney_name: "Firm LLP", attorney_slug: "firm-llp",
});
const live = (n: string, status: string, final: 0 | 1) => ({
  case_number: n, filing_date: "2026-02-14", current_status: status, is_final: final, employer_name: "Acme Inc", job_title: "Engineer", submitted_date: "2026-02-14", first_seen_at: "2026-02-15T06:00:00Z", last_checked_at: "2026-03-21T15:00:00Z",
});

for (const t of ["perm_case_status", "pwd_case_status", "lca_case_status", "seasonal_case_status"]) db.exec(`CREATE TABLE ${t} (${LIVE})`);
for (const t of ["perm_cases", "perm_cases_history"]) db.exec(`CREATE TABLE ${t} (${PERM_DECIDED})`);
for (const t of ["pwd_cases", "lca_cases", "lca_cases_history", "seasonal_cases"]) db.exec(`CREATE TABLE ${t} (${PUBLISHED})`);
db.exec(`CREATE TABLE seasonal_postings (${POSTED}); CREATE TABLE perm_docs (key, json, computed_at); CREATE TABLE perm_entities (kind, slug, name, total, certified, denied, median_days); CREATE TABLE perm_employer_years (slug, fy, certified, denied, withdrawn)`);
const permDecided = { status: "Certified", received_date: "2025-04-10", decision_date: "2026-09-01", days: 509, employer_name: "Acme Inc", employer_slug: "acme-inc", job_title: "Engineer", soc_title: "Software Developers", state: "TX", wage: 150000 };
add("perm_case_status", live(PENDING, "ANALYST REVIEW", 0));
add("perm_case_status", { ...live(CERTIFIED, "CERTIFIED", 1), filing_date: "2025-04-10" });
add("perm_cases", { case_number: CERTIFIED, ...permDecided });
add("perm_cases_history", { case_number: OLD_PERM, ...permDecided, received_date: "2010-01-23", decision_date: "2010-09-01" });
add("pwd_case_status", live(WAGE, "DETERMINATION ISSUED", 1));
add("pwd_cases", published(WAGE, "PERM"));
add("pwd_cases", published(H2B_WAGE, "H-2B"));
add("lca_case_status", live(LCA, "IN PROCESS", 0));
add("lca_cases_history", published(OLD_LCA, "H-1B"));
add("seasonal_case_status", live(H2A, "CERTIFIED", 1));
add("seasonal_cases", { ...published(H2A, "H-2A"), workers: 12, workers_certified: 10, begin_date: "2026-04-01", end_date: "2026-10-01", worksite_county: "Travis" });
add("seasonal_postings", { case_number: POSTED_ONLY, feed: "jo", employer_name: "Farm Co", job_title: "Farmworker", wage: 18.5, wage_unit: "Hour", accepted_date: "2026-03-01" });

const caller = (over: Record<string, unknown> = {}) => ({
  ok: true,
  caller: { kind: "key", keyId: "KEY00001", keyHash: "h", account: "acct_a", plan: API_PLANS.free, accountPlan: "free", paywall: true, scopes: ["read"], sandbox: false, expiresAt: null, ...over },
});
const ask = (body: unknown, query = "") =>
  POST(new Request(`https://permtracker.app/v1/cases/batch${query}`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const batch = async (caseNumbers: string[]) => (await (await ask({ caseNumbers })).json()).data as import("../caseBatchShape").CaseBatch;
const alone = async (n: string) => (await GET(new Request(`https://permtracker.app/v1/cases/${n}`), { params: Promise.resolve({ caseNumber: n }) })).json();
const used = async () => (await usageFor("acct_a")).today;

beforeEach(() => {
  resetUsageMemoryForTests();
  sent.length = 0;
  broken = null;
  usageRows.mockReset().mockResolvedValue([]);
  discover.mockReset();
  authenticate.mockReset().mockResolvedValue(caller());
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("each number's answer", () => {
  it("is the one-case answer for every kind of case, in the order asked", async () => {
    const got = await batch(EVERY_KIND);
    expect(CaseBatchSchema.safeParse(got).success).toBe(true);
    expect(got.cases.map((c) => c.asked)).toEqual(EVERY_KIND);
    for (const [i, n] of EVERY_KIND.entries()) {
      resetUsageMemoryForTests();
      const one = await alone(n);
      expect(one.data, n).toBeDefined();
      expect(got.cases[i], n).toEqual({ asked: n, caseNumber: n, case: one.data, asOf: one.meta.asOf, url: one.meta.url, error: null, repeatOf: null });
    }
    // The controls: these came from the queue, DOL's file, the older files and the accepted job.
    expect(got.cases[0]!.case!.queue).toMatchObject({ pendingFromThatMonth: 7, pendingFromEarlierMonths: 5 });
    expect(got.cases[1]!.case!.i140FileBy).toBeTruthy();
    expect(got.cases[6]!.case!.decision).toMatchObject({ workersRequested: 12, worksiteCounty: "Travis" });
    expect(got.cases[8]!.case!.accepted).toMatchObject({ acceptedDate: "2026-03-01" });
  });

  it("carries that endpoint's own error for a bad or unknown number, and the rest are answered", async () => {
    const got = await batch([UNKNOWN, "not a number", PENDING]);
    resetUsageMemoryForTests();
    for (const [i, n] of [[0, UNKNOWN], [1, "not a number"]] as const) {
      const one = await alone(n);
      expect(got.cases[i]!.error).toEqual({ code: one.error.code, message: one.error.message });
    }
    expect(got.cases[1]!.caseNumber).toBeNull();
    expect(got.cases[2]!.case!.status).toBe("ANALYST REVIEW");
    expect(got.counted).toBe(2);
  });

  it("answers a repeated number once and says where, however it was typed", async () => {
    const got = await batch([WAGE, PENDING, ` ${WAGE.toLowerCase()} `]);
    expect(got.cases[2]).toMatchObject({ caseNumber: WAGE, case: null, error: null, repeatOf: 0 });
    expect(got.cases[0]!.case).not.toBeNull();
    expect(got.counted).toBe(2);
  });

  it("never asks DOL", async () => {
    await batch([UNKNOWN, "P-100-26045-999999", "I-200-26045-999999", "H-300-26045-999999"]);
    expect(discover).not.toHaveBeenCalled();
  });
});

describe("a failed read", () => {
  it.each([
    [/FROM perm_case_status/, [PENDING, CERTIFIED, OLD_PERM]],
    [/FROM perm_cases_history/, [PENDING, OLD_PERM]],
    [/FROM lca_case_status/, [LCA, OLD_LCA]],
    [/FROM lca_cases_history/, [LCA, OLD_LCA]],
    [/FROM seasonal_case_status/, [H2A, H2B_WAGE, POSTED_ONLY]],
    [/FROM seasonal_cases/, [H2A]],
    [/FROM seasonal_postings/, [H2A, POSTED_ONLY]],
  ])("of %s is an error for the numbers it covers alone, never not found, and isn't counted", async (table, covers) => {
    broken = table;
    const got = await batch(EVERY_KIND);
    const failed = got.cases.filter((c) => c.error).map((c) => c.caseNumber);
    expect(failed).toEqual(covers);
    expect(got.cases.filter((c) => c.error).every((c) => c.error!.code === "unavailable")).toBe(true);
    expect(got.counted).toBe(EVERY_KIND.length - covers.length);
    expect(await used()).toBe(EVERY_KIND.length - covers.length);
  });
});

describe("one case by its number", () => {
  it("held only among the accepted jobs is unavailable when that table can't be read, never not found, and isn't counted", async () => {
    expect((await alone(POSTED_ONLY)).data.accepted).toMatchObject({ acceptedDate: "2026-03-01" });
    resetUsageMemoryForTests();
    broken = /FROM seasonal_postings/;
    const body = await alone(POSTED_ONLY);
    expect([body.status, body.code]).toEqual([503, "unavailable"]);
    expect(await used()).toBe(0);
  });
});

describe("what it costs", () => {
  it("sends no more statements for 25 numbers than for one of each kind", async () => {
    await batch(EVERY_KIND);
    const few = sent.length;
    sent.length = 0;
    const more = Array.from({ length: 16 }, (_, i) => `G-100-26045-7000${10 + i}`);
    await batch([...EVERY_KIND, ...more]);
    expect(sent.length).toBe(few);
    const reads = (t: string) => sent.filter((s) => new RegExp(`FROM ${t} `).test(s)).length;
    for (const t of ["perm_case_status", "perm_cases", "perm_cases_history", "pwd_case_status", "lca_case_status", "lca_cases", "lca_cases_history", "seasonal_case_status", "seasonal_cases", "seasonal_postings"]) expect(reads(t), t).toBe(1);
    // A PERM wage request and a seasonal one are two programs in one file, read for each.
    expect(reads("pwd_cases")).toBe(2);
    // The LCA tables are in a database of their own.
    for (const s of sent) if (/lca_cases/.test(s)) expect(s).not.toMatch(/\b(perm|pwd|seasonal)_/);
  });

  it("charges each different number to the day and month, and the request once to the minute", async () => {
    const res = await ask({ caseNumbers: [PENDING, PENDING, WAGE, "nope"] });
    expect(res.headers.get("X-Calls-Today")).toBe(`2/${API_PLANS.free.perDay}`);
    expect(res.headers.get("X-Calls-Month")).toBe(`2/${API_PLANS.free.perMonth}`);
    expect(res.headers.get("RateLimit-Remaining")).toBe(String(API_PLANS.free.perMinute - 1));
    expect(await used()).toBe(2);
  });

  it("refuses the whole request, reading and counting nothing, when fewer calls are left than numbers", async () => {
    const day = new Date().toISOString().slice(0, 10);
    usageRows.mockResolvedValue([{ day, calls: API_PLANS.free.perDay - 2 }]);
    const res = await ask({ caseNumbers: [PENDING, WAGE, LCA] });
    const body = await res.json();
    expect([res.status, body.code]).toEqual([429, "daily_limit"]);
    expect(body.detail).toBe(
      "This batch asks for 3 case numbers, each counted as one call, and this account has 2 left today (300 on the Free plan). Nothing was looked up or counted. Ask for 2 or fewer, or wait: it resets at midnight UTC.",
    );
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(sent).toEqual([]);
    expect(await used()).toBe(298);
    expect((await ask({ caseNumbers: [PENDING, WAGE] })).status).toBe(200);
  });

  it("can't be beaten by two requests at once", async () => {
    const day = new Date().toISOString().slice(0, 10);
    usageRows.mockResolvedValue([{ day, calls: API_PLANS.free.perDay - 3 }]);
    const both = await Promise.all([chargeCalls("acct_b", "K", API_PLANS.free, 2), chargeCalls("acct_b", "K", API_PLANS.free, 2)]);
    expect(both.map((v) => v.ok).sort()).toEqual([false, true]);
  });
});

describe("what it takes", () => {
  it("refuses anything but one list of 1 to 25 strings, uncounted", async () => {
    const many = Array.from({ length: 26 }, (_, i) => `G-100-26045-1000${10 + i}`);
    for (const [body, query] of [
      [{ caseNumbers: [] }, ""],
      [{ caseNumbers: many }, ""],
      [{ caseNumbers: PENDING }, ""],
      [{ caseNumbers: [123] }, ""],
      [{ caseNumbers: [PENDING], live: 1 }, ""],
      [{ caseNumbers: [PENDING] }, "?live=1"],
      [[PENDING], ""],
      ["{", ""],
    ] as const) {
      const res = await ask(body, query);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect((await res.json()).detail).toContain("1 to 25 case numbers");
      resetUsageMemoryForTests();
    }
    expect((await ask({ caseNumbers: many.slice(0, 25) })).status).toBe(200);
  });

  it("answers a sandbox key from the samples, reading and counting nothing", async () => {
    authenticate.mockResolvedValue(caller({ sandbox: true }));
    const doc = ENDPOINTS.find((e) => e.id === "getCases")!;
    const res = await ask(doc.body!.example);
    const body = await res.json();
    expect(res.headers.get("X-Sandbox")).toBe("true");
    // The docs' example is this answer.
    expect(body).toEqual({ data: doc.response.example, meta: doc.response.meta });
    expect(sent).toEqual([]);
    expect(await used()).toBe(0);
  });
});
