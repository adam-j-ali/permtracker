/**
 * permtracker.app/mcp/revoke: an app hands a token back and its connection ends (RFC 7009). The answer is 200 whether
 * or not there was one.
 */
import { fetchAction } from "convex/nextjs";

import { api } from "@convex/_generated/api";
import { answer, oauthPost, preflight, refuse } from "@/lib/connector/endpoint";

export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  return oauthPost(request, async (form) => {
    const token = form.get("token");
    if (!token) return refuse("invalid_request");
    const clientId = form.get("client_id");
    await fetchAction(api.connectorTokens.revoke, { token, ...(clientId ? { clientId } : {}) });
    return answer();
  });
}

export const OPTIONS = preflight;
