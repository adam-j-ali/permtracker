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
vi.mock("@/lib/db/lcaCases", () => ({ lookupLcaCaseOutcome: vi.fn(), lookupLcaDisclosed: vi.fn(), readLcaPay: vi.fn() }));
vi.mock("@/lib/db/pwdCases", () => ({ lookupPwdCaseOutcome: vi.fn() }));

const seasonalLive = vi.fn();
const seasonalFile = vi.fn();
vi.mock("@/lib/db/seasonalCases", () => ({
  lookupSeasonalCaseOutcome: (...a: unknown[]) => seasonalLive(...a),
  lookupSeasonalRecord: (...a: unknown[]) => seasonalFile(...a),
}));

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

  it("fills an H-2 or CW-1 number: DOL's status, and the certified day only once its file holds it", async () => {
    seasonalLive.mockResolvedValue({ row: { status: "FULL CERTIFICATION", filingDate: "2026-11-02", employerName: "Acme Farms", firstSeenAt: "2026-12-01" } });
    seasonalFile.mockResolvedValue(null);
    const first = (await (await ask("H-300-26306-123456")).json()) as { record: Record<string, unknown> };
    expect(first.record).toMatchObject({ outcome: "FULL CERTIFICATION", filed: "2026-11-02", employer: "Acme Farms" });
    expect(first.record.decided).toBeUndefined();
    expect(first.record.seenDecided).toBeUndefined();
    seasonalFile.mockResolvedValue({ status: "Determination Issued - Certification", receivedDate: "2026-11-02", decisionDate: "2026-11-25" });
    const later = (await (await ask("C-500-26306-123456")).json()) as { record: Record<string, unknown> };
    expect(later.record.decided).toBe("2026-11-25");
  });
});
