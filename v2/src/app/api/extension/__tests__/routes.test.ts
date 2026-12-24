import { beforeEach, describe, expect, it, vi } from "vitest";

// The Chrome extension's own routes. A signed-in browser's token is checked for shape before Convex is asked, an
// expired session is refused by this server's clock, the account answer carries each saved receipt's status and each
// bulletin line, and a typed receipt's status is answered only to a signed-in browser, after Convex has charged the
// lookup, and only while its switch is on.

const fetchQuery = vi.fn();
const fetchMutation = vi.fn();
const readCase = vi.fn();
const typedSwitch = vi.hoisted(() => ({ on: false }));
const sampleReads = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("convex/nextjs", () => ({
  fetchQuery: (...a: unknown[]) => fetchQuery(...a),
  fetchMutation: (...a: unknown[]) => fetchMutation(...a),
}));
vi.mock("../../../../../extension/src/typedReceipt", () => ({
  get TYPED_RECEIPT_STATUS_ENABLED() {
    return typedSwitch.on;
  },
}));
vi.mock("@/lib/db/client", () => ({ exec: vi.fn(), rows: vi.fn(), one: vi.fn() }));
vi.mock("@/lib/api/reads", () => ({ readCase: (...a: unknown[]) => readCase(...a) }));
vi.mock("@/lib/db/uscisSample", () => ({
  getSamplePremium: async () => null,
  getReceiptLastStatus: async (r: string) => {
    sampleReads(r);
    // A read that fails: the database couldn't be reached.
    if (r === "IOE0000000099") throw new Error("sqld unreachable");
    return r === "IOE0000000012"
      ? { form: "I-485", grp: "waiting", status: "Case Was Received", checked_on: "2026-11-28", since_on: "2026-06-02", month: "2026-05" }
      : null;
  },
  getSampleMonths: async () => ({
    as_of: "2026-11-28",
    groups: [],
    by_month: {
      "2026-05": {
        "I-485": {
          counted: 812,
          walked_cases: 0,
          drawn_cases: 812,
          rest_unknown: false,
          rest_share: null,
          groups: {
            approved: { count: 100, estimated: 0, share: 0.12, low: 0.1, high: 0.14 },
            waiting: { count: 600, estimated: 0, share: 0.74, low: 0.7, high: 0.78 },
          },
        },
      },
    },
  }),
}));
vi.mock("@/lib/uscisChartsFetch", () => ({
  getUscisChartMonths: async () => [{ month: "2026-12", employment: "Final Action Dates", family: "Dates for Filing" }],
}));
vi.mock("@/lib/db/publicData", () => ({
  getFamilyBulletinSeries: async () => [
    { bulletinMonth: "2026-11", finalAction: { F2A: { mexico: "01JAN24" } }, datesForFiling: { F2A: { mexico: "01MAR25" } } },
    { bulletinMonth: "2026-12", finalAction: { F2A: { mexico: "01FEB24" } }, datesForFiling: { F2A: { mexico: "01MAR25" } } },
  ],
  getVisaBulletinSeries: async () => [
    { bulletinMonth: "2026-11", finalAction: { EB2: { india: "15JAN13" } }, datesForFiling: { EB2: { india: "01MAY13" } } },
    { bulletinMonth: "2026-12", finalAction: { EB2: { india: "01FEB13" } }, datesForFiling: { EB2: { india: "01MAY13" } } },
  ],
}));

vi.mock("@/lib/db/eoirCourts", () => {
  const figures = {
    pending: 900,
    received_by_fy: {},
    completed_by_fy: { "2026": 300 },
    median_days: null,
    outcomes: { removal: 1, protection: 0, relief: 0, voluntary_departure: 0, terminated: 0, other: 0 },
    in_absentia: null,
    represented_share: null,
    asylum: null,
  };
  return {
    getEoirCourts: async () => ({
      as_of: "2026-12-01",
      fy: 2026,
      source: {},
      national: { ...figures, decisions: 1 },
      courts: [
        { ...figures, code: "MIA", name: "MIAMI, FLORIDA", city: "MIAMI", state: "FL" },
        { ...figures, code: "ORL", name: "ORLANDO, FLORIDA", city: "ORLANDO", state: "FL", pending: 100 },
      ],
    }),
  };
});

import { resetUsageMemoryForTests } from "@/lib/api/usage";
import { GET as account, DELETE as signOut } from "../account/route";
import { POST as alerts } from "../alerts/route";
import { POST as uscis } from "../uscis/route";
import { POST as visa } from "../visa/route";
import { POST as receipt } from "../receipt/route";
import { GET as caseLookup } from "../case/route";
import { GET as bulletin } from "../bulletin/route";
import { GET as court } from "../court/route";
import { GET as figures } from "../figures/route";

const TOKEN = `pt_ext_${"a".repeat(40)}`;
const EXT = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";

function req(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Request {
  const lower = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    url,
    method: init.method ?? "GET",
    headers: { get: (n: string) => lower[n.toLowerCase()] ?? null },
    text: async () => init.body ?? "",
  } as unknown as Request;
}

const signedIn = { authorization: `Bearer ${TOKEN}`, origin: EXT, "x-real-ip": "203.0.113.9" };

const ACCOUNT = {
  email: "a@example.com",
  audience: "own-case",
  expiresAt: Date.now() + 86_400_000,
  totalCases: 1,
  truncated: false,
  alerts: null,
  cases: [
    {
      id: "c1",
      employer: "Acme Corp",
      position: "Engineer",
      beneficiary: null,
      caseNumber: "G-100-26001-123456",
      stage: "I-485",
      progress: "Filed",
      open: true,
      sample: false,
      dolStatus: "CERTIFIED",
      dolStatusSeenAt: 1,
      dolStatusFinal: true,
      watching: true,
      watchable: true,
      nextDeadline: null,
      receipts: [{ form: "I-485", receipt: "IOE0000000012" }],
      bulletinLine: { category: "EB2", country: "india" },
    },
  ],
};

beforeEach(() => {
  resetUsageMemoryForTests();
  fetchQuery.mockReset().mockResolvedValue(ACCOUNT);
  fetchMutation.mockReset().mockResolvedValue({ ok: true, message: "Done." });
  readCase.mockReset();
  sampleReads.mockReset();
  typedSwitch.on = false;
});

describe("GET /api/extension/account", () => {
  it("refuses a missing or malformed token without asking Convex", async () => {
    for (const authorization of [undefined, "Bearer pt_live_x", `Bearer ${TOKEN}x`, TOKEN]) {
      const res = await account(req("https://permtracker.app/api/extension/account", { headers: authorization ? { authorization } : {} }));
      expect(res.status).toBe(401);
    }
    expect(fetchQuery).not.toHaveBeenCalled();
  });

  it("answers the account with each saved receipt's status, month and block, and its bulletin line", async () => {
    const res = await account(req("https://permtracker.app/api/extension/account", { headers: signedIn }));
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(EXT);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { data: Record<string, unknown> };
    expect(body.data.receipts).toEqual([
      {
        receipt: "IOE0000000012",
        url: "https://permtracker.app/uscis-case-status?receipt=IOE0000000012",
        form: "I-485",
        seen: { status: "Case Was Received", group: "waiting", word: "Waiting", tint: "wait", since: "2026-06-02", checked: "2026-11-28" },
        block: { block: "IOE00000", url: "https://permtracker.app/uscis-receipt-blocks/IOE00000" },
        month: { month: "2026-05", counted: 812, approved: 0.12, waiting: 0.74 },
      },
    ]);
    expect(body.data.bulletin).toEqual({
      "EB2:india": {
        category: "EB2",
        country: "india",
        name: "EB-2, India",
        month: "2026-12",
        finalAction: "01FEB13",
        datesForFiling: "01MAY13",
        previous: { month: "2026-11", finalAction: "15JAN13", datesForFiling: "01MAY13" },
        uscisChart: "For December 2026, USCIS accepts the final-action chart for employment I-485 filings.",
      },
    });
  });

  it("calls a session past its day signed out, by this server's clock", async () => {
    fetchQuery.mockResolvedValue({ ...ACCOUNT, expiresAt: Date.now() - 1 });
    expect((await account(req("https://permtracker.app/api/extension/account", { headers: signedIn }))).status).toBe(401);
    fetchQuery.mockResolvedValue(null);
    expect((await account(req("https://permtracker.app/api/extension/account", { headers: signedIn }))).status).toBe(401);
  });

  it("signs this browser out", async () => {
    const res = await signOut(req("https://permtracker.app/api/extension/account", { method: "DELETE", headers: signedIn }));
    expect(res.status).toBe(204);
    expect(fetchMutation).toHaveBeenCalledOnce();
  });
});

describe("POST /api/extension/alerts", () => {
  const post = (body: string) => alerts(req("https://permtracker.app/api/extension/alerts", { method: "POST", headers: signedIn, body }));

  it("reads the body before asking Convex, and refuses a stop of everything at once", async () => {
    expect((await post("not json")).status).toBe(400);
    expect((await post(JSON.stringify({ do: "stop", kind: "alerts", id: "x" }))).status).toBe(400);
    expect((await post(JSON.stringify({ do: "watch", kind: "employer", number: "G-100-26001-123456" }))).status).toBe(400);
    expect(fetchMutation).not.toHaveBeenCalled();
  });

  it("watches a receipt and turns a saved case's watch off, each through its own Convex function", async () => {
    const watched = await post(JSON.stringify({ do: "watch", kind: "receipt", number: "IOE0000000012" }));
    expect(watched.status).toBe(200);
    expect(fetchMutation.mock.calls[0]![1]).toMatchObject({ kind: "receipt", number: "IOE0000000012" });
    await post(JSON.stringify({ do: "saved", caseId: "c1", enabled: false }));
    expect(fetchMutation.mock.calls[1]![1]).toMatchObject({ caseId: "c1", enabled: false });
  });

  it("says a refusal as 422 with Convex's own words", async () => {
    fetchMutation.mockResolvedValue({ ok: false, message: "That case isn't in this account." });
    const res = await post(JSON.stringify({ do: "saved", caseId: "c9", enabled: true }));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ data: { ok: false, message: "That case isn't in this account." } });
  });
});

describe("the keyless lookups", () => {
  it("looks up a case by number, refusing anything that isn't one before reading", async () => {
    readCase.mockResolvedValue({ ok: true, data: { caseNumber: "G-100-26001-123456" }, meta: { source: "DOL", asOf: null, url: "https://permtracker.app/x" } });
    expect((await caseLookup(req("https://permtracker.app/api/extension/case?number=IOE0000000012"))).status).toBe(400);
    expect(readCase).not.toHaveBeenCalled();
    const res = await caseLookup(req("https://permtracker.app/api/extension/case?number=g-100-26001-123456", { headers: { origin: EXT } }));
    expect(res.status).toBe(200);
    expect(readCase).toHaveBeenCalledExactlyOnceWith("G-100-26001-123456");
  });

  it("answers a bulletin line with this month and last, and its page", async () => {
    const res = await bulletin(req("https://permtracker.app/api/extension/bulletin?category=eb2&country=india"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { finalAction: string; uscisChart: string }; meta: { url: string } };
    expect(body.data.finalAction).toBe("01FEB13");
    expect(body.data.uscisChart).toBe("For December 2026, USCIS accepts the final-action chart for employment I-485 filings.");
    expect(body.meta.url).toBe("https://permtracker.app/visa-bulletin/categories/eb2-india");
    expect((await bulletin(req("https://permtracker.app/api/extension/bulletin?category=EB2&country=brazil"))).status).toBe(400);
  });

  it("answers a family line from the family chart, with the family page and USCIS's family choice", async () => {
    const res = await bulletin(req("https://permtracker.app/api/extension/bulletin?category=f2a&country=mexico"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      data: {
        name: "F2A, Mexico",
        finalAction: "01FEB24",
        datesForFiling: "01MAR25",
        uscisChart: "For December 2026, USCIS accepts the dates-for-filing chart for family I-485 filings.",
      },
      meta: { url: "https://permtracker.app/visa-bulletin/categories/f2a-mexico" },
    });
  });

  it("answers an immigration court with its figures and page, and names the courts a state holds", async () => {
    const ask = (name: string) => court(req(`https://permtracker.app/api/extension/court?name=${encodeURIComponent(name)}`));
    const res = await ask("Miami");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      data: { name: "Miami, Florida immigration court", rows: [{ label: "Cases waiting", value: "900" }, { value: "300" }] },
      meta: { asOf: "2026-12-01", url: "https://permtracker.app/immigration-courts/miami-florida" },
    });
    const state = await ask("Florida");
    expect(state.status).toBe(404);
    expect(((await state.json()) as { error: { message: string } }).error.message).toContain("Miami, Florida; Orlando, Florida");
    expect((await ask("")).status).toBe(400);
  });
});

describe("GET /api/extension/figures", () => {
  it("answers a premium clock in the bot's words with its page, and refuses a kind it doesn't know", async () => {
    const res = await figures(req("https://permtracker.app/api/extension/figures?kind=premium&q=I-140"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { lines: string[] }; meta: { url: string } };
    expect(body.data.lines.join(" ")).toContain("15 business days");
    expect(body.meta.url).toBe("https://permtracker.app/premium-processing");
    expect((await figures(req("https://permtracker.app/api/extension/figures?kind=court&q=Miami"))).status).toBe(400);
  });
});

describe("POST /api/extension/uscis", () => {
  const post = (body: string, headers = signedIn) => uscis(req("https://permtracker.app/api/extension/uscis", { method: "POST", headers, body }));

  it("needs a signed-in browser and a body in shape before Convex is asked", async () => {
    expect((await post(JSON.stringify({ do: "off", deleteSaved: true }), { origin: EXT } as typeof signedIn)).status).toBe(401);
    expect((await post(JSON.stringify({ do: "save", reads: [{ receipt: "x" }] }))).status).toBe(400);
    expect(fetchMutation).not.toHaveBeenCalled();
  });

  it("hands a save to the one save path and says Convex's refusal as 422", async () => {
    const reads = [{ receipt: "IOE0000000000", form: "I-485", status: "Case Was Received", receivedOn: null, updates: [] }];
    expect((await post(JSON.stringify({ do: "save", reads }))).status).toBe(200);
    expect(fetchMutation.mock.calls[0]![1]).toMatchObject({ reads });
    fetchMutation.mockResolvedValue({ ok: false, message: "Reading your USCIS account isn't open yet." });
    const res = await post(JSON.stringify({ do: "consent", version: "2026-11-29" }));
    expect(res.status).toBe(422);
  });
});

describe("POST /api/extension/visa", () => {
  const post = (body: unknown, headers = signedIn) => visa(req("https://permtracker.app/api/extension/visa", { method: "POST", headers, body: JSON.stringify(body) }));

  it("needs a signed-in browser, and refuses a body holding a person's detail before Convex is asked", async () => {
    expect((await post({ do: "save", status: "ready" }, { origin: EXT } as typeof signedIn)).status).toBe(401);
    expect((await post({ do: "save", status: "ready", passport: "X1234567" })).status).toBe(400);
    expect(fetchMutation).not.toHaveBeenCalled();
  });

  it("hands a read to the one save path, says a refusal as 422, and logs nothing from it when Convex fails", async () => {
    expect((await post({ do: "save", status: "ready", caseNumber: "ABC2026000001" })).status).toBe(200);
    expect(fetchMutation.mock.calls[0]![1]).toMatchObject({ status: "ready", caseNumber: "ABC2026000001" });
    fetchMutation.mockResolvedValue({ ok: false, message: "Not open." });
    expect((await post({ do: "save", status: "ready" })).status).toBe(422);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    fetchMutation.mockRejectedValue(new Error("args: ABC2026000001"));
    expect((await post({ do: "save", status: "ready", caseNumber: "ABC2026000001" })).status).toBe(503);
    expect(JSON.stringify(log.mock.calls)).not.toContain("ABC2026000001");
    log.mockRestore();
  });
});

describe("POST /api/extension/receipt", () => {
  const post = (body: string, headers: Record<string, string> = signedIn) =>
    receipt(req("https://permtracker.app/api/extension/receipt", { method: "POST", headers, body }));
  const charged = { ok: true, left: 49, joined: "added" };

  beforeEach(() => {
    typedSwitch.on = true;
    fetchMutation.mockResolvedValue(charged);
  });

  it("answers a typed receipt the sample has read with the site's word and colour, USCIS's words and the days", async () => {
    const res = await post(JSON.stringify({ receipt: "ioe-0000000012" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { data: Record<string, unknown>; meta: Record<string, unknown> };
    expect(body.data).toMatchObject({
      receipt: "IOE0000000012",
      url: "https://permtracker.app/uscis-case-status?receipt=IOE0000000012",
      form: "I-485",
      seen: { status: "Case Was Received", group: "waiting", word: "Waiting", tint: "wait", since: "2026-06-02", checked: "2026-11-28" },
      block: { block: "IOE00000" },
      month: { month: "2026-05", counted: 812 },
      joined: "added",
      left: 49,
    });
    expect(body.meta).toMatchObject({ asOf: "2026-11-28", url: "https://permtracker.app/uscis-case-status?receipt=IOE0000000012" });
    expect(fetchMutation.mock.calls[0]![1]).toEqual({ tokenHash: expect.stringMatching(/^[0-9a-f]{64}$/), receipt: "IOE0000000012" });
  });

  it("says a number the sample hasn't read is queued, never a status", async () => {
    const res = await post(JSON.stringify({ receipt: "IOE0000000034" }));
    const body = (await res.json()) as { data: Record<string, unknown> };
    expect(body.data).toMatchObject({ receipt: "IOE0000000034", seen: null, joined: "added" });
  });

  it("asks nothing of Convex or the sample without a signed-in browser and a receipt in shape", async () => {
    expect((await post(JSON.stringify({ receipt: "IOE0000000012" }), { origin: EXT })).status).toBe(401);
    expect((await post(JSON.stringify({ receipt: "IOE000000001" }))).status).toBe(400);
    expect((await post("not json")).status).toBe(400);
    expect(fetchMutation).not.toHaveBeenCalled();
    expect(sampleReads).not.toHaveBeenCalled();
  });

  it("reads the sample only after Convex has charged the lookup, and says each refusal plainly", async () => {
    fetchMutation.mockResolvedValueOnce({ ok: false, why: "account", resetInMs: 3_600_000 });
    const a = await post(JSON.stringify({ receipt: "IOE0000000012" }));
    expect(a.status).toBe(429);
    expect(a.headers.get("retry-after")).toBe("3600");
    expect(((await a.json()) as { error: { message: string } }).error.message).toContain("50 receipts in the last 24 hours");

    fetchMutation.mockResolvedValueOnce({ ok: false, why: "day", resetInMs: 0 });
    expect((await post(JSON.stringify({ receipt: "IOE0000000012" }))).status).toBe(429);
    fetchMutation.mockResolvedValueOnce({ ok: false, why: "signed_out", resetInMs: 0 });
    expect((await post(JSON.stringify({ receipt: "IOE0000000012" }))).status).toBe(401);
    fetchMutation.mockRejectedValueOnce(new Error("convex down"));
    expect((await post(JSON.stringify({ receipt: "IOE0000000012" }))).status).toBe(503);
    expect(sampleReads).not.toHaveBeenCalled();
  });

  it("never calls a failed read of the sample 'not checked yet'", async () => {
    const res = await post(JSON.stringify({ receipt: "IOE0000000099" }));
    expect(res.status).toBe(503);
  });

  it("answers nothing while its switch is off", async () => {
    typedSwitch.on = false;
    expect((await post(JSON.stringify({ receipt: "IOE0000000012" }))).status).toBe(404);
    expect(fetchMutation).not.toHaveBeenCalled();
  });
});
