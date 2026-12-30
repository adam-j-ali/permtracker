/**
 * The apps that may ask to sign in, and the only addresses each may be answered at.
 *
 * Each app names itself by the address of its published client document. We keep our own copy of what those documents
 * say and never fetch an address a caller names. `scripts/check_connector_clients.py` reads the documents each morning
 * and says when one changes (read Dec 29 2026).
 */

export interface ConnectorClient {
  /** Our own name for the app, never the document's. */
  name: string;
  /** True when the answer goes to a program on the person's own computer. */
  loopback: boolean;
}

interface Listed {
  name: string;
  clientId: string;
  redirects: readonly string[];
}

export const LISTED_CLIENTS: readonly Listed[] = [
  {
    name: "ChatGPT",
    clientId: "https://chatgpt.com/oauth/client.json",
    redirects: ["https://chatgpt.com/connector_platform_oauth_redirect"],
  },
  {
    name: "Claude",
    clientId: "https://claude.ai/oauth/mcp-oauth-client-metadata",
    redirects: ["https://claude.ai/api/mcp/auth_callback"],
  },
  {
    name: "Claude Code",
    clientId: "https://claude.ai/oauth/claude-code-client-metadata",
    redirects: ["http://localhost/callback", "http://127.0.0.1/callback"],
  },
];

/** ChatGPT's other shape: one document and one address for each connection, sharing an id. */
const PER_CONNECTION = /^https:\/\/chatgpt\.com\/oauth\/([A-Za-z0-9_-]{1,128})\/client\.json$/;
/** RFC 8252: a program on this computer listens on a port it picks, so the port is left out of the match. */
const PORT = /^(http:\/\/(?:localhost|127\.0\.0\.1)):\d{1,5}(?=\/)/;
const ON_THIS_COMPUTER = /^http:\/\/(?:localhost|127\.0\.0\.1)\//;

/** The app behind this client id when it may be answered at this address; null for anything else. */
export function allowedRedirect(clientId: string, redirectUri: string): ConnectorClient | null {
  const listed = LISTED_CLIENTS.find((c) => c.clientId === clientId);
  if (!listed) {
    const id = PER_CONNECTION.exec(clientId)?.[1];
    return id && redirectUri === `https://chatgpt.com/connector/oauth/${id}` ? { name: "ChatGPT", loopback: false } : null;
  }
  const plain = redirectUri.replace(PORT, "$1");
  if (!listed.redirects.includes(plain)) return null;
  return { name: listed.name, loopback: ON_THIS_COMPUTER.test(plain) };
}

/** The listed app's name, or null for a client id that isn't one of ours. */
export function clientName(clientId: string): string | null {
  return LISTED_CLIENTS.find((c) => c.clientId === clientId)?.name ?? (PER_CONNECTION.test(clientId) ? "ChatGPT" : null);
}
