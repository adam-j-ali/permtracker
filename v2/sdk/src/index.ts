/**
 * The PERM Tracker API from TypeScript or JavaScript (Node 18+, Deno, Bun):
 * a thin client over https://permtracker.app/v1. Call it from your server: a
 * browser on another site can't call the API with a key.
 *
 *   import { PermTracker } from "permtracker";
 *   const pt = new PermTracker({ apiKey: process.env.PERMTRACKER_API_KEY });
 *   const { data } = await pt.case("G-100-26045-123456");
 *
 * Every method returns `{ data, meta, usage }`: the answer, where it came from
 * and when, and what the call left of the plan. A refusal throws
 * `PermTrackerError` with the API's own code and message, and `retryAfter`
 * when waiting fixes it.
 *
 * `verifyWebhook` checks a webhook delivery's signature (Standard Webhooks:
 * HMAC-SHA256 over "id.timestamp.body", keyed by the whsec_ secret).
 *
 * No dependencies. Keys go in the Authorization header, never the address.
 */

export const DEFAULT_BASE_URL = "https://permtracker.app/v1";
export const VERSION = "0.13.0";

/** The calculations that describe one person: sent by POST, so what they take is never in an address. */
const POSTED_DATES = ["/dates/cspa_age", "/dates/asylum_clock", "/dates/unlawful_presence", "/dates/job_change"];

/** What `health()` answers. */
export interface Health {
  status: "ok";
  /** The API description's version, e.g. 1.1.0. */
  version: string;
  docs: string;
  openapi: string;
}

export interface PermTrackerOptions {
  /** A pt_live_ key from Settings, under API keys (pt_test_ for the sandbox). Only `lookupEmployer` works without one. */
  apiKey?: string;
  baseUrl?: string;
  /** Milliseconds before a call is abandoned. Default 20,000. */
  timeoutMs?: number;
  fetch?: typeof fetch;
}

/** Where an answer came from and when it was true. */
export interface Meta {
  source: string;
  asOf: string | null;
  url?: string;
  [extra: string]: unknown;
}

/** What this call left of the plan, from the response's headers. */
export interface Usage {
  perMinute: number | null;
  remainingThisMinute: number | null;
  today: number | null;
  perDay: number | null;
  month: number | null;
  perMonth: number | null;
}

export interface Answer<T> {
  data: T;
  meta: Meta;
  usage: Usage;
}

export class PermTrackerError extends Error {
  readonly status: number;
  readonly code: string;
  /** Seconds to wait, when waiting fixes it (a rate limit, a check that failed). */
  readonly retryAfter: number | null;
  /** The page on permtracker.app that answers what the API couldn't, when there is one. */
  readonly url: string | null;
  constructor(status: number, code: string, message: string, retryAfter: number | null, url: string | null) {
    super(message);
    this.name = "PermTrackerError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
    this.url = url;
  }
}

/** A case as the API returns it. Fields beyond these depend on the program. */
export interface CaseRecord {
  caseNumber: string;
  program: "perm" | "pwd" | "lca" | "seasonal";
  programName: string;
  status: string | null;
  isFinal: boolean;
  filingDate: string | null;
  employer: string | null;
  jobTitle: string | null;
  /** The day we last read this case's status at DOL, Eastern time, YYYY-MM-DD. */
  statusCheckedOn: string | null;
  /** DOL's published decision, once its quarterly file carries the case. */
  decision: Record<string, unknown> | null;
  [field: string]: unknown;
}

/**
 * An estimate. `kind` says which fields carry meaning: "date" an estimated
 * day and its range; "no-date" why there's none (an RFI past its window, an
 * appeal) with how long the case has waited; "decided" DOL's decision; "none"
 * a case we don't hold.
 */
export interface Estimate {
  kind: "date" | "no-date" | "none" | "decided";
  status?: string;
  filingDate?: string | null;
  estimatedDate?: string;
  earliest?: string | null;
  latest?: string | null;
  /** "date": how near the day is ("Expected soon", "Could come any day now", "Later than expected"); null while it's far off. */
  howNear?: string | null;
  /** "decided": DOL's decision day, YYYY-MM-DD. */
  decisionDate?: string | null;
  /** "no-date": how long the case has waited, in days. */
  waitedDays?: number | null;
  /** Cases in DOL's line ahead of this one. */
  pendingCasesAhead?: number | null;
  model?: string;
  basis?: string;
  caveats?: string[];
  note?: string;
  [field: string]: unknown;
}

/** The kinds of filing the finder reads: PERM cases, wage requests, H-1B LCAs, or H-2A, H-2B and CW-1. */
export type FilingProgram = "perm" | "pwd" | "lca" | "seasonal";

/** One case `findCases` lists. */
export interface FoundCase {
  caseNumber: string;
  status: string;
  /** True once DOL has decided it. */
  isFinal: boolean;
  employer: string;
  jobTitle: string;
  /** The day it was filed, YYYY-MM-DD. */
  filedOn: string | null;
  decisionDate: string | null;
  worksiteState: string | null;
  /** On a decided PERM case, the wage request it names. */
  wageRequest: string | null;
  /** The law firm or agent DOL's file names, once the case is decided. */
  lawFirm: string | null;
  /** The case's page on permtracker.app. */
  url: string;
}

/** What `findCases` answers: the days read, the cases that fit, and close names when no employer did. */
export interface FoundCases {
  program: FilingProgram;
  /**
   * How it was read. "window": every case filed in the days read, an employer matched by any word of its name.
   * "index": the case search's index for the employer (the start of its name) or the law firm, over any dates.
   */
  readBy: "window" | "index";
  /** The days read, or null when an index answered with no dates given. `assumed` is the newest three months. */
  window: { from: string; to: string; assumed: boolean } | null;
  /** The one day read, when it was one day. */
  filed?: string;
  /** What DOL's record holds for the days read, whatever was asked. Null with no dates. */
  period: { filed: number; decided: number; waiting: number } | null;
  /** The same as `period`, for one day. */
  day?: { filed: number; decided: number; waiting: number };
  /** In a "window" read with an employer given: cases its name fits, before `job` narrows them. */
  matchedEmployer: number | null;
  /** Cases that fit everything asked. `cases` holds the first 50. */
  matched: number;
  cases: FoundCase[];
  truncated: boolean;
  /** With no employer fitting in a month or less: the employers that filed in those days under a close spelling. */
  closeNames: Array<{ employer: string; cases: number }>;
  /** The firm a `firm` ask's words named, with the other firms they could mean. */
  lawFirm: { name: string; alternatives: string[] } | null;
  /** A `firm` was given and names no firm we hold. */
  lawFirmUnknown: boolean;
  /** A `firm` was asked for: DOL names it only at the decision, so no pending case is listed. */
  decidedOnly: boolean;
  /** With `firm`: the newest decision in DOL's published files. A case decided after it has no firm named yet. */
  lawFirmsThrough?: string | null;
  /** A read stopped at its limit, so a case can be missing from this answer. */
  dayListCapped: boolean;
  [field: string]: unknown;
}

export interface SearchHit {
  slug: string;
  name: string;
  [field: string]: unknown;
}

export interface Me {
  key: { id: string; sandbox: boolean; scopes: string[]; expiresAt: string | null };
  /** The plan that applies now: Plus for every account while the paywall is off. */
  plan: {
    id: string;
    name: string;
    perMinute: number;
    perDay: number;
    perMonth: number;
    keys: number;
    sandboxKeys: number;
    exportRows: number;
    /** Export rows the account may take in a UTC day, all exports together. Older servers leave it out. */
    exportRowsPerDay?: number;
    liveLookupsPerDay: number;
    /** USCIS receipt numbers the account may look up in a UTC day. Left out while the server doesn't offer it. */
    receiptLookupsPerDay?: number;
    webhookEndpoints: number;
    webhookWatches: number;
  };
  /** The account's own plan, which decides once the paywall is on. */
  accountPlan: { id: string; name: string };
  paywall: { enforced: boolean; note: string };
  usage: {
    today: number;
    thisMonth: number;
    remainingToday: number;
    remainingThisMonth: number;
    liveLookupsToday: number;
    liveLookupsRemainingToday: number;
    /** Export rows taken today, and what's left; null when the server couldn't count. Older servers leave them out. */
    exportRowsToday?: number | null;
    exportRowsRemainingToday?: number | null;
    /** Receipt lookups used today, and what's left; null when the server couldn't count, left out while it isn't offered. */
    receiptLookupsToday?: number | null;
    receiptLookupsRemainingToday?: number | null;
    dayResetsInSeconds: number;
    monthResetsInSeconds: number;
  };
}

/** What can be exported: the case search, or an entity search. */
export type ExportKind = "cases" | "employers" | "law-firms" | "occupations";

export interface ExportPage {
  kind: ExportKind;
  rows: Record<string, unknown>[];
  count: number;
  /** The most rows the plan's export returns. */
  cap: number;
  /** True when more matched than the cap. */
  truncated: boolean;
  note?: string;
}

export interface CsvExport {
  csv: string;
  rows: number | null;
  cap: number | null;
  truncated: boolean;
  usage: Usage;
}

export const WEBHOOK_EVENTS = [
  "case.status_changed",
  "employer.moved",
  "bulletin.published",
  "queue.moved",
  "processing_times.updated",
  "receipt.status_changed",
  "receipt_block.updated",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

/** Several cases asked for at once: one entry a number, in the order sent. */
export interface CaseBatch {
  cases: {
    /** The number as sent. */
    asked: string;
    /** The case number it was read as; null when it isn't one. */
    caseNumber: string | null;
    case: CaseRecord | null;
    /** The day this case's data is true for. */
    asOf: string | null;
    url: string | null;
    /** Why this number has no case: bad_request, not_found or unavailable (try that one again). */
    error: { code: string; message: string } | null;
    /** A number sent twice: the place in this list, from 0, of the entry that answers it. */
    repeatOf: number | null;
  }[];
  /** Calls this request used. */
  counted: number;
}

/** The last status PERM Tracker saw for one USCIS receipt number. The number itself isn't repeated. */
export interface ReceiptStatus {
  /** False when the number hasn't been checked, which says nothing about whether the case exists. */
  checked: boolean;
  form: string | null;
  /** USCIS's own words. */
  status: string | null;
  group: string | null;
  checkedOn: string | null;
  /** The day USCIS gives for the status, when known. */
  statusSince: string | null;
  /** The day PERM Tracker first saw the status. */
  firstSeenOn: string | null;
  receivedMonth: string | null;
  /** What the answer is, in a sentence. Show it with the status. */
  note: string;
  /** USCIS's own case status page, the authority. */
  uscisUrl: string;
  unreadable: string[];
}

/** receipt.status_changed's data: a receipt the account's confirmed receipt alerts watch moved. No email address. */
export interface ReceiptStatusChangedData {
  receipt: string;
  form: string | null;
  /** USCIS's words before and now. */
  from: string;
  to: string;
  group: "approved" | "denied" | "withdrawn" | "closed" | "revoked" | "rfe" | "waiting" | "rejected" | "decided" | "other";
  isFinal: boolean;
  /** The Eastern day we saw it, YYYY-MM-DD. */
  observedOn: string;
  url: string;
  [field: string]: unknown;
}

/** receipt_block.updated's data: a block the account follows has news. No email address. */
export interface ReceiptBlockUpdatedData {
  block: string;
  /** The form followed, or null for every form's cases. */
  form: string | null;
  news: Array<"every_checked" | "approved_past_25" | "approved_past_50" | "approved_past_75" | "weekly_summary">;
  /** The news in a few words, and in plain sentences. */
  headline: string;
  lines: string[];
  counts: { total: number; approved: number; denied: number; rfe: number; waiting: number } | null;
  observedOn: string;
  url: string;
  [field: string]: unknown;
}

/** A delivery's body, once `verifyWebhook` has passed it. */
export interface WebhookDelivery<Data = Record<string, unknown>> {
  type: WebhookEvent;
  /** The body's version: 2 now. A change to an event's fields raises it. */
  version: number;
  timestamp: string;
  data: Data;
}

export interface WebhookEndpoint {
  id: string;
  url: string;
  events: WebhookEvent[];
  secretHint: string;
  /** When the secret a rotation replaced stops signing (epoch milliseconds), or null. */
  previousSecretUntil: number | null;
  /** Epoch milliseconds, as the API sends it (Me.key.expiresAt is an ISO time). */
  pausedAt: number | null;
  [field: string]: unknown;
}

/** One delivery in an endpoint's log. Times are epoch milliseconds. The event's body is never listed. */
export interface WebhookDeliveryRecord {
  id: string;
  /** The event, or "ping" for a test event. */
  type: WebhookEvent | "ping";
  /** held: its endpoint is paused, and it's sent when you resume it. */
  status: "pending" | "delivered" | "failed" | "held";
  attempts: number;
  /** What your server last answered. */
  lastStatusCode: number | null;
  lastError: string | null;
  createdAt: number;
  deliveredAt: number | null;
  /** Null unless it's pending. */
  nextAttemptAt: number | null;
}

/** A delivery just queued by a test event or a resend. Its result is in the endpoint's deliveries. */
export interface QueuedDelivery {
  id: string;
  status: "pending" | "held";
}

export interface WebhookWatch {
  id: string;
  kind: "case" | "employer";
  target: string;
  [field: string]: unknown;
}

/**
 * A USCIS receipt alert: an email to the account's own address when USCIS changes the receipt's status, and, once on,
 * receipt.status_changed to the account's endpoints that ask for it.
 */
export interface ReceiptAlert {
  /** Name it to `unwatch` without putting the receipt number in an address. */
  id: string;
  receipt: string;
  /** on: confirmed. pending: waiting for the click in the confirmation email. */
  state: "on" | "pending";
  status: string | null;
  checkedAt: number | null;
  notFound: boolean;
  [field: string]: unknown;
}

/**
 * A receipt block follow: an email to the account's own address when the block's cases move, and, once on,
 * receipt_block.updated to the account's endpoints that ask for it.
 */
export interface BlockFollow {
  id: string;
  block: string;
  /** One form's cases, or null for every form's. */
  form: string | null;
  state: "on" | "pending";
  [field: string]: unknown;
}

/** The watches list: webhook endpoints and watches, and the account's receipt alerts and block follows. */
export interface WatchList {
  endpoints: WebhookEndpoint[];
  watches: WebhookWatch[];
  events: string[];
  /** Null when the account has no confirmed address (alertsNote says why). */
  receipts: ReceiptAlert[] | null;
  blocks: BlockFollow[] | null;
  alertsNote?: string;
}

/** What asking for a receipt alert or a block follow answers. */
export interface AlertAsked {
  id: string | null;
  kind: "receipt" | "block";
  state: "on" | "pending";
  already: boolean;
  delivery: "email";
  message: string;
  [field: string]: unknown;
}

/** What `watch` takes: a case, an employer, a USCIS receipt, or a receipt block (one form's cases with `form`). */
export type WatchTarget = { caseNumber: string } | { employer: string } | { receipt: string } | { block: string; form?: string };

type Query = Record<string, string | number | undefined>;

interface RequestOptions {
  method?: "GET" | "POST" | "DELETE";
  query?: Query;
  body?: unknown;
  needsKey?: boolean;
}

const CASE_RE = /^[A-Z]{1,2}(-[A-Z])?-\d{3}-\d{5}-\d{6}$/;

function num(h: Headers, name: string, part: 0 | 1 = 0): number | null {
  const raw = h.get(name);
  if (!raw) return null;
  const v = Number(raw.split("/")[part]);
  return Number.isFinite(v) ? v : null;
}

export function usageFrom(h: Headers): Usage {
  return {
    perMinute: num(h, "RateLimit-Limit"),
    remainingThisMinute: num(h, "RateLimit-Remaining"),
    today: num(h, "X-Calls-Today", 0),
    perDay: num(h, "X-Calls-Today", 1),
    month: num(h, "X-Calls-Month", 0),
    perMonth: num(h, "X-Calls-Month", 1),
  };
}

export class PermTracker {
  private readonly key: string | undefined;
  private readonly base: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: PermTrackerOptions = {}) {
    this.key = options.apiKey?.trim() || undefined;
    // Trailing slashes come off by loop: /\/+$/ backtracks across a long run
    // of slashes followed by anything else (CodeQL js/polynomial-redos).
    let base = options.baseUrl ?? DEFAULT_BASE_URL;
    while (base.endsWith("/")) base = base.slice(0, -1);
    this.base = base;
    this.timeoutMs = options.timeoutMs ?? 20_000;
    if (!options.fetch && typeof globalThis.fetch !== "function") {
      throw new Error("No fetch here: pass one in the options, or use Node 18 or later.");
    }
    // Called as this.fetchImpl(...), the global fetch would get the client as `this`, which browsers and
    // Cloudflare Workers refuse ("Illegal invocation"), so it's wrapped to keep its own receiver.
    this.fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  /** GET a /v1 path. Exposed for endpoints this version doesn't wrap yet. */
  async get<T>(path: string, query: Query = {}, needsKey = true): Promise<Answer<T>> {
    return this.request<T>(path, { query, needsKey });
  }

  private async send(path: string, opts: RequestOptions, accept: string): Promise<Response> {
    if ((opts.needsKey ?? true) && !this.key) {
      throw new PermTrackerError(401, "missing_key", "This call needs an API key. Make one free at permtracker.app, in Settings, under API keys.", null, null);
    }
    const url = new URL(this.base + path);
    for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    const headers: Record<string, string> = { Accept: accept, "User-Agent": `permtracker-js/${VERSION}` };
    if (this.key) headers.Authorization = `Bearer ${this.key}`;
    const init: RequestInit = { method: opts.method ?? "GET", headers };
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(opts.body);
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      return await this.fetchImpl(url, { ...init, signal: ctrl.signal });
    } catch (err) {
      const timedOut = ctrl.signal.aborted;
      throw new PermTrackerError(0, timedOut ? "timeout" : "network_error",
        timedOut ? `No answer within ${Math.round(this.timeoutMs / 1000)} seconds.` : `Couldn't reach ${url.host}: ${(err as Error).message}`, null, null);
    } finally {
      clearTimeout(timer);
    }
  }

  private static async refusal(res: Response): Promise<PermTrackerError> {
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    const e = (body as { error?: { code?: string; message?: string; retryAfter?: number; url?: string } } | null)?.error;
    const retry = e?.retryAfter ?? num(res.headers, "Retry-After");
    return new PermTrackerError(res.status, e?.code ?? `http_${res.status}`, e?.message ?? `The API answered ${res.status}.`, retry ?? null, e?.url ?? null);
  }

  /** Any /v1 call that answers JSON: GET, POST with a JSON body, or DELETE. */
  async request<T>(path: string, opts: RequestOptions = {}): Promise<Answer<T>> {
    const res = await this.send(path, opts, "application/json");
    if (!res.ok) throw await PermTracker.refusal(res);
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    const b = body as { data?: T; meta?: Meta } | null;
    if (!b || !("data" in b)) throw new PermTrackerError(res.status, "bad_response", "The API's answer wasn't the expected JSON.", null, null);
    return { data: b.data as T, meta: (b.meta ?? { source: "", asOf: null }) as Meta, usage: usageFrom(res.headers) };
  }

  /**
   * One case by number: PERM, prevailing wage, H-1B LCA, or H-2A, H-2B and
   * CW-1. With `live: true`, a number our records don't hold yet is asked of
   * DOL now (needs the live_lookup scope; the plan sets how many a day).
   */
  case(caseNumber: string, options: { live?: boolean } = {}): Promise<Answer<CaseRecord>> {
    const n = caseNumber.trim().toUpperCase();
    if (!CASE_RE.test(n)) {
      return Promise.reject(new PermTrackerError(400, "bad_case_number", `"${caseNumber}" isn't a DOL case number (like G-100-26045-123456).`, null, null));
    }
    return this.get(`/cases/${encodeURIComponent(n)}`, options.live ? { live: 1 } : {});
  }

  /**
   * Up to 25 DOL cases in one request, any mix of programs: one entry a number, in the order sent, each the case or
   * its own `error`. A number sent twice is answered once (`repeatOf`). Each different number counts as one call
   * against the day and the month. DOL is never asked live.
   */
  cases(caseNumbers: readonly string[]): Promise<Answer<CaseBatch>> {
    return this.request("/cases/batch", { method: "POST", body: { caseNumbers } });
  }

  /** When a pending PERM case is likely to be decided: by case number, or by filing date. */
  estimate(by: { case: string } | { filed: string }): Promise<Answer<Estimate>> {
    return this.get("/estimate", "case" in by ? { case: by.case } : { filed: by.filed });
  }

  /**
   * A case without its number, from what you know about it: any of `employer`, `job` (words of the job title)
   * and `firm` (the law firm), with one filing day (`filed`), a range (`from`, `to`) or no date. One of them is
   * enough. `program` is "perm" unless given. A firm finds decided cases only, and a range longer than three
   * months needs an employer or a firm. With no employer fitting in a month or less, the answer's `closeNames`
   * are the employers that filed in those days under a close spelling.
   */
  findCases(by: { employer?: string; job?: string; firm?: string; filed?: string; from?: string; to?: string; program?: FilingProgram }): Promise<Answer<FoundCases>> {
    return this.get("/cases", { employer: by.employer, job: by.job, firm: by.firm, filed: by.filed, from: by.from, to: by.to, program: by.program });
  }

  queue(): Promise<Answer<Record<string, unknown>>> {
    return this.get("/queue");
  }

  /** A visa bulletin's charts; the newest when `month` (YYYY-MM) is left out. */
  visaBulletin(month?: string): Promise<Answer<Record<string, unknown>>> {
    return this.get("/visa-bulletin", { month });
  }

  /** CBP's waits at the land crossings; with a crossing, every lane, the usual wait today and the crossings nearby. */
  borderWaits(crossing?: string): Promise<Answer<Record<string, unknown>>> {
    return this.get("/border-waits", { crossing });
  }

  /** CBP's passport control waits: every airport, or one with its usual wait by arrival hour, on one weekday if asked. */
  airportWaits(by: { airport?: string; weekday?: string } = {}): Promise<Answer<Record<string, unknown>>> {
    return this.get("/airport-waits", { airport: by.airport, weekday: by.weekday });
  }

  /** Where the diversity visa, refugee admissions and humanitarian parole programs stand, or one in full. */
  programs(program?: string): Promise<Answer<Record<string, unknown>>> {
    return this.get("/programs", { program });
  }

  /** What usually came next in other people's USCIS accounts after a code, on a form. */
  accountNextCodes(by: { form?: string; code?: string } = {}): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/next-codes", { form: by.form, code: by.code });
  }

  /** How often USCIS account updates come and what came next, for one form, office, center, category, country or code (office may add category). */
  accountUpdates(by: { form?: string; office?: string; center?: string; category?: string; country?: string; code?: string } = {}): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/account-updates", { form: by.form, office: by.office, center: by.center, category: by.category, country: by.country, code: by.code });
  }

  /** Which visa bulletin chart USCIS accepts I-485 filings by, employment and family, for each month its notice states. */
  uscisCharts(): Promise<Answer<Record<string, unknown>>> {
    return this.get("/visa-bulletin/uscis-charts");
  }

  employers(q: string, limit?: number): Promise<Answer<SearchHit[]>> {
    return this.get("/employers", { q, limit });
  }

  /** With time ("3" months, "2026-11", "2026-07-01..2026-09-30" or "all"), the answer adds period, by whole months. */
  employer(slug: string, time?: string): Promise<Answer<Record<string, unknown>>> {
    return this.get(`/employers/${encodeURIComponent(slug)}`, { time });
  }

  lawFirms(q: string, limit?: number): Promise<Answer<SearchHit[]>> {
    return this.get("/law-firms", { q, limit });
  }

  lawFirm(slug: string): Promise<Answer<Record<string, unknown>>> {
    return this.get(`/law-firms/${encodeURIComponent(slug)}`);
  }

  occupations(q: string, limit?: number): Promise<Answer<SearchHit[]>> {
    return this.get("/occupations", { q, limit });
  }

  occupation(slug: string): Promise<Answer<Record<string, unknown>>> {
    return this.get(`/occupations/${encodeURIComponent(slug)}`);
  }

  /** PERM decisions by worksite city, industry, country of citizenship or state, the busiest first, narrowed by words in the name. */
  groups(kind: "city" | "industry" | "country" | "state", q?: string, limit?: number): Promise<Answer<Record<string, unknown>>> {
    return this.get(`/groups/${kind}`, { q, limit });
  }

  /** One city's, industry's, country's or state's PERM record, by the slug groups returns. */
  group(kind: "city" | "industry" | "country" | "state", slug: string): Promise<Answer<Record<string, unknown>>> {
    return this.get(`/groups/${kind}/${encodeURIComponent(slug)}`);
  }

  /** The employer page a printed name belongs to. No key needed. */
  lookupEmployer(name: string): Promise<Answer<Record<string, unknown>>> {
    return this.get("/lookup/employer", { name }, false);
  }

  /**
   * A job title's SOC codes, with each code's share of the title's filings; or, for a code
   * (15-1252, 15-1252.00 or 151252), its title, description, core tasks, the titles filed under it
   * and its PERM approval rate and median wage. No key needed.
   */
  lookupSoc(q: string): Promise<Answer<Record<string, unknown>>> {
    return this.get("/lookup/soc", { q }, false);
  }

  /**
   * The PERM Tracker page, and its section, that answers a question in plain words. Leave out names and case numbers.
   * No key needed.
   */
  lookupAnswer(q: string): Promise<Answer<Record<string, unknown>>> {
    return this.get("/lookup/answer", { q }, false);
  }

  /** Which USCIS form to file, one question at a time: "goal" to start, then the step of the option that's theirs. No key needed. */
  uscisForm(step = "goal"): Promise<Answer<Record<string, unknown>>> {
    return this.get("/lookup/form", { step }, false);
  }

  /**
   * One USCIS form's approval shares in every IOE receipt block (IOE and five digits) that PERM Tracker's sample
   * counts, each with a 95% margin. I-485 unless `form` says. `near` (a block) keeps the 10 blocks either side of it.
   * Counts and shares only: never a receipt number.
   */
  receiptBlocks(form?: string, near?: string): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/receipt-blocks", { form, near });
  }

  /**
   * One receipt block, of IOE (IOE09366) or service center numbers (EAC359021, SRC25304): the estimate's shares where it covers the
   * block, every case checked there by status, the employment-based I-485s, the blocks either side and the newest
   * moves, as counts. A center's lockbox block has the estimate once the sample's random draw reaches it; before that,
   * counts, and `countsNote` says so.
   */
  receiptBlock(block: string): Promise<Answer<Record<string, unknown>>> {
    return this.get(`/uscis/receipt-blocks/${encodeURIComponent(block.trim().toUpperCase())}`);
  }

  /**
   * The last status PERM Tracker saw for one USCIS receipt number, for your own case or one whose owner asked you to
   * check it. The number goes in the request's body, never the address. Counts against its own daily limit too.
   */
  receiptStatus(receipt: string): Promise<Answer<ReceiptStatus>> {
    return this.request("/uscis/receipt-status", { method: "POST", body: { receipt } });
  }

  /** How long each USCIS step takes, from the receipts the sample watched move: every form unless `form`, every office unless `office`. */
  stepTimes(by: { form?: string; office?: string } = {}): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/step-times", { form: by.form, office: by.office });
  }

  /** USCIS's posted processing times: every form unless `form`, every office unless `office` (with one, each time's history). */
  processingTimes(by: { form?: string; office?: string; visa?: string; zip?: string; state?: string } = {}): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/processing-times", { form: by.form, office: by.office, visa: by.visa, zip: by.zip, state: by.state });
  }

  /** The N-400 at each field office, or one; with a filing month (YYYY-MM), when everyone who filed then is likely decided. */
  n400Offices(by: { office?: string; filed?: string } = {}): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/n400", { office: by.office, filed: by.filed });
  }

  /** What employers offered in certified H-1B LCAs for one SOC code, in one state or fiscal year if asked. */
  lcaWages(soc: string, by: { state?: string; fiscalYear?: number; employer?: string } = {}): Promise<Answer<Record<string, unknown>>> {
    return this.get("/wages/lca", { soc, state: by.state, fiscalYear: by.fiscalYear, employer: by.employer });
  }

  /** DOL's four prevailing wage levels for one SOC code in each wage area of a state, or in one `area`. */
  wageLevels(soc: string, state: string, area?: string): Promise<Answer<Record<string, unknown>>> {
    return this.get("/wages/levels", { soc, state, area });
  }

  /** One busy form's approvals and denials this month by day, its pace, and the filing months being approved. I-485 unless `form` says. */
  monthSoFar(form?: string): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/month-so-far", { form });
  }

  /**
   * A form's approvals and denials over `time` ("3" months, "2026-11", "2026-12-01..2026-12-15" or "all"; the last three
   * months if left out): the count on each day and USCIS's own monthly report, never to be added together.
   */
  decisions(form?: string, time?: string): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/decisions", { form, time });
  }

  /** USCIS's I-130 counts: where the waiting petitions are held, by quarter end, and each office's newest quarter. */
  i130Figures(): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/i130");
  }

  /** Asylum at USCIS (Form I-589): each asylum office's counts to December 2024, and the waits people shared, as totals. */
  asylumFigures(): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/asylum");
  }

  /** Premium processing's clock, fee and what starts it, with how often USCIS met it in our sample: every form unless `form`. */
  premium(form?: string): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/premium", { form });
  }

  /**
   * The day six years of H-1B status end and the last day to file the PERM, from your dates: `start` (the first day in
   * H-1B, or earlier L-1, status), days abroad to add back, and a PERM filing day to check against the 365 days.
   */
  h1bLimit(start: string, options: { daysOutside?: number; permFiled?: string } = {}): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/h1b-limit", { start, daysOutside: options.daysOutside, permFiled: options.permFiled });
  }

  /**
   * A filing date or deadline from your own dates, by the site's calculator rules: "perm_filing", "pwd_validity",
   * "perm_audit", "uscis_rfe", "cap_gap", "i751_window", "green_card_renewal", "citizenship_early_filing", "citizenship_trips",
   * "work_permit_extension", "annual_asylum_fee", "asylum_clock", "unlawful_presence", "job_change" or "cspa_age". `dates` takes that calculation's parameters, such as
   * { determined: "2026-03-10" }. asylum_clock, unlawful_presence, job_change and cspa_age describe one person, so theirs go in a
   * POST's body, never the address.
   * A calculated estimate, not legal advice.
   */
  calculateDate(calculation: string, dates: Record<string, string | number | undefined> = {}): Promise<Answer<Record<string, unknown>>> {
    const path = `/dates/${encodeURIComponent(calculation)}`;
    if (POSTED_DATES.includes(path)) {
      const body = Object.fromEntries(Object.entries(dates).flatMap(([name, value]) => (value === undefined || value === "" ? [] : [[name, String(value)]])));
      return this.request(path, { method: "POST", body });
    }
    return this.get(path, dates);
  }

  /** How often USCIS sent a request for evidence on an I-129, by visa and fiscal year; one visa's months too with `visa`, like h1b. */
  rfeRates(visa?: string, time?: string): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/rfe-rates", { visa, time });
  }

  /** USCIS's quarterly figures, one family: daca_active, daca_requests, tps, u_visa, t_visa, vawa, sij, sij_timing, waivers, eb5_i526 or eb5_i526e. */
  quarterlyFigures(family: string): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/figures", { family });
  }

  /** One USCIS form's approval shares by the month USCIS received the cases, newest first. I-485 unless `form` says. */
  receiptMonths(form?: string): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/receipt-months", { form });
  }

  /** USCIS's own I-140 figures: the newest quarter, eight quarters by category, processing times, petitions awaiting a visa. */
  i140Figures(): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/i140");
  }

  /** USCIS's own I-485 figures: the newest quarter by office, the employment-based inventory, processing times. */
  i485Figures(): Promise<Answer<Record<string, unknown>>> {
    return this.get("/uscis/i485");
  }

  /** Every consulate's immigrant visa interview line, and the visas it issued in the newest 12 months. */
  consulates(): Promise<Answer<Record<string, unknown>>> {
    return this.get("/consulates");
  }

  /** One consulate by its slug: its line over time and its issuances each month. */
  consulate(slug: string): Promise<Answer<Record<string, unknown>>> {
    return this.get(`/consulates/${encodeURIComponent(slug)}`);
  }

  /** Every immigration court with cases: the backlog, the newest year's decisions and the median wait. */
  courts(): Promise<Answer<Record<string, unknown>>> {
    return this.get("/courts");
  }

  /** One immigration court by its slug, beside every court's figures. */
  court(slug: string): Promise<Answer<Record<string, unknown>>> {
    return this.get(`/courts/${encodeURIComponent(slug)}`);
  }

  /** The immigration judges, or one court's with `court` (its slug). */
  judges(by: { court?: string } = {}): Promise<Answer<Record<string, unknown>>> {
    return this.get("/judges", { court: by.court });
  }

  /** One immigration judge by their slug. */
  judge(slug: string): Promise<Answer<Record<string, unknown>>> {
    return this.get(`/judges/${encodeURIComponent(slug)}`);
  }

  /**
   * The timelines people reported, for everyone or for one USCIS office (three letters) or consulate (its slug).
   * An office's figures are employment-based; `basis: "family"` gives its family-based cases instead. Self-reported.
   * `step` with `time` ("3" months, "2026-10", "2026-07-01..2026-09-30" or "all") adds `timeFrame`, that step over that
   * time, by the day it `finished` (the default) or `started`.
   * `view: "places"` gives `places`: one `step` at every place, or every step at one office, `center` or consulate.
   */
  timelines(by: { office?: string; consulate?: string; basis?: "employment" | "family"; step?: string; time?: string; countedBy?: "finished" | "started"; view?: "places"; center?: string } = {}): Promise<Answer<Record<string, unknown>>> {
    return this.get("/timelines", { office: by.office, consulate: by.consulate, basis: by.basis, step: by.step, time: by.time, countedBy: by.countedBy, view: by.view, center: by.center });
  }

  /** Every list of records the search holds, each with its fields. */
  recordLists(): Promise<Answer<Record<string, unknown>>> {
    return this.get("/records");
  }

  /**
   * One list's rows, or its counts: send each field's key to filter, `by` to count (four fields at most), `sort`
   * (field-asc or field-desc), `q` for words in the names, `page` and `per`.
   */
  records(list: string, by: Record<string, string | number | undefined> = {}): Promise<Answer<Record<string, unknown>>> {
    return this.get(`/records/${encodeURIComponent(list)}`, by);
  }

  /** How close PERM Tracker's own estimates land, graded against what DOL and the State Department did. */
  accuracy(): Promise<Answer<Record<string, unknown>>> {
    return this.get("/accuracy");
  }

  /** Your key's scopes, the plan that applies, the paywall and what you've used. Not counted. */
  me(): Promise<Answer<Me>> {
    return this.get("/me");
  }

  /** Whether the API is up, with its description's version. No key needed, never counted. */
  async health(): Promise<Health> {
    const res = await this.send("/health", { needsKey: false }, "application/json");
    if (!res.ok) throw await PermTracker.refusal(res);
    return (await res.json()) as Health;
  }

  /**
   * A search's whole answer, up to the plan's export rows, as JSON. `cases`
   * takes the case search's parameters; the others take `q`. One call.
   */
  export(kind: ExportKind, params: Query = {}): Promise<Answer<ExportPage>> {
    return this.get(`/exports/${kind}`, { ...params, format: "json" });
  }

  /** The same export as CSV text, with its row count and whether it was cut at the cap. */
  async exportCsv(kind: ExportKind, params: Query = {}): Promise<CsvExport> {
    const res = await this.send(`/exports/${kind}`, { query: { ...params, format: "csv" } }, "text/csv");
    if (!res.ok) throw await PermTracker.refusal(res);
    return {
      csv: await res.text(),
      rows: num(res.headers, "X-Export-Rows"),
      cap: num(res.headers, "X-Export-Cap"),
      truncated: res.headers.get("X-Export-Truncated") === "true",
      usage: usageFrom(res.headers),
    };
  }

  /** The account's webhook endpoints and watches, with its receipt alerts and block follows. Needs the webhooks scope. */
  webhooks(): Promise<Answer<WatchList>> {
    return this.get("/webhooks");
  }

  /**
   * A new endpoint. Its signing secret is in the answer, once: keep it. The same address and events again answer the
   * endpoint that's there, with `existing: true` and no secret.
   */
  createWebhook(endpoint: { url: string; events: readonly WebhookEvent[] }): Promise<Answer<{ id: string; secret?: string; existing?: true; note?: string }>> {
    return this.request("/webhooks", { method: "POST", body: { url: endpoint.url, events: [...endpoint.events] } });
  }

  deleteWebhook(id: string): Promise<Answer<{ deleted: string }>> {
    return this.request(`/webhooks/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  /** An endpoint's deliveries over the last 30 days, newest first. Send `next` as `before` for the page after. */
  webhookDeliveries(id: string, options: { limit?: number; before?: string } = {}): Promise<Answer<{ deliveries: WebhookDeliveryRecord[]; next: string | null }>> {
    return this.get(`/webhooks/${encodeURIComponent(id)}/deliveries`, { limit: options.limit, before: options.before });
  }

  /** Send a delivered or failed delivery's event again. An account may ask for 20 test events, resends and new secrets an hour. */
  resendDelivery(id: string, deliveryId: string): Promise<Answer<QueuedDelivery>> {
    return this.request(`/webhooks/${encodeURIComponent(id)}/deliveries/${encodeURIComponent(deliveryId)}/resend`, { method: "POST" });
  }

  /** Send a signed "ping" event to an endpoint, on the same 20 an hour. */
  testWebhook(id: string): Promise<Answer<QueuedDelivery>> {
    return this.request(`/webhooks/${encodeURIComponent(id)}/test`, { method: "POST" });
  }

  /**
   * A new signing secret for an endpoint, in the answer once: keep it. Until `previousSecretUntil` (24 hours, epoch
   * milliseconds) deliveries are signed with the old one too, and `verifyWebhook` accepts either.
   */
  rotateWebhookSecret(id: string): Promise<Answer<{ id: string; secret: string; previousSecretUntil: number; note: string }>> {
    return this.request(`/webhooks/${encodeURIComponent(id)}/rotate-secret`, { method: "POST" });
  }

  /** The account's watches, receipt alerts and block follows (the same list `webhooks()` returns). */
  watches(): Promise<Answer<WatchList>> {
    return this.get("/watches");
  }

  /**
   * Watch a case number or an employer's slug for case.status_changed and employer.moved. Or ask for a USCIS receipt
   * alert ({ receipt }) or a block follow ({ block, form? }): emails to the account's own address, which we first ask
   * to confirm, so the answer's state is "pending" until the link in that email is clicked. Once on, they reach the
   * account's endpoints that ask for receipt.status_changed or receipt_block.updated too.
   */
  watch(target: { caseNumber: string } | { employer: string }): Promise<Answer<{ id: string; already: boolean }>>;
  watch(target: { receipt: string } | { block: string; form?: string }): Promise<Answer<AlertAsked>>;
  watch(target: WatchTarget): Promise<Answer<{ id: string; already: boolean } | AlertAsked>> {
    return this.request("/watches", { method: "POST", body: target });
  }

  /** Stop a watch, a receipt alert or a block follow. For an alert, the id from `watches()` keeps the receipt out of the address. */
  unwatch(target: string, kind: "case" | "employer" | "receipt" | "block" = "case"): Promise<Answer<{ removed: string }>> {
    return this.request(`/watches/${encodeURIComponent(target)}`, { method: "DELETE", query: { kind } });
  }
}

/* ------------------------------------------------------------------ */
/* Checking a webhook delivery                                         */
/* ------------------------------------------------------------------ */

type HeaderBag = Headers | Record<string, string | string[] | undefined>;

function header(h: HeaderBag, name: string): string | undefined {
  if (typeof (h as Headers).get === "function") return (h as Headers).get(name) ?? undefined;
  const bag = h as Record<string, string | string[] | undefined>;
  const hit = Object.keys(bag).find((k) => k.toLowerCase() === name);
  const v = hit === undefined ? undefined : bag[hit];
  return Array.isArray(v) ? v[0] : v;
}

async function subtleCrypto(): Promise<SubtleCrypto> {
  const g = (globalThis as { crypto?: { subtle?: SubtleCrypto } }).crypto;
  if (g?.subtle) return g.subtle;
  // Node 18 keeps Web Crypto off the global object unless asked.
  const nodeCrypto = (await import("node:crypto")) as unknown as { webcrypto: { subtle: SubtleCrypto } };
  return nodeCrypto.webcrypto.subtle;
}

function base64Bytes(text: string): Uint8Array {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

/** Equal strings, compared in time that doesn't depend on where they differ. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * True when a delivery's signature matches `secret` (the whsec_ value shown
 * when the endpoint was made) and its timestamp is within
 * `toleranceSeconds` (300 by default) of now. Pass the RAW body, exactly as
 * it arrived: parsing and re-serialising JSON changes the bytes.
 */
export async function verifyWebhook(
  secret: string,
  headers: HeaderBag,
  rawBody: string,
  options: { toleranceSeconds?: number; now?: number } = {},
): Promise<boolean> {
  const id = header(headers, "webhook-id");
  const ts = header(headers, "webhook-timestamp");
  const sig = header(headers, "webhook-signature");
  if (!id || !ts || !sig || !secret.startsWith("whsec_")) return false;
  const seconds = Number(ts);
  if (!Number.isFinite(seconds)) return false;
  const now = (options.now ?? Date.now()) / 1000;
  if (Math.abs(now - seconds) > (options.toleranceSeconds ?? 300)) return false;
  const keyBytes = base64Bytes(secret.slice("whsec_".length));
  const keyBuffer = new ArrayBuffer(keyBytes.length);
  new Uint8Array(keyBuffer).set(keyBytes);
  const subtle = await subtleCrypto();
  const key = await subtle.importKey("raw", keyBuffer, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${rawBody}`));
  const want = bytesBase64(new Uint8Array(mac));
  // The header may carry several signatures, space-separated, during a secret's rotation.
  return sig.split(" ").some((part) => {
    const [version, value] = part.split(",");
    return version === "v1" && value !== undefined && sameText(value, want);
  });
}

export default PermTracker;
