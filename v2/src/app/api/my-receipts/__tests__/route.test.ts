import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * GET /api/my-receipts: the sample's figures for a signed-in person's own receipts. The receipts come from Convex with
 * the person's own session, never from the request; signed out is a 401; a source that fails is named and the rest
 * still answer; nothing is cached.
 */

const token = vi.fn();
const fetchQuery = vi.fn();
vi.mock("@convex-dev/auth/nextjs/server", () => ({ convexAuthNextjsToken: () => token() }));
vi.mock("convex/nextjs", () => ({ fetchQuery: (...a: unknown[]) => fetchQuery(...a) }));

const getReceiptsLastStatus = vi.fn();
const getBlockMixAsOf = vi.fn();
const getBlockMixes = vi.fn();
const getBlockFiguresFor = vi.fn();
const getSampleMonths = vi.fn();
const getBlockReceivedSpans = vi.fn();
const getReceiptVisits = vi.fn();
const getSampleSteps = vi.fn();
const getGroupsAround = vi.fn();
vi.mock("@/lib/db/uscisSample", () => ({
  OWN_RECEIPTS_MAX: 200,
  getReceiptsLastStatus,
  getBlockMixAsOf,
  getBlockMixes,
  getBlockFiguresFor,
  getSampleMonths,
  getBlockReceivedSpans,
  getReceiptVisits,
  getSampleSteps,
  getGroupsAround,
}));

const { GET } = await import("../route");

const LIST = {
  verified: true,
  canWatch: true,
  receipts: [
    { caseId: "c1", caseLabel: "Acme", field: "i485ReceiptNumber", form: "I-485", receipt: "IOE0000000001", watch: { state: "off" } },
    { caseId: "c1", caseLabel: "Acme", field: "i140ReceiptNumber", form: "I-140", receipt: "LIN5590000001", watch: { state: "off" } },
  ],
};

const req = (q = "") => new Request(`http://localhost/api/my-receipts${q}`);

describe("GET /api/my-receipts", () => {
  beforeEach(() => {
    token.mockReset().mockResolvedValue("session-token");
    fetchQuery.mockReset().mockResolvedValue(LIST);
    getReceiptsLastStatus.mockReset().mockResolvedValue({
      IOE0000000001: { form: "I-485", grp: "waiting", status: "Case Was Received", checked_on: "2026-11-28", since_on: "2026-11-02" },
    });
    getBlockMixAsOf.mockReset().mockResolvedValue("2026-11-29");
    getBlockMixes.mockReset().mockResolvedValue({
      IOE00000: { "I-485": [{ grp: "approved", status: "", n: 90 }, { grp: "waiting", status: "Case Was Received", n: 30 }] },
    });
    getBlockFiguresFor.mockReset().mockResolvedValue({ IOE00000: { _walked_share: 1, _received_from: "2026-10-20", _received_to: "2026-11-05" } });
    getSampleMonths.mockReset().mockResolvedValue(null);
    getBlockReceivedSpans.mockReset().mockResolvedValue({});
    getReceiptVisits.mockReset().mockResolvedValue({
      source: "history",
      visits: [
        { status: "Case Was Received", grp: "waiting", firstSeen: "2026-11-02", lastSeen: "2026-11-20", uscOn: "2026-11-02" },
        { status: "Fingerprint Fee Was Received", grp: "waiting", firstSeen: "2026-11-21", lastSeen: "2026-11-28", uscOn: null },
      ],
    });
    getSampleSteps.mockReset().mockResolvedValue(null);
    getGroupsAround.mockReset().mockResolvedValue([]);
  });

  it("answers each of the account's own receipts, never cached", async () => {
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(Object.keys(body.figures).sort()).toEqual(["IOE0000000001", "LIN5590000001"]);
    expect(body.figures.IOE0000000001.seen.status).toBe("Case Was Received");
    expect(body.figures.IOE0000000001.block).toMatchObject({ block: "IOE00000", form: "I-485" });
    expect(body.figures.LIN5590000001).toMatchObject({ seen: null, block: null, form: "I-140" });
    expect(body.unreadable).toEqual([]);
    // Only the receipts Convex named for this session were read, and only the online one's block.
    expect(getReceiptsLastStatus).toHaveBeenCalledWith(["IOE0000000001", "LIN5590000001"]);
    expect(getBlockMixes).toHaveBeenCalledWith(["IOE00000"]);
  });

  it("gives each receipt the sample has seen its road, every status it held with its days", async () => {
    const body = await (await GET(req())).json();
    expect(body.roads.IOE0000000001.visits).toHaveLength(2);
    expect(body.roads.IOE0000000001.source).toBe("history");
    // A receipt the sample never saw has no road, and nothing is asked for it.
    expect(body.roads.LIN5590000001).toBeUndefined();
    expect(getReceiptVisits).toHaveBeenCalledTimes(1);
    expect(getSampleSteps).toHaveBeenCalledTimes(1);
  });

  it("asks Convex for one case's receipts when a case is named, with the session's own token", async () => {
    await GET(req("?case=abc123"));
    expect(fetchQuery).toHaveBeenCalledWith(expect.anything(), { caseId: "abc123" }, { token: "session-token" });
  });

  it("counts the numbers around a case's receipts, as counts alone, and none for the dashboard's list", async () => {
    getGroupsAround.mockResolvedValue([{ grp: "waiting", n: 4 }, { grp: "approved", n: 6 }]);
    const body = await (await GET(req("?case=abc123"))).json();
    expect(body.around.IOE0000000001).toEqual([{ grp: "approved", n: 6 }, { grp: "waiting", n: 4 }]);
    getGroupsAround.mockClear();
    expect((await (await GET(req())).json()).around).toEqual({});
    expect(getGroupsAround).not.toHaveBeenCalled();
  });

  it("is a 401 when signed out, and reads nothing", async () => {
    token.mockResolvedValue(undefined);
    const res = await GET(req());
    expect(res.status).toBe(401);
    expect(fetchQuery).not.toHaveBeenCalled();
    expect(getReceiptsLastStatus).not.toHaveBeenCalled();
  });

  it("is a 404 for a case the account can't see", async () => {
    fetchQuery.mockResolvedValue(null);
    expect((await GET(req("?case=someone-elses"))).status).toBe(404);
  });

  it("names a source it couldn't read and still answers the rest", async () => {
    getReceiptsLastStatus.mockRejectedValue(new Error("db down"));
    const body = await (await GET(req())).json();
    expect(body.unreadable).toEqual(["sample"]);
    expect(body.figures.IOE0000000001.block).not.toBeNull();
  });
});
