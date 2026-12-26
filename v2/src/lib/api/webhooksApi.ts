/**
 * The /v1 doors to an account's webhooks: endpoints (/v1/webhooks) and
 * watches (/v1/watches). A key needs the webhooks scope; the work is done in
 * Convex (convex/webhooks.ts), which takes the key's hash as proof of
 * possession and checks it again. A sandbox key can't change webhooks.
 *
 * /v1/watches also carries the account's USCIS receipt alerts and receipt
 * block follows: the site's own email alerts, sent to the account's own proved
 * address after the click in a confirmation email (convex/webhooks.ts,
 * apiAddAlert). Once confirmed, they also reach the account's endpoints that
 * ask for receipt.status_changed or receipt_block.updated
 * (convex/lib/alertWebhooks.ts).
 *
 * Each call that did its work counts as one call. A request body is JSON of
 * at most 4 KB, read before anything else so a large one costs nothing.
 */
import "server-only";

import { fetchAction, fetchMutation } from "convex/nextjs";
import { NextResponse } from "next/server";

import { api } from "@convex/_generated/api";
import { NO_WEBHOOKS_MESSAGE } from "@convex/lib/apiPlans";
import { DELIVERIES_PER_PAGE, WEBHOOK_EVENTS } from "@convex/lib/webhookSign";

import { admitKeyed, apiError, readJsonBody, settle, type Admitted } from "./route";
import { ROTATED_NOTE, SAMPLE_DELIVERIES, SAMPLE_ENDPOINT_ID, SAMPLE_QUEUED, SAMPLE_ROTATED } from "./webhookSamples";
import { EXAMPLE_ONLINE_RECEIPT } from "@/lib/uscis/exampleReceipts";

const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } as const;

/**
 * The secret Convex's webhook functions want from this server
 * (convex/webhooks.ts, serverDoorOpen). Unset here means the door is shut,
 * and the API says so instead of asking Convex.
 */
function serverSecret(): string | null {
  const s = process.env.API_SERVER_SECRET ?? "";
  return s.length >= 16 ? s : null;
}

async function admitWebhooks(request: Request, sandboxAnswers = false): Promise<Admitted | NextResponse> {
  if (!serverSecret()) {
    console.error("[api] webhooks: API_SERVER_SECRET is not set on this server");
    return apiError(503, "unavailable", "Webhooks can't be managed through the API right now. Try again later, or use Settings.");
  }
  const admitted = await admitKeyed(request, "webhooks");
  if (admitted instanceof NextResponse) return admitted;
  if (admitted.caller.sandbox && !sandboxAnswers) {
    return apiError(403, "sandbox_key", "Sandbox keys can't change webhooks. Use a live key, or send a test event from Settings.", {
      headers: admitted.rateHeaders,
    });
  }
  return admitted;
}

function answer(admitted: Admitted, status: number, data: unknown): NextResponse {
  return NextResponse.json({ data }, { status, headers: { ...HEADERS, ...settle(admitted, true) } });
}

/** Convex's refusal codes (convex/webhooks.ts, FailureCode) as status codes. A refusal with none is bad input. */
const REFUSAL_STATUS = { plan_feature: 403, plan_room: 403, refused: 403, not_found: 404, misconfigured: 503, busy: 503, send_limit: 429 } as const;

/** How long a full receipt alert beta asks a caller to wait: it makes room as watches end, over days. */
const BUSY_RETRY_SECONDS = 86_400;

function refused(admitted: Admitted, message: string, code?: keyof typeof REFUSAL_STATUS, retryAfter?: number): NextResponse {
  // Convex's own refusals: a plan without webhooks, a plan's room, a bad
  // address, a scope. Not counted. Chosen by code, never by the wording.
  const headers = settle(admitted, false);
  if (code === "misconfigured") {
    console.error("[api] webhooks: Convex refused this server's secret (API_SERVER_SECRET differs)");
    return apiError(503, "unavailable", "Webhooks can't be managed through the API right now. Try again later, or use Settings.", { headers });
  }
  if (code === "busy") return apiError(503, "unavailable", message, { headers, retryAfter: BUSY_RETRY_SECONDS });
  if (code === "send_limit") return apiError(429, "send_limit", message, { headers, retryAfter });
  if (code) return apiError(REFUSAL_STATUS[code], code === "not_found" ? "not_found" : code === "plan_feature" ? "plan_feature" : "refused", message, { headers });
  if (message === NO_WEBHOOKS_MESSAGE) return apiError(403, "plan_feature", message, { headers });
  // A refusal from a Convex deployed before the codes (the deploy-skew
  // window): the old reading of the wording.
  const status = /plan has|plan watches|scope|can't manage|Sandbox/.test(message) ? 403 : 400;
  return apiError(status, status === 403 ? "refused" : "bad_request", message, { headers });
}

async function guarded(admitted: Admitted, run: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await run();
  } catch (err) {
    console.error("[api] webhooks failed", admitted.rateHeaders["X-Request-Id"], err instanceof Error ? err.message : err);
    return apiError(500, "internal_error", "Something went wrong on our side. Nothing was counted. Try again shortly.", {
      headers: admitted.rateHeaders,
    });
  }
}

/** GET /v1/webhooks and GET /v1/watches: the account's endpoints and watches. */
export async function listWebhooks(request: Request): Promise<NextResponse> {
  const admitted = await admitWebhooks(request);
  if (admitted instanceof NextResponse) return admitted;
  return guarded(admitted, async () => {
    const r = await fetchMutation(api.webhooks.apiList, { keyHash: admitted.caller.keyHash, serverSecret: serverSecret() ?? "" });
    if (!r.ok) return refused(admitted, r.message, r.code);
    // Null when the account has no proved address, so no alert can go to it (and, for a moment after a deploy, when
    // Convex is older than this server): never an empty list that reads as "none".
    const skew = r.receipts === undefined;
    const receipts = skew ? null : r.receipts;
    const blocks = skew ? null : r.blocks;
    return answer(admitted, 200, {
      endpoints: r.endpoints,
      watches: r.watches,
      events: WEBHOOK_EVENTS,
      receipts,
      blocks,
      ...(receipts === null ? { alertsNote: skew ? ALERTS_UNREAD : ALERTS_NO_ADDRESS } : {}),
    });
  });
}

/** Why the receipt and block lists are null. */
const ALERTS_NO_ADDRESS =
  "Receipt alerts and block follows go by email to your account's confirmed address, and this account has none confirmed. Sign out and back in with the code we send.";
const ALERTS_UNREAD = "Receipt alerts and block follows can't be listed just now. Try again in a few minutes.";

/** POST /v1/webhooks {url, events}: a new endpoint, its secret shown once. The same ask again answers the one there, without it. */
export async function createWebhook(request: Request): Promise<NextResponse> {
  const body = await readJsonBody(request);
  if (!body) return apiError(400, "bad_request", 'Send JSON like {"url": "https://example.com/hooks", "events": ["case.status_changed"]}.');
  const url = typeof body.url === "string" ? body.url : "";
  const events = Array.isArray(body.events) ? body.events.filter((e): e is string => typeof e === "string").slice(0, 20) : [];
  if (!url || events.length === 0) return apiError(400, "bad_request", `Give a url and at least one event: ${WEBHOOK_EVENTS.join(", ")}.`);
  const admitted = await admitWebhooks(request);
  if (admitted instanceof NextResponse) return admitted;
  return guarded(admitted, async () => {
    const r = await fetchAction(api.webhooks.apiCreateEndpoint, {
      keyHash: admitted.caller.keyHash,
      serverSecret: serverSecret() ?? "",
      url,
      events,
    });
    if (!r.ok) return refused(admitted, r.message, r.code);
    if ("existing" in r) return answer(admitted, 200, { id: r.id, existing: true, note: EXISTING_NOTE });
    return answer(admitted, 201, {
      id: r.id,
      secret: r.secret,
      note: "This is the only time the secret is shown. Use it to check each delivery's webhook-signature header.",
    });
  });
}

const EXISTING_NOTE =
  "This endpoint was already there with the same events. Its secret was shown when it was made and isn't sent again. Lost it? POST /v1/webhooks/{id}/rotate-secret makes a new one.";

/** Deliveries a page holds when limit is left out. */
const DELIVERIES_DEFAULT = 25;
const ID_RE = /^[a-z0-9]{10,64}$/;
const NOT_AN_ENDPOINT = () => apiError(400, "bad_request", "That isn't a webhook endpoint id.");

/** DELETE /v1/webhooks/{id}. */
export async function deleteWebhook(request: Request, id: string): Promise<NextResponse> {
  if (!ID_RE.test(id)) return NOT_AN_ENDPOINT();
  const admitted = await admitWebhooks(request);
  if (admitted instanceof NextResponse) return admitted;
  return guarded(admitted, async () => {
    const r = await fetchMutation(api.webhooks.apiDeleteEndpoint, {
      keyHash: admitted.caller.keyHash,
      serverSecret: serverSecret() ?? "",
      endpointId: id,
    });
    // A missing endpoint is a counted 404; a key or door refusal isn't a 404.
    if (!r.ok && r.code && r.code !== "not_found") return refused(admitted, r.message, r.code);
    if (!r.ok) return apiError(404, "not_found", r.message, { headers: settle(admitted, true, true) });
    return answer(admitted, 200, { deleted: id });
  });
}

type EndpointAnswer = { ok: false; message: string; code?: keyof typeof REFUSAL_STATUS; retryAfterSeconds?: number };

/**
 * A call about one of the account's endpoints: its log, a test event, a resend or a new secret. A sandbox key is
 * answered the docs' samples for the docs' endpoint, and asks Convex nothing.
 */
async function aboutEndpoint<T extends { ok: true }>(
  request: Request,
  id: string,
  sample: unknown,
  ask: (key: { keyHash: string; serverSecret: string }) => Promise<T | EndpointAnswer>,
  data: (r: T) => unknown,
): Promise<NextResponse> {
  if (!ID_RE.test(id)) return NOT_AN_ENDPOINT();
  const admitted = await admitWebhooks(request, true);
  if (admitted instanceof NextResponse) return admitted;
  const missing = (message: string) => apiError(404, "not_found", message, { headers: settle(admitted, true, true) });
  if (admitted.caller.sandbox) {
    return id === SAMPLE_ENDPOINT_ID ? answer(admitted, 200, sample) : missing(`The sandbox has one endpoint, ${SAMPLE_ENDPOINT_ID}.`);
  }
  return guarded(admitted, async () => {
    const r = await ask({ keyHash: admitted.caller.keyHash, serverSecret: serverSecret() ?? "" });
    if (r.ok) return answer(admitted, 200, data(r));
    // A missing endpoint or delivery is a counted 404, like any other.
    return r.code === "not_found" ? missing(r.message) : refused(admitted, r.message, r.code, r.retryAfterSeconds);
  });
}

/** GET /v1/webhooks/{id}/deliveries: the last 30 days' deliveries, newest first, a page at a time. Never a body. */
export async function listDeliveries(request: Request, id: string): Promise<NextResponse> {
  const query = new URL(request.url).searchParams;
  const rawLimit = query.get("limit");
  const limit = rawLimit === null ? DELIVERIES_DEFAULT : Number(rawLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > DELIVERIES_PER_PAGE) {
    return apiError(400, "bad_request", `limit must be a whole number from 1 to ${DELIVERIES_PER_PAGE}.`);
  }
  const before = query.get("before") ?? undefined;
  if (before !== undefined && !ID_RE.test(before)) return apiError(400, "bad_request", "before must be the next of the page before.");
  return aboutEndpoint(
    request,
    id,
    SAMPLE_DELIVERIES,
    (key) => fetchMutation(api.webhooks.apiDeliveries, { ...key, endpointId: id, limit, ...(before !== undefined ? { before } : {}) }),
    (r) => ({ deliveries: r.deliveries, next: r.next }),
  );
}

/** POST /v1/webhooks/{id}/test: one test event to the endpoint. */
export async function testWebhook(request: Request, id: string): Promise<NextResponse> {
  return aboutEndpoint(
    request,
    id,
    SAMPLE_QUEUED,
    (key) => fetchMutation(api.webhooks.apiSendTest, { ...key, endpointId: id }),
    (r) => ({ id: r.id, status: r.status }),
  );
}

/** POST /v1/webhooks/{id}/rotate-secret: a new signing secret, shown once, with the old one signing beside it for 24 hours. */
export async function rotateWebhookSecret(request: Request, id: string): Promise<NextResponse> {
  return aboutEndpoint(
    request,
    id,
    SAMPLE_ROTATED,
    (key) => fetchAction(api.webhooks.apiRotateSecret, { ...key, endpointId: id }),
    (r) => ({ id: r.id, secret: r.secret, previousSecretUntil: r.previousSecretUntil, note: ROTATED_NOTE }),
  );
}

/** POST /v1/webhooks/{id}/deliveries/{deliveryId}/resend: the same event again, as a new delivery. */
export async function resendDelivery(request: Request, id: string, deliveryId: string): Promise<NextResponse> {
  if (!ID_RE.test(deliveryId)) return apiError(400, "bad_request", "That isn't a delivery's id. The endpoint's deliveries list each one's.");
  return aboutEndpoint(
    request,
    id,
    SAMPLE_QUEUED,
    (key) => fetchMutation(api.webhooks.apiResend, { ...key, endpointId: id, deliveryId }),
    (r) => ({ id: r.id, status: r.status }),
  );
}

const WATCH_SHAPES =
  `Send JSON with one of {"caseNumber": "G-100-26045-123456"}, {"employer": "google-llc"}, {"receipt": "${EXAMPLE_ONLINE_RECEIPT}"} or {"block": "IOE09366", "form": "I-485"}.`;

/** The one thing a watch body names, or null when it names none or several. */
function watchAsked(body: Record<string, unknown> | null): { kind: "case" | "employer" | "receipt" | "block"; target: string } | null {
  if (!body) return null;
  const named = (["caseNumber", "employer", "receipt", "block"] as const).filter((k) => typeof body[k] === "string");
  if (named.length !== 1) return null;
  const key = named[0]!;
  return { kind: key === "caseNumber" ? "case" : key, target: (body[key] as string).slice(0, 130) };
}

/**
 * POST /v1/watches. {caseNumber} or {employer}: watch a case or an employer for the account's webhooks.
 * {receipt} or {block, form?}: a receipt alert or a block follow by email to the account's own address, after the
 * click in a confirmation email.
 */
export async function addWatch(request: Request): Promise<NextResponse> {
  const body = await readJsonBody(request);
  const asked = watchAsked(body);
  if (!asked) return apiError(400, "bad_request", WATCH_SHAPES);
  const form = typeof body?.form === "string" ? body.form.slice(0, 12) : undefined;
  if (form !== undefined && asked.kind !== "block") return apiError(400, "bad_request", "form goes with a block follow only.");
  if (asked.kind === "receipt" || asked.kind === "block") return addAlert(request, asked.kind, asked.target, form);
  const caseNumber = asked.kind === "case" ? asked.target : null;
  const employer = asked.kind === "employer" ? asked.target : null;
  const admitted = await admitWebhooks(request);
  if (admitted instanceof NextResponse) return admitted;
  return guarded(admitted, async () => {
    const r = await fetchAction(api.webhooks.apiAddWatch, {
      keyHash: admitted.caller.keyHash,
      serverSecret: serverSecret() ?? "",
      kind: caseNumber !== null ? "case" : "employer",
      target: (caseNumber ?? employer ?? "").slice(0, 130),
    });
    if (!r.ok) return refused(admitted, r.message, r.code);
    return answer(admitted, r.already ? 200 : 201, { id: r.id, already: r.already });
  });
}

/** A receipt alert or a block follow: Convex's own sign-up, by email to the account's address. */
async function addAlert(request: Request, kind: "receipt" | "block", target: string, form: string | undefined): Promise<NextResponse> {
  const admitted = await admitWebhooks(request);
  if (admitted instanceof NextResponse) return admitted;
  return guarded(admitted, async () => {
    const r = await fetchMutation(api.webhooks.apiAddAlert, {
      keyHash: admitted.caller.keyHash,
      serverSecret: serverSecret() ?? "",
      kind,
      target: target.slice(0, 40),
      ...(form !== undefined ? { form } : {}),
    });
    if (!r.ok) return refused(admitted, r.message, r.code);
    // 201 as a new case watch answers, with state "pending": on only once the confirmation email's link is clicked.
    // 200: it was already on, and nothing was sent.
    return answer(admitted, r.already ? 200 : 201, {
      id: r.id,
      kind: r.kind,
      [r.kind]: r.target,
      ...(r.kind === "block" ? { form: r.form } : {}),
      state: r.state,
      already: r.already,
      delivery: "email",
      message: r.message,
    });
  });
}

const WATCH_KINDS = ["case", "employer", "receipt", "block"] as const;
type WatchKind = (typeof WATCH_KINDS)[number];
const isWatchKind = (k: string): k is WatchKind => (WATCH_KINDS as readonly string[]).includes(k);

/**
 * DELETE /v1/watches/{target}?kind=case|employer|receipt|block (case by default). A receipt alert or a block follow
 * may be named by the id the list gives, which keeps a receipt number out of the address.
 */
export async function removeWatch(request: Request, target: string): Promise<NextResponse> {
  const kind = new URL(request.url).searchParams.get("kind") ?? "case";
  if (!isWatchKind(kind)) return apiError(400, "bad_request", "kind must be case, employer, receipt or block.");
  if (target.length === 0 || target.length > 130) return apiError(400, "bad_request", "Name the case number, employer, receipt or block to stop watching.");
  let decoded: string;
  try {
    decoded = decodeURIComponent(target);
  } catch {
    return apiError(400, "bad_request", "That watch name isn't valid in an address. Name a case number, an employer page's name, a receipt, a block or a watch's id.");
  }
  const admitted = await admitWebhooks(request);
  if (admitted instanceof NextResponse) return admitted;
  if (kind === "receipt" || kind === "block") {
    return guarded(admitted, async () => {
      const r = await fetchMutation(api.webhooks.apiRemoveAlert, {
        keyHash: admitted.caller.keyHash,
        serverSecret: serverSecret() ?? "",
        kind,
        target: decoded.slice(0, 64),
      });
      if (!r.ok) return refused(admitted, r.message, r.code);
      const what = kind === "receipt" ? "a receipt alert" : "a block follow";
      if (!r.removed) return apiError(404, "not_found", `This account's address has no ${what} by that name.`, { headers: settle(admitted, true, true) });
      return answer(admitted, 200, { removed: target, kind });
    });
  }
  return guarded(admitted, async () => {
    const r = await fetchMutation(api.webhooks.apiRemoveWatch, {
      keyHash: admitted.caller.keyHash,
      serverSecret: serverSecret() ?? "",
      kind,
      target: decoded,
    });
    if (!r.ok) return refused(admitted, r.message, r.code);
    if (!r.removed) return apiError(404, "not_found", "This account doesn't watch that.", { headers: settle(admitted, true, true) });
    return answer(admitted, 200, { removed: target });
  });
}
