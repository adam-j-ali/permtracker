/**
 * The MCP server card (SEP-2127, the experimental-ext-server-card schema, read Dec 14 2026): static, public facts
 * about the remote MCP server at /mcp, so an AI client can find it before connecting. Served at /mcp/server-card (the
 * extension's recommended place) and /.well-known/mcp/server-card.json. By the extension's rules it names no tools,
 * capabilities or credentials: those are negotiated live.
 */
import { API_VERSION } from "./openapi";

export const SERVER_CARD = {
  $schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
  name: "app.permtracker/permtracker",
  version: API_VERSION,
  title: "PERM Tracker",
  description: "U.S. immigration records: PERM, wage requests, H-1B LCAs, the visa bulletin and USCIS figures.",
  websiteUrl: "https://permtracker.app/developers/mcp",
  repository: { url: "https://github.com/adam-j-ali/permtracker", source: "github" },
  remotes: [{ type: "streamable-http", url: "https://permtracker.app/mcp" }],
} as const;

/** The card as a response: JSON, open to any site, cached for an hour. */
export function serverCardResponse(): Response {
  return new Response(JSON.stringify(SERVER_CARD, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      // A document for directories and assistants, open to them in robots.ts, never a search result.
      "X-Robots-Tag": "noindex",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
