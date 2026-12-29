/**
 * What the token and revocation endpoints share: the switch, the budgets, the form and the refusals. Cheap checks
 * first, and both budgets before Convex is asked anything that could write.
 */
import "server-only";

import { takeMinute } from "@/lib/api/usage";
import { connectorOpen } from "./open";

/** Requests a minute, in one copy of the site. Claude and ChatGPT call from a few addresses of their own, for many people. */
export const PER_ADDRESS_PER_MINUTE = 120;
export const ALL_PER_MINUTE = 1200;
const MAX_BODY = 4096;

const HEADERS = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store", Pragma: "no-cache", "X-Robots-Tag": "noindex" };

export type OAuthError = "invalid_request" | "invalid_client" | "invalid_grant" | "unsupported_grant_type" | "invalid_target" | "temporarily_unavailable";

export function refuse(error: OAuthError, status = 400, headers: Record<string, string> = {}): Response {
  return Response.json({ error }, { status, headers: { ...HEADERS, ...headers } });
}

export function answer(body?: object): Response {
  return body ? Response.json(body, { headers: HEADERS }) : new Response(null, { status: 200, headers: HEADERS });
}

export function preflight(): Response {
  return new Response(null, {
    status: 204,
    headers: { ...HEADERS, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" },
  });
}

export async function oauthPost(request: Request, handle: (form: URLSearchParams) => Promise<Response>): Promise<Response> {
  const open = await connectorOpen();
  if (open === false) return new Response(null, { status: 404, headers: HEADERS });
  if (open === null) return refuse("temporarily_unavailable", 503);
  const address = request.headers.get("x-real-ip")?.trim() || "unknown";
  const mine = takeMinute(`oauth:${address}`, PER_ADDRESS_PER_MINUTE);
  const all = mine.ok ? takeMinute("oauth:all", ALL_PER_MINUTE) : mine;
  if (!all.ok) return refuse("temporarily_unavailable", 429, { "Retry-After": String(all.reset) });

  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return refuse("invalid_request");
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY) return refuse("invalid_request");
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return refuse("invalid_request");
    const form = new URLSearchParams(raw);
    if (new Set(form.keys()).size !== [...form.keys()].length) return refuse("invalid_request");
    return await handle(form);
  } catch (err) {
    // The kind alone: a message can quote the arguments, and those are secrets.
    console.error("[connector] request failed", err instanceof Error ? err.name : typeof err);
    return refuse("temporarily_unavailable", 503);
  }
}
