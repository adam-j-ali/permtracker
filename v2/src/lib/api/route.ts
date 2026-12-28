/**
 * The one way a /v1 endpoint answers: check the key, apply the plan's limits,
 * run the read, count the call, and say plainly what happened.
 *
 * ORDER, CHEAPEST FIRST: the key's shape and checksum (no I/O), the key itself
 * (Convex, cached a minute), the key's scope (memory), the minute limit
 * (memory), the day and month allowance (memory, re-read every 30 s), then
 * the read.
 *
 * A call is counted when it did its work: an answer or a "no such record".
 * A malformed request, a refusal and our own failure are not counted, and
 * neither is a 304: the caller already holds that answer.
 *
 * A SANDBOX KEY (pt_test_) gets the same checks up to the minute limit, then
 * an answer from fixed sample data (./sandbox.ts): no read of the live records
 * and nothing counted, so it can't spend an allowance.
 *
 * Every refusal names the limit and when it lifts, in the body and in
 * Retry-After, the site's rule that no limit is silent.
 */
import "server-only";

import { createHash } from "node:crypto";

import { NextResponse } from "next/server";

import { SITE_URL } from "@/lib/constants/site";
import { API_BASE } from "./addresses";
import { SCOPE_LABELS, hasScope, type ApiScope } from "@convex/lib/apiPlans";
import { authenticate, type ApiCaller } from "./auth";
import { errorAnchor, errorTitle } from "./errors";
import type { ReadResult } from "./reads";
import { sandboxAnswer } from "./sandbox";
import { countToolCall, documentedPath } from "./toolUsage";
import { checkAllowance, countCall, takeMinute } from "./usage";

export const DOCS_URL = `${SITE_URL}/developers`;

const BASE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex",
} as const;

export function apiError(
  status: number,
  code: string,
  message: string,
  extra: { retryAfter?: number; url?: string; headers?: Record<string, string> } = {},
): NextResponse {
  // An RFC 9457 problem document, so any client that knows the standard reads it. The `error` object inside is
  // what version 1 has always sent, word for word: a client written against it keeps working.
  const headers: Record<string, string> = { ...BASE_HEADERS, ...extra.headers, "Content-Type": "application/problem+json" };
  if (extra.retryAfter !== undefined) headers["Retry-After"] = String(extra.retryAfter);
  const requestId = (headers["X-Request-Id"] ??= crypto.randomUUID());
  return NextResponse.json(
    {
      type: `${DOCS_URL}#${errorAnchor(code)}`,
      title: errorTitle(code, status),
      status,
      detail: message,
      code,
      requestId,
      ...(extra.retryAfter !== undefined ? { retryAfter: extra.retryAfter } : {}),
      error: {
        code,
        message,
        ...(extra.retryAfter !== undefined ? { retryAfter: extra.retryAfter } : {}),
        ...(extra.url ? { url: extra.url } : {}),
        docs: DOCS_URL,
        requestId,
      },
    },
    { status, headers },
  );
}

/** What an address under /v1 that isn't an endpoint answers, one that isn't open yet included. */
export function unknownEndpoint(): NextResponse {
  return apiError(404, "unknown_endpoint", `There's no endpoint at this address. The list is at ${API_BASE}.`, { url: API_BASE });
}

const BODY_MAX = 4096;

/** A request's JSON object, or null for anything else or more than 4 KB. */
export async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text().catch(() => "");
  if (text.length === 0 || text.length > BODY_MAX) return null;
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export type KeyCaller = Extract<ApiCaller, { kind: "key" }>;

export interface ApiContext {
  request: Request;
  url: URL;
  caller: KeyCaller;
}

export interface Admitted {
  caller: KeyCaller;
  /** The documented path the call was asked by, for the count by endpoint. */
  endpoint: string;
  rateHeaders: Record<string, string>;
  /** Calls used before this one; null for a sandbox key, whose calls aren't counted. */
  allowance: { today: number; month: number } | null;
}

/**
 * Everything before the work itself: the key, its scope, the minute limit and,
 * for a live key, the day and month. A refusal comes back as the response to
 * send.
 */
export async function admitKeyed(request: Request, scope: ApiScope = "read"): Promise<Admitted | NextResponse> {
  const auth = await authenticate(request);
  if (!auth.ok) {
    return auth.code === "key_check_failed"
      ? apiError(503, auth.code, auth.message, { retryAfter: 60 })
      : apiError(401, auth.code, auth.message);
  }
  if (auth.caller.kind !== "key") {
    return apiError(
      401,
      "missing_key",
      "This endpoint needs an API key. Make one free in Settings, under API keys, and send it as Authorization: Bearer <key>.",
    );
  }
  const caller = auth.caller;
  const plan = caller.plan;
  const endpoint = documentedPath(new URL(request.url).pathname);

  if (!hasScope(caller.scopes, scope)) {
    return apiError(
      403,
      "missing_scope",
      `This key can't do this: it needs the "${scope}" scope (${SCOPE_LABELS[scope]}). Make a key with it in Settings, under API keys.`,
    );
  }

  const minute = takeMinute(caller.keyId, plan.perMinute);
  const rateHeaders = {
    "X-Request-Id": crypto.randomUUID(),
    "RateLimit-Limit": String(plan.perMinute),
    "RateLimit-Remaining": String(minute.remaining),
    "RateLimit-Reset": String(minute.reset),
  };
  if (!minute.ok) {
    return apiError(
      429,
      "rate_limited",
      `The ${plan.label} plan allows ${plan.perMinute} calls a minute. Try again in ${minute.reset} seconds.`,
      { retryAfter: minute.reset, headers: rateHeaders },
    );
  }
  if (caller.sandbox) return { caller, endpoint, rateHeaders, allowance: null };

  const allowance = await checkAllowance(caller.account, plan);
  if (!allowance.ok) {
    const which = allowance.which === "day" ? `${plan.perDay.toLocaleString("en-US")} calls a day` : `${plan.perMonth.toLocaleString("en-US")} calls a month`;
    const when = allowance.which === "day" ? "at midnight UTC" : "on the first of the month, UTC";
    return apiError(
      429,
      allowance.which === "day" ? "daily_limit" : "monthly_limit",
      `This account has used its ${which} on the ${plan.label} plan. It resets ${when}.`,
      { retryAfter: allowance.retryAfter, headers: rateHeaders },
    );
  }
  return { caller, endpoint, rateHeaders, allowance: { today: allowance.today, month: allowance.month } };
}

/** Count a call that did its work, and the usage headers that say so. `foundNothing`: it answered "no such record". */
export function settle(admitted: Admitted, counted: boolean, foundNothing = false): Record<string, string> {
  const { caller, endpoint, rateHeaders, allowance } = admitted;
  if (!allowance) return { ...rateHeaders, "X-Sandbox": "true" };
  if (counted) {
    countCall(caller.account, caller.keyId);
    countToolCall("v1", endpoint, foundNothing);
  }
  const plan = caller.plan;
  return {
    ...rateHeaders,
    "X-Calls-Today": `${allowance.today + (counted ? 1 : 0)}/${plan.perDay}`,
    "X-Calls-Month": `${allowance.month + (counted ? 1 : 0)}/${plan.perMonth}`,
  };
}

export interface ApiGetOptions<P extends Record<string, string>> {
  /** The scope the call needs; `read` by default, which every key holds. */
  scope?: ApiScope;
  /** Whether an answer carries an ETag; every one does by default. A live lookup asks DOL each time, so it's always counted. */
  tagged?: (url: URL) => boolean;
  /** A sandbox key's answer, when the shared sample answers by path don't fit. */
  sandbox?: (ctx: ApiContext, params: P) => Promise<ReadResult<unknown>> | ReadResult<unknown>;
}

export function readResponse(result: ReadResult<unknown>, headers: Record<string, string>): NextResponse {
  if (!result.ok) {
    return apiError(result.status, result.code, result.message, {
      url: result.url,
      headers,
      ...(result.retryAfter !== undefined ? { retryAfter: result.retryAfter } : {}),
    });
  }
  return NextResponse.json({ data: result.data, meta: result.meta }, { headers: { ...BASE_HEADERS, ...headers } });
}

/**
 * The answer's ETag: a hash of the whole body, so a 304 can only mean the caller holds this exact answer. Weak, because
 * the front door compresses on the way out and turns a strong one into this anyway.
 */
function etagOf(body: string): string {
  return `W/"${createHash("sha256").update(body).digest("base64url").slice(0, 27)}"`;
}

/** Whether the caller holds this answer. `*` names no answer: a 304 to it would say a record exists without counting. */
function holds(request: Request, etag: string): boolean {
  const sent = request.headers.get("if-none-match");
  return !!sent && sent.split(",").some((t) => t.trim().replace(/^(?!W\/)/, "W/") === etag);
}

/** An answer a caller may keep and ask about again. Kept by its own client alone, and never used unasked. */
const TAGGED_HEADERS = { "Cache-Control": "private, no-cache", Vary: "Authorization, X-API-Key" } as const;

/** Wrap a read as a GET handler for a /v1 route. */
export function apiGet<P extends Record<string, string>>(
  run: (ctx: ApiContext, params: P) => Promise<ReadResult<unknown>>,
  opts: ApiGetOptions<P> = {},
) {
  return async function GET(request: Request, context: { params: Promise<P> }): Promise<NextResponse> {
    const admitted = await admitKeyed(request, opts.scope ?? "read");
    if (admitted instanceof NextResponse) return admitted;
    const url = new URL(request.url);
    const params = await context.params;
    const ctx = { request, url, caller: admitted.caller };

    let result: ReadResult<unknown>;
    try {
      result = admitted.caller.sandbox
        ? await (opts.sandbox ? opts.sandbox(ctx, params) : sandboxAnswer(url, params))
        : await run(ctx, params);
    } catch (err) {
      console.error("[api] read failed", admitted.rateHeaders["X-Request-Id"], url.pathname, err instanceof Error ? err.message : err);
      return apiError(500, "internal_error", "Something went wrong on our side. Nothing was counted. Try again shortly.", { headers: admitted.rateHeaders });
    }
    if (!result.ok || opts.tagged?.(url) === false) {
      return readResponse(result, settle(admitted, result.ok || result.status === 404, !result.ok));
    }
    const body = JSON.stringify({ data: result.data, meta: result.meta });
    const etag = etagOf(body);
    const unchanged = holds(request, etag);
    const headers = { ...BASE_HEADERS, ...TAGGED_HEADERS, ...settle(admitted, !unchanged), ETag: etag };
    return unchanged
      ? new NextResponse(null, { status: 304, headers })
      : new NextResponse(body, { headers: { ...headers, "Content-Type": "application/json" } });
  };
}

/**
 * Wrap a read whose question comes in the body as a POST handler, for a question an address mustn't carry. Every one
 * of `fields` must be sent, any of `optional` may be, and each is a string. Nothing
 * the caller sent is logged or repeated: a failure is logged by the endpoint's documented path and its kind alone.
 */
export function apiPost(
  path: string,
  fields: readonly string[],
  shape: string,
  run: (caller: KeyCaller, body: Record<string, unknown>) => Promise<ReadResult<unknown>>,
  optional: readonly string[] = [],
) {
  const takes = new Set([...fields, ...optional]);
  return async function POST(request: Request): Promise<NextResponse> {
    const admitted = await admitKeyed(request);
    if (admitted instanceof NextResponse) return admitted;
    if (new URL(request.url).search) {
      return apiError(400, "bad_request", `${shape} Nothing goes in the address.`, { headers: settle(admitted, false) });
    }
    const body = await readJsonBody(request);
    if (!body || !fields.every((f) => Object.hasOwn(body, f)) || !Object.entries(body).every(([name, value]) => takes.has(name) && typeof value === "string")) {
      return apiError(400, "bad_request", shape, { headers: settle(admitted, false) });
    }
    let result: ReadResult<unknown>;
    try {
      result = await run(admitted.caller, body);
    } catch (err) {
      console.error("[api] read failed", admitted.rateHeaders["X-Request-Id"], path, err instanceof Error ? err.name : typeof err);
      return apiError(500, "internal_error", "Something went wrong on our side. Try again shortly.", { headers: settle(admitted, false) });
    }
    return readResponse(result, settle(admitted, result.ok || result.status === 404, !result.ok));
  };
}
