import { createMcpHandler } from "@modelcontextprotocol/server";

import { authenticate } from "@/lib/api/auth";
import { buildMcpServer, callerFromAuthInfo } from "@/lib/api/mcp";
import { currentToolCall } from "@/lib/api/mcpTools";
import { logMcpError } from "@/lib/api/mcpLog";
import { challenge } from "@/lib/connector/metadata";
import { connectorOpen } from "@/lib/connector/open";
import { ACCESS_PREFIX } from "@convex/lib/connectorRules";

export const dynamic = "force-dynamic";

/**
 * permtracker.app/mcp: the Model Context Protocol endpoint, stateless (each
 * request is answered by a fresh server from one factory, so either copy of
 * the site can answer any request). See src/lib/api/mcp.ts for the tools.
 */
const handler = createMcpHandler(({ authInfo }) => buildMcpServer(callerFromAuthInfo(authInfo)), {
  responseMode: "json",
  maxRequestBodySize: 256 * 1024,
  // A notification stream holds a connection open; nothing here ever changes
  // mid-session, so a few per copy is plenty (nginx caps /mcp at 48 at once).
  maxSubscriptions: 8,
  onerror: (err) => logMcpError(err.message),
});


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
  // Asked only for a request that carries a token, so a key or no key costs what it did.
  const appToken = request.headers.get("authorization")?.includes(ACCESS_PREFIX) === true && (await connectorOpen()) === true;
  const auth = await authenticate(request, Date.now(), { apps: appToken });
  if (!auth.ok) {
    // A key that's wrong is refused outright rather than quietly treated as
    // no key, so its owner finds out.
    return withHeaders(
      new Response(JSON.stringify({ error: { code: auth.code, message: auth.message } }), {
        status: auth.code === "key_check_failed" ? 503 : 401,
        headers: {
          "Content-Type": "application/json",
          // A token's refusal says where to sign in again, which is how an app knows to renew it.
          "WWW-Authenticate": appToken
            ? challenge("Connect the app again.")
            : `Bearer error="invalid_token", error_description="${auth.message.replace(/"/g, "'")}"`,
        },
      }),
    );
  }
  const authInfo =
    auth.caller.kind === "key"
      ? { token: auth.caller.keyId, clientId: auth.caller.keyId, scopes: [], extra: { caller: auth.caller } }
      : undefined;
  return withHeaders(await handler.fetch(await withCurrentToolNames(request), { authInfo }));
}

const MAX_BODY = 256 * 1024;

/**
 * A `tools/call` under a name a tool used to have, rewritten to the tool it is now (`currentToolCall`). Anything
 * else passes through untouched, and so does a body this can't read: the server then answers it as it would have.
 */
async function withCurrentToolNames(request: Request): Promise<Request> {
  if (request.method !== "POST") return request;
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY) return request;
  const raw = await request.clone().text();
  if (raw.length > MAX_BODY || !raw.includes("tools/call")) return request;
  let message: unknown;
  try {
    message = JSON.parse(raw);
  } catch {
    return request;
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
  const next = Array.isArray(message) ? message.map(rewrite) : rewrite(message);
  if (!changed) return request;
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  return new Request(request.url, { method: "POST", headers, body: JSON.stringify(next) });
}

export const GET = serve;
export const POST = serve;
export const DELETE = serve;

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: { ...CORS, "Access-Control-Max-Age": "86400" } });
}
