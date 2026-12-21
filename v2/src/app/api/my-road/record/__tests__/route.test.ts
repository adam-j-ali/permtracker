import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * GET /api/my-road/record: DOL's public record for a number someone put on their own road. A decision DOL's file
 * doesn't hold yet comes back as the day our checks saw it (seenDecided), never as the decision's day: that day can be
 * later than DOL's, and the I-140's 180 days run from the certification.
 */

vi.mock("server-only", () => ({}));
vi.mock("@convex-dev/auth/nextjs/server", () => ({ isAuthenticatedNextjs: async () => true }));
const lookupCase = vi.fn();
vi.mock("@/lib/db/caseLookup", () => ({ lookupCase: (...a: unknown[]) => lookupCase(...a) }));
const one = vi.fn();
vi.mock("@/lib/db/client", () => ({ one: (...a: unknown[]) => one(...a) }));
vi.mock("@/lib/db/lcaCases", () => ({ lookupLcaCaseOutcome: vi.fn(), lookupLcaDisclosed: vi.fn() }));
vi.mock("@/lib/db/pwdCases", () => ({ lookupPwdCaseOutcome: vi.fn() }));

const { GET } = await import("../route");
const ask = (n: string) => GET(new Request(`https://permtracker.app/api/my-road/record?case=${n}`));

describe("GET /api/my-road/record", () => {
  beforeEach(() => {
    lookupCase.mockReset();
    one.mockReset();
  });

  it("gives the day our checks saw a certification as seenDecided, never as the decision's day", async () => {
    lookupCase.mockResolvedValue({ live: { status: "CERTIFIED", isFinal: true, filingDate: "2026-05-28", employerName: "Acme" }, decided: null });
    one.mockResolvedValue({ at: Date.parse("2026-12-19T15:00:00Z") });
    const body = (await (await ask("G-200-26148-958224")).json()) as { record: Record<string, unknown> };
    expect(body.record.decided).toBeUndefined();
    expect(body.record.seenDecided).toBe("2026-12-19");
  });

  it("gives DOL's own decision day as decided once its file holds it", async () => {
    lookupCase.mockResolvedValue({
      live: { status: "CERTIFIED", isFinal: true, filingDate: "2026-05-28" },
      decided: { decisionDate: "2026-12-18T00:00:00", status: "certified", receivedDate: "2026-05-28" },
    });
    const body = (await (await ask("G-200-26148-958224")).json()) as { record: Record<string, unknown> };
    expect(body.record.decided).toBe("2026-12-18");
    expect(body.record.seenDecided).toBeUndefined();
    expect(one).not.toHaveBeenCalled();
  });
});
