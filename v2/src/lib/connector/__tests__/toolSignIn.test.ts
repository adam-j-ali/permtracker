/**
 * What each tool says about signing in, and the refusal of a call that needs it. Both halves are answered at once:
 * the HTTP 401 one app starts sign-in from, and the `_meta` on the result the other one reads.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { SCOPE } from "@convex/lib/connectorRules";

let open = false;
vi.mock("@/lib/connector/open", () => ({ connectorOpen: async () => open }));

vi.resetModules();
vi.stubEnv("RECEIPT_LOOKUP_API_OPEN", "on");
const { POST } = await import("@/app/mcp/route");
afterAll(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});
beforeEach(() => {
  open = true;
});

const rpc = (method: string, params: object = {}) =>
  POST(
    new Request("https://permtracker.app/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 7, method, params }),
    }),
  );
const result = async (res: Response) => {
  const text = await res.text();
  const line = text.split("\n").find((l) => l.startsWith("data: "));
  return JSON.parse(line ? line.slice(6) : text).result;
};
type Tool = { name: string; description: string; _meta?: { securitySchemes?: unknown } };
const tools = async (): Promise<Tool[]> => (await result(await rpc("tools/list"))).tools;
const RECEIPT = { name: "get_receipt_status", arguments: { receipt: "LIN3512312345" } };

describe("while apps may sign in", () => {
  it("says of every tool what it needs, within the list's size limit", async () => {
    const list = await tools();
    const oauth = { type: "oauth2", scopes: [SCOPE] };
    for (const t of list) expect(t._meta?.securitySchemes, t.name).toEqual(t.name === "get_receipt_status" ? [oauth] : [{ type: "noauth" }, oauth]);
    expect(list.find((t) => t.name === "get_receipt_status")!.description).toContain("sign-in");
    expect(JSON.stringify(list).length).toBeLessThan(30_000);
  });

  it("answers the receipt tool without a sign-in with a 401 and the result's own challenge", async () => {
    for (const name of ["get_receipt_status"]) {
      const res = await rpc("tools/call", { ...RECEIPT, name });
      expect(res.status).toBe(401);
      const header = res.headers.get("www-authenticate")!;
      expect(header).toContain('resource_metadata="https://permtracker.app/.well-known/oauth-protected-resource/mcp"');
      expect(header).toContain(`scope="${SCOPE}"`);
      expect(header).toContain('error="invalid_token"');
      const body = await res.json();
      expect(body).toMatchObject({ jsonrpc: "2.0", id: 7, result: { isError: true, _meta: { "mcp/www_authenticate": [header] } } });
      expect(JSON.stringify(body)).not.toContain("3512312345");
    }
  });

  it("leaves every other call without a sign-in as it was", async () => {
    expect((await rpc("tools/call", { name: "no_such_tool", arguments: {} })).status).toBe(200);
    expect((await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "c", version: "1" } })).status).toBe(200);
  });
});

describe("while they may not", () => {
  it("says nothing about signing in, anywhere", async () => {
    open = false;
    const list = await tools();
    for (const t of list) expect(t._meta).toBeUndefined();
    expect(list.find((t) => t.name === "get_receipt_status")!.description).toContain("Needs a free API key.");
    const res = await rpc("tools/call", RECEIPT);
    expect([res.status, res.headers.get("www-authenticate")]).toEqual([200, null]);
    expect((await result(res)).content[0].text).toContain("This needs a free key.");
  });
});
