/**
 * Reads an authorization request (the address an app sends a person to). Pure, so the page on the server and the tests
 * judge it by one rule.
 *
 * A wrong app or return address is shown, never answered: answering would send the person wherever the request said.
 * Every other fault goes back to the app, with the issuer and its state.
 */
import { allowedRedirect, type ConnectorClient } from "./connectorClients";
import { CHALLENGE_RE, ISSUER, RESOURCE, SCOPE } from "./connectorRules";

const MAX_STATE = 2048;

export interface AuthorizationRequest {
  client: ConnectorClient;
  clientId: string;
  redirectUri: string;
  challenge: string;
  state: string | null;
}

export type ReadAuthorization =
  | { kind: "show" }
  | { kind: "redirect"; url: string }
  | { kind: "ok"; request: AuthorizationRequest };

/** The address that carries an answer back: a code, or an error's name. Always names the issuer (RFC 9207). */
export function answerUrl(redirectUri: string, answer: { code: string } | { error: string }, state: string | null): string {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(answer)) url.searchParams.set(k, v);
  if (state !== null) url.searchParams.set("state", state);
  url.searchParams.set("iss", ISSUER);
  return url.toString();
}

export function readAuthorizationRequest(params: URLSearchParams): ReadAuthorization {
  const one = (name: string) => (params.getAll(name).length === 1 ? params.get(name) : null);
  const clientId = one("client_id");
  const redirectUri = one("redirect_uri");
  const client = clientId && redirectUri ? allowedRedirect(clientId, redirectUri) : null;
  if (!client || !clientId || !redirectUri) return { kind: "show" };

  const state = one("state");
  const back = (error: string): ReadAuthorization => ({ kind: "redirect", url: answerUrl(redirectUri, { error }, state) });
  if (new Set(params.keys()).size !== [...params.keys()].length || (state?.length ?? 0) > MAX_STATE) return back("invalid_request");
  if (one("response_type") !== "code") return back("unsupported_response_type");
  const challenge = one("code_challenge");
  if (!challenge || !CHALLENGE_RE.test(challenge) || one("code_challenge_method") !== "S256") return back("invalid_request");
  if (one("resource") !== RESOURCE) return back("invalid_target");
  const scope = one("scope");
  if (scope !== null && scope !== "" && scope !== SCOPE) return back("invalid_scope");
  return { kind: "ok", request: { client, clientId, redirectUri, challenge, state } };
}
