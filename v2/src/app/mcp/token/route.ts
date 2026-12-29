/**
 * permtracker.app/mcp/token: a code or a refresh token, traded for new tokens (RFC 6749, PKCE RFC 7636, resource
 * RFC 8707). The rules are Convex's (convex/connectorTokens.ts). Under /mcp, which the front door's automatic defense
 * leaves alone.
 */
import { fetchAction } from "convex/nextjs";

import { api } from "@convex/_generated/api";
import { clientName } from "@convex/lib/connectorClients";
import { RESOURCE, SCOPE } from "@convex/lib/connectorRules";
import { answer, oauthPost, preflight, refuse } from "@/lib/connector/endpoint";

export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  return oauthPost(request, async (form) => {
    const grant = form.get("grant_type");
    if (!grant) return refuse("invalid_request");
    if (grant !== "authorization_code" && grant !== "refresh_token") return refuse("unsupported_grant_type");
    const clientId = form.get("client_id");
    if (!clientId) return refuse("invalid_request");
    if (clientName(clientId) === null) return refuse("invalid_client");
    if (form.get("resource") !== RESOURCE) return refuse("invalid_target");

    let result;
    if (grant === "authorization_code") {
      const [code, verifier, redirectUri] = [form.get("code"), form.get("code_verifier"), form.get("redirect_uri")];
      if (!code || !verifier || !redirectUri) return refuse("invalid_request");
      result = await fetchAction(api.connectorTokens.exchange, { code, verifier, clientId, redirectUri, resource: RESOURCE });
    } else {
      const refreshToken = form.get("refresh_token");
      if (!refreshToken) return refuse("invalid_request");
      result = await fetchAction(api.connectorTokens.refresh, { refreshToken, clientId, resource: RESOURCE });
    }
    if (!result.ok) return refuse(result.error);
    return answer({ access_token: result.access, token_type: "Bearer", expires_in: result.expiresIn, refresh_token: result.refresh, scope: SCOPE });
  });
}

export const OPTIONS = preflight;
