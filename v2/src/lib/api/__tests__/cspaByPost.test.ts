/** A child's date of birth is never taken from an address, and the refusal never repeats one. */
import { describe, expect, it, vi } from "vitest";

import { API_PLANS } from "@convex/lib/apiPlans";

vi.mock("server-only", () => ({}));
vi.mock("../auth", () => ({
  authenticate: async () => ({ ok: true, caller: { kind: "key", keyId: "k1", keyHash: "h", account: "a", plan: API_PLANS.free, accountPlan: "free", paywall: false, scopes: ["read"], sandbox: false, expiresAt: null } }),
}));
vi.mock("@/lib/db/client", () => ({ rows: async () => [], one: async () => null, exec: async () => 1, rowsPaged: async () => [] }));

import { GET as byName } from "@/app/v1/dates/[calculation]/route";
import { GET as cspa } from "@/app/v1/dates/cspa_age/route";

describe("GET /v1/dates/cspa_age", () => {
  it("is refused, naming the POST, without the date in the answer", async () => {
    const request = new Request("https://permtracker.app/v1/dates/cspa_age?birthDate=2006-03-10&values=birthDate%3D2006-03-10");
    for (const get of [cspa, byName]) {
      const res = await get(request, { params: Promise.resolve({ calculation: "cspa_age" }) });
      expect(res.status).toBe(400);
      const said = await res.text();
      expect(said).toContain("POST to /v1/dates/cspa_age");
      expect(said).not.toContain("2006");
    }
  });
});
