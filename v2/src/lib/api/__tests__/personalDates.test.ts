/** What describes one person is never taken from an address, and the refusal never repeats a word of it. */
import { describe, expect, it, vi } from "vitest";

import { API_PLANS } from "@convex/lib/apiPlans";

vi.mock("server-only", () => ({}));
let calls = 0;
// A key of its own each call, so the per-minute limit never answers for the route.
vi.mock("../auth", () => ({
  authenticate: async () => ({ ok: true, caller: { kind: "key", keyId: `k${++calls}`, keyHash: "h", account: "a", plan: API_PLANS.free, accountPlan: "free", paywall: false, scopes: ["read"], sandbox: false, expiresAt: null } }),
}));
vi.mock("@/lib/db/client", () => ({ rows: async () => [], one: async () => null, exec: async () => 1, rowsPaged: async () => [] }));

import { GET as byName } from "@/app/v1/dates/[calculation]/route";
import * as asylum from "@/app/v1/dates/asylum_clock/route";
import * as cspa from "@/app/v1/dates/cspa_age/route";
import * as job from "@/app/v1/dates/job_change/route";
import * as presence from "@/app/v1/dates/unlawful_presence/route";

import { BY_POST } from "../personalDates";

const ROUTES = { cspa_age: cspa, asylum_clock: asylum, unlawful_presence: presence, job_change: job };

describe.each(BY_POST)("/v1/dates/%s", (calculation) => {
  it("refuses a GET, naming the POST, without what the address carried", async () => {
    const url = `https://permtracker.app/v1/dates/${calculation}?birthDate=2006-03-10&values=filed%3D2006-03-10`;
    for (const get of [ROUTES[calculation].GET, byName]) {
      const res = await get(new Request(url), { params: Promise.resolve({ calculation }) });
      expect(res.status).toBe(400);
      const said = await res.text();
      expect(said).toContain(`POST to /v1/dates/${calculation}`);
      // The whole day: the answer's own request number can hold any four digits.
      expect(said).not.toContain("2006-03-10");
    }
  });

  it("refuses a POST that also puts something in the address", async () => {
    const res = await ROUTES[calculation].POST(new Request(`https://permtracker.app/v1/dates/${calculation}?filed=2006-03-10`, { method: "POST", body: "{}" }));
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain("2006");
  });
});

describe("POST /v1/dates/asylum_clock", () => {
  it("answers from the body", async () => {
    const res = await asylum.POST(
      new Request("https://permtracker.app/v1/dates/asylum_clock", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ filed: "2026-06-01" }) }),
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('"calculation":"asylum_clock"');
  });
});
