import { API_BASE, DEVELOPERS_URL, MCP_URL, STATUS_URL } from "@/lib/api/addresses";

export const dynamic = "force-static";

/** The status page, for people: whether the site is running and each source behind the answers is current. */
const STATUS_PAGE = { href: STATUS_URL, type: "text/html", title: "Site status and each source's freshness" };

/**
 * /.well-known/api-catalog (RFC 9727): where a program that has only the site's name finds its API. One entry,
 * the /v1 API, with links to its OpenAPI document, its docs, its health check (first: the machine answer) and the
 * status page, and its terms, and a second entry for the assistant server.
 */
export function GET(): Response {
  const linkset = {
    linkset: [
      {
        anchor: API_BASE,
        "service-desc": [
          { href: `${API_BASE}/openapi.json`, type: "application/json", title: "OpenAPI 3.1 description" },
          { href: `${API_BASE}/postman.json`, type: "application/json", title: "Postman collection" },
        ],
        "service-doc": [{ href: DEVELOPERS_URL, type: "text/html", title: "Developer page" }],
        status: [{ href: `${API_BASE}/health`, type: "application/json" }, STATUS_PAGE],
        "terms-of-service": [{ href: "https://permtracker.app/api-terms", type: "text/html" }],
      },
      {
        anchor: MCP_URL,
        "service-doc": [{ href: `${DEVELOPERS_URL}#assistants`, type: "text/html", title: "Model Context Protocol server: the same reads as assistant tools" }],
        // The server card (SEP-2127), the extension's own description of the server before a client connects.
        "service-desc": [{ href: `${MCP_URL}/server-card`, type: "application/json", title: "MCP server card" }],
        status: [STATUS_PAGE],
      },
    ],
  };
  return new Response(JSON.stringify(linkset), {
    headers: {
      "Content-Type": 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
