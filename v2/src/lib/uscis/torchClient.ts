import "server-only";

import { exec, one } from "@/lib/db/client";
import { secretMatches } from "@/lib/secretMatch";
import { easternDay } from "@/lib/time";
import { captureError } from "@/lib/sentry";

import { describeCall, logSandboxCall, type CallSource } from "./callLog";
import { isStagingReceipt } from "./sandboxReceipts";

/**
 * The USCIS Torch API client: OAuth client-credentials, one endpoint that is
 * documented and one that is not, and the budget that stands in front of
 * both.
 *
 * ## Sources, so nobody has to trust this file
 *
 * Everything documented here is from the Case Status API's OpenAPI spec on
 * developer.uscis.gov (`/api/case-status`, spec version 1.0.1; the portal is
 * JavaScript-rendered and refuses scripted fetches, so read it in a
 * browser):
 *
 * - Sandbox base `https://api-int.uscis.gov/case-status`, token URL
 *   `https://api-int.uscis.gov/oauth/accesstoken`, grant type client
 *   credentials, scope `read`. Sandbox limits: 5 TPS, 1,000 a day, staging
 *   receipt numbers only, open weekdays 7 AM to 8 PM ET (503 outside).
 * - Production: 10 TPS, 400,000 a day, "resets everyday at -04:00 UTC
 *   (Midnight EST)". The production host is `api.uscis.gov`; the same paths
 *   under it answer 401 to an unauthenticated probe (verified live), which
 *   is how we know they exist.
 * - `GET /{receiptNumber}` answers 200 with `case_status` (below), 401 bad or
 *   expired token, 404 unknown receipt OR a receipt protected under
 *   8 U.S.C. 1367 (USCIS returns the same 404 for both on purpose), 422 wrong
 *   shape or unknown prefix, 429 "Spike Arrest Violation" on TPS or quota,
 *   503 sandbox closed.
 * - Two success shapes: the ordinary one carries `submittedDate` and
 *   `modifiedDate` as `MM-DD-YYYY HH:mm:ss`; the IOE (online-filed) one omits
 *   both. Everything else is shared: `receiptNumber`, `formType`,
 *   `current_case_status_text_en`, `current_case_status_desc_en`, the Spanish
 *   pair, and `hist_case_status[]` of `{ date: YYYY-MM-DD, completed_text_en,
 *   completed_text_es }`.
 *
 * `/processing-times/` is NOT in the portal's catalogue. It is live (the same
 * 401 probe) and undocumented. It
 * is exposed here as an untyped read so the day the keys arrive it can be
 * asked what it returns; nothing on the site consumes it until that shape is
 * known.
 *
 * ## The budget is charged before the call, and it is global
 *
 * The public-endpoint checklist, applied: USCIS's 400,000 a day is a shared
 * finite resource that a per-IP limit cannot protect (rotate the address, keep
 * spending). So every lookup first increments a per-day counter in
 * `perm_docs` and is refused when the counter is past the cap. Refused
 * attempts still count, the same shape as `underDailyBudget` in
 * caseDiscovery.ts: the counter protects USCIS, not itself. The day boundary
 * is USCIS's, midnight Eastern, so our counter and their quota reset together.
 *
 * TPS is enforced in-process by spacing calls 1/TPS apart, because USCIS's
 * gateway (Apigee) counts "5 a second" as one call every 200 ms: two calls
 * 0.16 s apart from the server's sandbox job drew a 429 "Spike Arrest" on
 * Nov 8 2026 although a second held only two. A call waits for its slot (at
 * most a second; the site runs on a long-lived server, so the wait is drained)
 * and is refused locally past that. Several server processes each space their
 * own calls and together can still collide; USCIS then answers 429 and this
 * client turns that into a refusal rather than a retry storm.
 */

export type UscisEnv = "sandbox" | "production";

interface EnvConfig {
  tokenUrl: string;
  caseStatusBase: string;
  processingTimesBase: string;
  tps: number;
  dailyCap: number;
}

const ENVS: Record<UscisEnv, EnvConfig> = {
  sandbox: {
    tokenUrl: "https://api-int.uscis.gov/oauth/accesstoken",
    caseStatusBase: "https://api-int.uscis.gov/case-status",
    processingTimesBase: "https://api-int.uscis.gov/processing-times",
    tps: 5,
    // Under the sandbox's own 1,000 so a last-minute test cannot lock the day.
    dailyCap: 900,
  },
  production: {
    tokenUrl: "https://api.uscis.gov/oauth/accesstoken",
    caseStatusBase: "https://api.uscis.gov/case-status",
    processingTimesBase: "https://api.uscis.gov/processing-times",
    tps: 10,
    // Headroom under 400,000 for the sweep that will one day re-check
    // watched receipts on its own budget line.
    dailyCap: 350_000,
  },
};

export function uscisEnv(): UscisEnv | null {
  const e = process.env.USCIS_ENV;
  if (e !== "sandbox" && e !== "production") return null;
  if (!process.env.USCIS_CLIENT_ID || !process.env.USCIS_CLIENT_SECRET) return null;
  return e;
}

/**
 * The app's id and secret for one environment. The sandbox may have its own pair (USCIS_SANDBOX_CLIENT_ID and
 * USCIS_SANDBOX_CLIENT_SECRET), for a demo given once USCIS_ENV is "production"; without one it uses the main pair, and
 * only while that pair is the sandbox's. Production's pair is never sent to the sandbox.
 */
function credentials(env: UscisEnv): { id: string; secret: string } | null {
  const main = uscisEnv();
  if (env === "sandbox") {
    const id = process.env.USCIS_SANDBOX_CLIENT_ID;
    const secret = process.env.USCIS_SANDBOX_CLIENT_SECRET;
    if (id && secret) return { id, secret };
  }
  if (main !== env) return null;
  return { id: process.env.USCIS_CLIENT_ID ?? "", secret: process.env.USCIS_CLIENT_SECRET ?? "" };
}

/**
 * The header a server job sends to use SANDBOX keys; its value is the site's REVALIDATE_SECRET.
 * USCIS's sandbox knows only its staging receipts, so a visitor's real receipt would read "not
 * found": sandbox keys answer the five days of test traffic USCIS asks for
 * (`permtracker-uscis uscis-sandbox`) and a demo, never the public page (Nov 7 2026).
 */
export const SANDBOX_CALLER_HEADER = "x-pt-uscis-sandbox";

/** True only on production keys: the public page offers the live lookup then, and only then. */
export function uscisPublic(): boolean {
  return uscisEnv() === "production";
}

/**
 * Whether the route may answer this request: anyone on production keys; on sandbox keys, only a
 * caller carrying `SANDBOX_CALLER_HEADER` with the site's REVALIDATE_SECRET; nobody without keys.
 */
export async function uscisAnswers(req: Request): Promise<boolean> {
  const env = uscisEnv();
  if (env === "production") return true;
  if (env !== "sandbox") return false;
  return secretMatches(req.headers.get(SANDBOX_CALLER_HEADER), process.env.REVALIDATE_SECRET);
}

/** The day, in USCIS's own zone, that a call is charged to. */
export function uscisBudgetDay(now: Date): string {
  return easternDay(now);
}

/**
 * Charge one call to the day and say whether it may go ahead.
 * Increment THEN check, so a refused attempt is counted: a flood exhausts the
 * counter without ever reaching USCIS.
 */
export async function underUscisDailyBudget(now: Date, cap: number, env: UscisEnv = "production"): Promise<boolean> {
  // The two environments have separate quotas at USCIS, so the sandbox's calls never spend the public lookup's.
  const key = `${env === "sandbox" ? "uscis_sandbox_budget_" : "uscis_budget_"}${uscisBudgetDay(now)}`;
  await exec(
    `INSERT INTO perm_docs (key, json, computed_at) VALUES (?, '1', ?)
     ON CONFLICT(key) DO UPDATE SET
       json = CAST(CAST(json AS INTEGER) + 1 AS TEXT),
       computed_at = excluded.computed_at`,
    [key, now.getTime()],
  );
  const row = await one<{ n: number }>(
    `SELECT CAST(json AS INTEGER) AS n FROM perm_docs WHERE key = ?`,
    [key],
  );
  return (row?.n ?? Number.MAX_SAFE_INTEGER) <= cap;
}

/* ---------------------------------------------------------------- token */

interface CachedToken {
  token: string;
  /** Epoch ms after which the token is not offered again. */
  expiresAt: number;
}

/** One token an environment: the sandbox's never stands in for production's, nor the other way. */
const cached = new Map<UscisEnv, CachedToken>();

/** Test hook: forget the cached token. */
export function resetTokenCache(): void {
  cached.clear();
}

/**
 * The route tells a visitor refused for our credentials that "the site's operator has been told", so this tells
 * him: once per process for each kind, so a revoked key fails every lookup without filling Sentry. A 200 that won't
 * read is the other one nobody would otherwise see.
 */
const reported = new Set<string>();
function reportOnce(kind: "unauthorized" | "unreadableAnswer", detail: string): void {
  if (reported.has(kind)) return;
  reported.add(kind);
  captureError(new Error(`USCIS case status: ${detail}`), { operation: `uscis.${kind}` });
}

/** Test hook: forget what was reported. */
export function resetUscisReports(): void {
  reported.clear();
}

/**
 * Fetch or reuse an access token. Apigee's client-credentials flow takes the
 * id and secret as form fields (the portal's own curl example) and answers
 * `{ access_token, expires_in }`; `expires_in` is seconds. A token is reused
 * until sixty seconds before it expires. `f` is injectable so tests never
 * touch the network.
 */
/**
 * Every call to USCIS gives up after this long. Without it a hung call holds
 * the reader until nginx's own timeout.
 */
export const USCIS_TIMEOUT_MS = 10_000;

/**
 * The headers on every Case Status and processing-times request. Before the production demo, USCIS's developer
 * support gives each app a demo id to send as a `demo_id` header on its API requests, so it can see the app's calls;
 * the server sets it as USCIS_DEMO_ID, and with none set no such header goes out. The token request never carries it.
 */
function apiHeaders(token: string): Record<string, string> {
  const demo = (process.env.USCIS_DEMO_ID || "").trim();
  return { authorization: `Bearer ${token}`, accept: "application/json", ...(demo ? { demo_id: demo } : {}) };
}

async function accessToken(env: UscisEnv, now: Date, f: typeof fetch): Promise<string> {
  const held = cached.get(env);
  if (held && held.expiresAt > now.getTime()) return held.token;
  const app = credentials(env);
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: app?.id ?? "",
    client_secret: app?.secret ?? "",
  });
  const res = await f(ENVS[env].tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body,
    signal: AbortSignal.timeout(USCIS_TIMEOUT_MS),
  });
  if (!res.ok) throw new UscisAuthError(res.status);
  const json = (await res.json()) as { access_token?: string; expires_in?: number | string };
  if (!json.access_token) throw new UscisAuthError(res.status);
  const ttl = Number(json.expires_in ?? 0);
  cached.set(env, {
    token: json.access_token,
    expiresAt: now.getTime() + Math.max(0, (Number.isFinite(ttl) ? ttl : 0) - 60) * 1000,
  });
  return json.access_token;
}

export class UscisAuthError extends Error {
  constructor(public readonly status: number) {
    super(`USCIS token endpoint answered ${status}`);
  }
}

/* ------------------------------------------------------------ TPS spacing */

const nextSlotAt: Record<UscisEnv, number> = { sandbox: 0, production: 0 };

/** The longest a call waits for its slot before it's refused locally. */
const MAX_TPS_WAIT_MS = 1000;

/**
 * Reserve the next call slot at the environment's TPS. Returns how long to wait
 * before calling (0 when the slot is now), or null when the wait would pass a
 * second, in which case nothing is reserved.
 */
export function reserveTpsSlot(env: UscisEnv, now: Date): number | null {
  const gap = 1000 / ENVS[env].tps;
  const t = now.getTime();
  const at = Math.max(t, nextSlotAt[env]);
  if (at - t > MAX_TPS_WAIT_MS) return null;
  nextSlotAt[env] = at + gap;
  return at - t;
}

/** Test hook. */
export function resetTpsBucket(): void {
  nextSlotAt.sandbox = 0;
  nextSlotAt.production = 0;
}

/* --------------------------------------------------------------- shapes */

/** The API's own shape, both variants folded into one optional-field object. */
export interface RawCaseStatus {
  receiptNumber?: string;
  formType?: string;
  submittedDate?: string;
  modifiedDate?: string;
  current_case_status_text_en?: string;
  current_case_status_desc_en?: string;
  current_case_status_text_es?: string;
  current_case_status_desc_es?: string;
  hist_case_status?: Array<{ date?: string; completed_text_en?: string; completed_text_es?: string }>;
}

export interface UscisCaseStatus {
  receipt: string;
  formType: string | null;
  statusText: string;
  statusDesc: string;
  /** ISO `YYYY-MM-DDTHH:mm:ss`, from USCIS's `MM-DD-YYYY HH:mm:ss`; null for IOE. */
  submittedAt: string | null;
  modifiedAt: string | null;
  history: Array<{ date: string; text: string }>;
}

/**
 * Turn `MM-DD-YYYY HH:mm:ss` into ISO, or null. The example in the spec,
 * "09-05-2023 14:28:46", describes "September 5, 2023" in the same record, so
 * the field is month-first. Anything not matching is dropped rather than
 * guessed: a wrong date is worse than none.
 */
export function uscisDateToIso(s: string | undefined | null): string | null {
  if (!s) return null;
  // eslint-disable-next-line security/detect-unsafe-regex -- safe-regex counts the fixed {2} inside the optional part as nesting; the match is linear
  const m = /^(\d{2})-(\d{2})-(\d{4})(?: (\d{2}):(\d{2}):(\d{2}))?$/.exec(s.trim());
  if (!m) return null;
  const [, mm, dd, yyyy, hh = "00", mi = "00", ss = "00"] = m;
  const month = Number(mm);
  const day = Number(dd);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}`;
}

export function normaliseCaseStatus(raw: RawCaseStatus, receiptFallback: string): UscisCaseStatus | null {
  const statusText = raw.current_case_status_text_en?.trim();
  if (!statusText) return null;
  return {
    receipt: (raw.receiptNumber ?? receiptFallback).toUpperCase(),
    formType: raw.formType?.trim() || null,
    statusText,
    statusDesc: raw.current_case_status_desc_en?.trim() ?? "",
    submittedAt: uscisDateToIso(raw.submittedDate),
    modifiedAt: uscisDateToIso(raw.modifiedDate),
    history: (raw.hist_case_status ?? [])
      .filter((h) => typeof h.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(h.date))
      .map((h) => ({ date: h.date as string, text: h.completed_text_en?.trim() ?? "" })),
  };
}

/* ---------------------------------------------------------------- calls */

export type CaseStatusResult =
  | { kind: "ok"; status: UscisCaseStatus; raw: unknown }
  | { kind: "not_found" }
  | { kind: "invalid" }
  | { kind: "unauthorized" }
  | { kind: "rate_limited"; where: "uscis" | "local" }
  | { kind: "budget" }
  | { kind: "unavailable"; httpStatus: number | null }
  /** The sandbox was asked about a number that could be somebody's: refused here, never sent. */
  | { kind: "not_staging" }
  | { kind: "disabled" };

export interface ClientDeps {
  now?: () => Date;
  fetchImpl?: typeof fetch;
  /** Waits for a call's slot; a test passes its own. */
  sleep?: (ms: number) => Promise<void>;
  /** Which of USCIS's systems to ask. The server's own (USCIS_ENV) unless the caller names one. */
  env?: UscisEnv;
  /** Who asks, for the admin's list of sandbox calls. */
  source?: CallSource;
}

/** The sandbox's calls are kept for the admin's list (callLog.ts); production's are passed through and never are. */
function watched(env: UscisEnv, f: typeof fetch, source: CallSource): typeof fetch {
  if (env !== "sandbox") return f;
  return async (input, init) => {
    const at = Date.now();
    let response: Response | null = null;
    try {
      response = await f(input, init);
      return response;
    } finally {
      await logSandboxCall(describeCall({ at, source, url: String(input), init: init ?? {}, response, ms: Date.now() - at }));
    }
  };
}

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Wait for this call's slot. False when the queue is over a second deep. */
async function awaitTpsSlot(env: UscisEnv, now: Date, deps: ClientDeps): Promise<boolean> {
  const wait = reserveTpsSlot(env, now);
  if (wait === null) return false;
  if (wait > 0) await (deps.sleep ?? realSleep)(wait);
  return true;
}

/**
 * One receipt, one answer. Order of guards, cheapest first: configured at
 * all; the call's TPS slot; the shared daily budget (a write); then the
 * token; then USCIS.
 */
export async function fetchCaseStatus(receipt: string, deps: ClientDeps = {}): Promise<CaseStatusResult> {
  const env = deps.env ?? uscisEnv();
  if (!env || !credentials(env)) return { kind: "disabled" };
  if (env === "sandbox" && !isStagingReceipt(receipt)) return { kind: "not_staging" };
  const now = deps.now ? deps.now() : new Date();
  const f = watched(env, deps.fetchImpl ?? fetch, deps.source ?? "server");

  if (!(await awaitTpsSlot(env, now, deps))) return { kind: "rate_limited", where: "local" };
  if (!(await underUscisDailyBudget(now, ENVS[env].dailyCap, env))) return { kind: "budget" };

  let token: string;
  try {
    token = await accessToken(env, now, f);
  } catch (e) {
    // Only a refusal from USCIS is "unauthorized"; a timeout or a dropped
    // connection while fetching the token is USCIS being unavailable.
    if (!(e instanceof UscisAuthError)) return { kind: "unavailable", httpStatus: null };
    reportOnce("unauthorized", `the token endpoint refused our credentials (${env})`);
    return { kind: "unauthorized" };
  }

  let res: Response;
  try {
    res = await f(`${ENVS[env].caseStatusBase}/${encodeURIComponent(receipt)}`, {
      headers: apiHeaders(token),
      signal: AbortSignal.timeout(USCIS_TIMEOUT_MS),
    });
  } catch {
    return { kind: "unavailable", httpStatus: null };
  }

  if (res.status === 200) {
    const json = (await res.json().catch(() => null)) as { case_status?: RawCaseStatus } | null;
    const status = json?.case_status ? normaliseCaseStatus(json.case_status, receipt) : null;
    if (!status) {
      // The field names only: the body can carry a person's case.
      reportOnce("unreadableAnswer", `a 200 without a readable case status (${env}), fields: ${Object.keys(json ?? {}).join(", ") || "none"}`);
      return { kind: "unavailable", httpStatus: 200 };
    }
    return { kind: "ok", status, raw: json };
  }
  if (res.status === 404) return { kind: "not_found" };
  if (res.status === 422) return { kind: "invalid" };
  if (res.status === 401 || res.status === 403) {
    // A stale token is the common cause; drop it so the next call refreshes.
    cached.delete(env);
    reportOnce("unauthorized", `case status answered ${res.status} (${env})`);
    return { kind: "unauthorized" };
  }
  if (res.status === 429) return { kind: "rate_limited", where: "uscis" };
  return { kind: "unavailable", httpStatus: res.status };
}

/**
 * The undocumented endpoint. Returns whatever JSON it serves, or a refusal
 * kind, so its shape can be learned the day the keys arrive. Charged to the
 * same budget: USCIS counts every call.
 */
export async function fetchProcessingTimesRaw(
  path = "/",
  deps: ClientDeps = {},
): Promise<{ kind: "ok"; raw: unknown } | Exclude<CaseStatusResult, { kind: "ok" }>> {
  const env = deps.env ?? uscisEnv();
  if (!env || !credentials(env)) return { kind: "disabled" };
  const now = deps.now ? deps.now() : new Date();
  const f = watched(env, deps.fetchImpl ?? fetch, deps.source ?? "server");
  if (!(await awaitTpsSlot(env, now, deps))) return { kind: "rate_limited", where: "local" };
  if (!(await underUscisDailyBudget(now, ENVS[env].dailyCap, env))) return { kind: "budget" };
  let token: string;
  try {
    token = await accessToken(env, now, f);
  } catch (e) {
    // Only a refusal from USCIS is "unauthorized"; a timeout or a dropped
    // connection while fetching the token is USCIS being unavailable.
    if (!(e instanceof UscisAuthError)) return { kind: "unavailable", httpStatus: null };
    reportOnce("unauthorized", `the token endpoint refused our credentials (${env})`);
    return { kind: "unauthorized" };
  }
  let res: Response;
  try {
    res = await f(`${ENVS[env].processingTimesBase}${path}`, {
      headers: apiHeaders(token),
      signal: AbortSignal.timeout(USCIS_TIMEOUT_MS),
    });
  } catch {
    return { kind: "unavailable", httpStatus: null };
  }
  if (res.status === 200) return { kind: "ok", raw: await res.json().catch(() => null) };
  if (res.status === 404) return { kind: "not_found" };
  if (res.status === 401 || res.status === 403) {
    cached.delete(env);
    return { kind: "unauthorized" };
  }
  if (res.status === 429) return { kind: "rate_limited", where: "uscis" };
  return { kind: "unavailable", httpStatus: res.status };
}

/** Exposed for the page and the handoff: the caps this client enforces. */
export function uscisLimits(env: UscisEnv): { tps: number; dailyCap: number } {
  return { tps: ENVS[env].tps, dailyCap: ENVS[env].dailyCap };
}
