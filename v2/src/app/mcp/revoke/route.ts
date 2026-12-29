/**
 * permtracker.app/mcp/revoke: an app hands a token back and its connection ends (RFC 7009). The answer is 200 whether
 * or not there was one.
 */
import { answer, oauthPost, preflight, refuse } from "@/lib/connector/endpoint";
import { handBack } from "@/lib/connector/tokens";

export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  return oauthPost(request, async (form) => {
    const token = form.get("token");
    if (!token) return refuse("invalid_request");
    const clientId = form.get("client_id");
    await handBack({ token, ...(clientId ? { clientId } : {}) });
    return answer();
  });
}

export const OPTIONS = preflight;
