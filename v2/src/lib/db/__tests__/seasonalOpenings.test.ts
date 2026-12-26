import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const rows = vi.fn<(sql: string, args?: unknown[]) => Promise<unknown[]>>();
vi.mock("../client", () => ({ one: vi.fn(), rows, exec: vi.fn() }));

const { seasonalOpenings } = await import("../seasonalOpenings");
const match = { where: "employer_slug IN (?)", args: ["acme"] };

describe("an employer's seasonal openings", () => {
  it("throws when the read fails, so a failure is never shown as no openings", async () => {
    rows.mockRejectedValueOnce(new Error("database away"));
    await expect(seasonalOpenings(match, "2026-12-26")).rejects.toThrow("database away");
  });

  it("keeps only the jobs still taking applications that day", async () => {
    rows.mockResolvedValueOnce([
      { case_number: "H-300-1", visa: "H-2A", begin_date: "2026-04-20", end_date: "2027-02-20" },
      { case_number: "H-300-2", visa: "H-2A", begin_date: "2026-12-01", end_date: "2027-03-01", workers: "4" },
    ]);
    const got = await seasonalOpenings(match, "2026-12-26");
    expect(got.map((o) => [o.caseNumber, o.applyBy, o.workers])).toEqual([["H-300-2", "2027-01-15", 4]]);
  });
});
