/**
 * The two discovery documents an app reads before it signs anyone in (RFC 9728, RFC 8414), and the 401 that points it
 * at them.
 */
import "server-only";

import { ISSUER, RESOURCE, SCOPE } from "@convex/lib/connectorRules";
import { connectorOpen } from "./open";

export const RESOURCE_METADATA_URL = `${ISSUER}/.well-known/oauth-protected-resource/mcp`;

export const AUTHORIZATION_SERVER = {
  issuer: ISSUER,
  authorization_endpoint: `${ISSUER}/connect-app`,
  token_endpoint: `${RESOURCE}/token`,
  revocation_endpoint: `${RESOURCE}/revoke`,
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  revocation_endpoint_auth_methods_supported: ["none"],
  scopes_supported: [SCOPE],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
};

export const PROTECTED_RESOURCE = {
  resource: RESOURCE,
  authorization_servers: [ISSUER],
  scopes_supported: [SCOPE],
  bearer_methods_supported: ["header"],
  resource_name: "PERM Tracker",
  resource_documentation: `${ISSUER}/developers/mcp`,
};

/** The WWW-Authenticate value on a call that needs a sign-in. `description` has no double quotes. */
export function challenge(description: string): string {
  return `Bearer error="invalid_token", error_description="${description}", resource_metadata="${RESOURCE_METADATA_URL}", scope="${SCOPE}"`;
}

const HEADERS = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

/** A document that exists only while apps may sign in. */
export async function discovery(document: object): Promise<Response> {
  const open = await connectorOpen();
  if (open) return Response.json(document, { headers: HEADERS });
  return new Response(null, { status: open === false ? 404 : 503, headers: HEADERS });
}
