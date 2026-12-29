import { createMcpHandler } from "@modelcontextprotocol/server";

import { authenticate } from "@/lib/api/auth";
import { buildMcpServer, callerFromAuthInfo } from "@/lib/api/mcp";
import { currentToolCall } from "@/lib/api/mcpTools";
import { logMcpError } from "@/lib/api/mcpLog";
import { signInRefusal } from "@/lib/connector/gate";
import { challenge } from "@/lib/connector/metadata";
import { connectorOpen } from "@/lib/connector/open";
import { ACCESS_PREFIX } from "@convex/lib/connectorRules";

export const dynamic = "force-dynamic";

/**
 * permtracker.app/mcp: the Model Context Protocol endpoint, stateless (each
 * request is answered by a fresh server from one factory, so either copy of
 * the site can answer any request). See src/lib/api/mcp.ts for the tools.
 */
const handlerFor = (signIn: boolean) =>
  createMcpHandler(({ authInfo }) => buildMcpServer(callerFromAuthInfo(authInfo), signIn), {
    responseMode: "json",
    maxRequestBodySize: 256 * 1024,
    // A notification stream holds a connection open; nothing here ever changes
    // mid-session, so a few per copy is plenty (nginx caps /mcp at 48 at once).
    maxSubscriptions: 8,
    onerror: (err) => logMcpError(err.message),
  });
// One for each state of the sign-in switch: the tool list says which tools need one only while apps may sign in.
const closed = handlerFor(false);
const open = handlerFor(true);

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Accept, X-API-Key, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, Mcp-Protocol-Version, WWW-Authenticate",
};

function withHeaders(res: Response): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
  out.headers.set("Cache-Control", "no-store");
  out.headers.set("X-Robots-Tag", "noindex");
  return out;
}

async function serve(request: Request): Promise<Response> {
  const { next, message } = await readCalls(request);
  const hasToken = request.headers.get("authorization")?.includes(ACCESS_PREFIX) === true;
  // The switch is asked only where the answer depends on it, so a handshake costs what it did.
  const state = hasToken || message !== undefined ? await connectorOpen() : false;
  // A token and a switch nobody can read: try again, rather than telling the app its connection ended.
  if (hasToken && state === null) {
    return withHeaders(
      Response.json(
        { error: { code: "key_check_failed", message: "We couldn't check your connection just now. Try again in a minute." } },
        { status: 503, headers: { "Retry-After": "10" } },
      ),
    );
  }
  const signIn = state === true;
  const auth = await authenticate(request, Date.now(), { apps: signIn && hasToken });
  if (!auth.ok) {
    // A key that's wrong is refused outright rather than quietly treated as
    // no key, so its owner finds out.
    const unchecked = auth.code === "key_check_failed";
    const app = signIn && hasToken;
    // A token's refusal says where to sign in again, which is how an app knows to renew it. One we couldn't check says
    // neither: the connection may well be good.
    const says = app ? (unchecked ? null : challenge(auth.message)) : `Bearer error="invalid_token", error_description="${auth.message.replace(/"/g, "'")}"`;
    return withHeaders(
      Response.json(
        { error: { code: auth.code, message: auth.message } },
        { status: unchecked ? 503 : 401, headers: says ? { "WWW-Authenticate": says } : {} },
      ),
    );
  }
  if (signIn && auth.caller.kind === "anonymous") {
    const refused = signInRefusal(message);
    if (refused) return withHeaders(refused);
  }
  const authInfo =
    auth.caller.kind === "key"
      ? { token: auth.caller.keyId, clientId: auth.caller.keyId, scopes: [], extra: { caller: auth.caller } }
      : undefined;
  return withHeaders(await (signIn ? open : closed).fetch(next, { authInfo }));
}

const MAX_BODY = 256 * 1024;

/**
 * The request as the server should get it, and its JSON-RPC body when it lists or calls tools. A call under a name a
 * tool used to have is rewritten to the tool it is now (`currentToolCall`). Anything else passes through untouched,
 * and so does a body this can't read: the server then answers it as it would have.
 */
async function readCalls(request: Request): Promise<{ next: Request; message?: unknown }> {
  const as = { next: request };
  if (request.method !== "POST") return as;
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY) return as;
  const raw = await request.clone().text();
  if (raw.length > MAX_BODY || !/tools\/(?:call|list)/.test(raw)) return as;
  let message: unknown;
  try {
    message = JSON.parse(raw);
  } catch {
    return as;
  }
  let changed = false;
  const rewrite = (m: unknown): unknown => {
    const call = m as { method?: unknown; params?: { name?: unknown; arguments?: Record<string, unknown> } } | null;
    if (!call || call.method !== "tools/call" || typeof call.params?.name !== "string") return m;
    const now = currentToolCall(call.params.name, call.params.arguments ?? {});
    if (!now) return m;
    changed = true;
    return { ...call, params: { ...call.params, name: now.name, arguments: now.arguments } };
  };
  message = Array.isArray(message) ? message.map(rewrite) : rewrite(message);
  if (!changed) return { next: request, message };
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  return { next: new Request(request.url, { method: "POST", headers, body: JSON.stringify(message) }), message };
}

export const GET = serve;
export const POST = serve;
export const DELETE = serve;

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: { ...CORS, "Access-Control-Max-Age": "86400" } });
}
