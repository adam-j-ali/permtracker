import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * POST /api/account-numbers: the statuses of a signed-in person's own numbers. The numbers come from Convex with the
 * person's own session, never from the request; signed out is a 401; a number whose read failed is left out, never said
 * to have no record; nothing is cached.
 */

const token = vi.fn();
const fetchQuery = vi.fn();
vi.mock("@convex-dev/auth/nextjs/server", () => ({ convexAuthNextjsToken: () => token() }));
vi.mock("convex/nextjs", () => ({ fetchQuery: (...a: unknown[]) => fetchQuery(...a) }));

const readCases = vi.fn();
const getReceiptsLastStatus = vi.fn();
vi.mock("@/lib/api/reads", () => ({ readCases }));
vi.mock("@/lib/db/searchStatusSince", () => ({ statusSinceOf: async () => new Map([["P-100-23001-654321", { since: "2024-02-01" }]]) }));
vi.mock("@/lib/db/uscisSample", () => ({ getReceiptsLastStatus }));

const { POST } = await import("../route");

const post = (body: unknown) => POST(new Request("http://localhost/api/account-numbers", { method: "POST", body: JSON.stringify(body) }));
const row = (kind: string, number: string, live: unknown = null) => ({ kind, number, live });

describe("POST /api/account-numbers", () => {
  beforeEach(() => {
    token.mockReset().mockResolvedValue("session-token");
    fetchQuery.mockReset().mockResolvedValue({
      rows: [
        row("case", "G-100-23213-123456", { status: "CERTIFIED", since: null }),
        row("case", "P-100-23001-654321"),
        row("case", "I-200-26001-000001"),
        row("case", "G-100-24001-999999"),
        row("receipt", "LIN5590000001"),
        row("visa", "MNL2026000001"),
      ],
    });
    readCases.mockReset().mockResolvedValue(
      new Map<string, unknown>([
        ["P-100-23001-654321", { ok: true, data: { status: "DETERMINATION ISSUED", decision: {} } }],
        ["I-200-26001-000001", { ok: false, status: 404, code: "not_found" }],
        ["G-100-24001-999999", { ok: false, status: 503, code: "unavailable" }],
      ]),
    );
    getReceiptsLastStatus.mockReset().mockResolvedValue({});
  });

  it("refuses a signed-out request before anything is read", async () => {
    token.mockResolvedValue(undefined);
    expect((await post({ page: 1, perPage: 10 })).status).toBe(401);
    expect(fetchQuery).not.toHaveBeenCalled();
    expect(readCases).not.toHaveBeenCalled();
  });

  it("reads only the numbers the session's own list holds, whatever the request names", async () => {
    const res = await post({ page: 1, perPage: 10, search: "acme", numbers: ["G-100-20001-000001"] });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(fetchQuery.mock.calls[0]!.slice(1)).toEqual([{ search: "acme", page: 1, perPage: 10 }, { token: "session-token" }]);
    expect((readCases.mock.calls[0]![0] as { caseNumber: string }[]).map((r) => r.caseNumber)).toEqual(["P-100-23001-654321", "I-200-26001-000001", "G-100-24001-999999"]);
    expect(getReceiptsLastStatus).toHaveBeenCalledWith(["LIN5590000001"]);
  });

  it("tells a number with no record from one that couldn't be read", async () => {
    const said = await (await post({ page: 1, perPage: 10 })).json();
    expect(said).toEqual({
      dol: { "P-100-23001-654321": { status: "DETERMINATION ISSUED", since: "2024-02-01" }, "I-200-26001-000001": null },
      receipts: { LIN5590000001: null },
    });
    getReceiptsLastStatus.mockRejectedValue(new Error("down"));
    expect((await (await post({ page: 1, perPage: 10 })).json()).receipts).toEqual({});
  });
});
