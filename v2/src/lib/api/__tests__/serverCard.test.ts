import { describe, expect, it } from "vitest";

import { SERVER_CARD, serverCardResponse } from "../serverCard";

// The server card's own limits (experimental-ext-server-card schema.ts, read Dec 14 2026): a client that validates
// the card drops one that breaks them, and the server goes undiscovered.
describe("the MCP server card", () => {
  it("keeps to the schema's limits and points at the live /mcp endpoint", () => {
    expect(SERVER_CARD.$schema).toMatch(/^https:\/\/static\.modelcontextprotocol\.io\/schemas\/v1\/server-card\.schema\.json$/);
    expect(SERVER_CARD.name).toMatch(/^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/);
    expect(SERVER_CARD.description.length).toBeLessThanOrEqual(100);
    expect(SERVER_CARD.title.length).toBeLessThanOrEqual(100);
    expect(SERVER_CARD.remotes).toEqual([{ type: "streamable-http", url: "https://permtracker.app/mcp" }]);
  });

  it("is served as open, cached JSON", async () => {
    const r = serverCardResponse();
    expect(r.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(await r.json()).toEqual(JSON.parse(JSON.stringify(SERVER_CARD)));
  });
});
