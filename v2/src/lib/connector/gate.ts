/**
 * A call that needs a sign-in, from somebody who sent no key and no token. One app starts sign-in only from the HTTP
 * 401 before the MCP server runs; the other reads `_meta["mcp/www_authenticate"]` on the tool's result. Both are in
 * the one answer, and its words still tell an app that can't sign in how to use a key.
 */
import "server-only";

import { needsAccount } from "@/lib/api/mcpTools";
import { challenge } from "./metadata";

const SAY = "Connect your PERM Tracker account to use this, or send a free API key: https://permtracker.app/settings";

type Message = { id?: unknown; method?: unknown; params?: { name?: unknown } } | null;

/** The refusal of the first such call in a JSON-RPC body (one message or a batch), or null when there's none. */
export function signInRefusal(body: unknown): Response | null {
  const call = (Array.isArray(body) ? body : [body]).find((m: Message) => {
    const name = m?.method === "tools/call" ? m.params?.name : null;
    return typeof name === "string" && needsAccount(name);
  }) as Message | undefined;
  if (!call) return null;
  const header = challenge("Sign in to use this tool.");
  return Response.json(
    { jsonrpc: "2.0", id: call.id ?? null, result: { content: [{ type: "text", text: SAY }], isError: true, _meta: { "mcp/www_authenticate": [header] } } },
    { status: 401, headers: { "WWW-Authenticate": header } },
  );
}
