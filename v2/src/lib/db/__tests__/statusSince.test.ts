import { beforeEach, describe, expect, it, vi } from "vitest";

/** The day a listed case moved to its status, by each program's own record. A date nobody can vouch for is left out. */
const rows = vi.fn();
const one = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("react", async () => ({ ...(await vi.importActual<typeof import("react")>("react")), cache: <T,>(f: T) => f }));
vi.mock("../client", () => ({ rows: (...a: unknown[]) => rows(...a), one: (...a: unknown[]) => one(...a), exec: vi.fn() }));

const { sweepDayOf, withStatusSince } = await import("../searchStatusSince");

const day = (caseNumber: string, over: object = {}) => ({
  caseNumber, status: "ANALYST REVIEW", employer: "Acme", employerSlug: null, jobTitle: "Engineer", final: false, ...over,
});
const at = (iso: string) => Date.parse(iso);

beforeEach(() => {
  rows.mockReset();
  one.mockReset();
});

describe("withStatusSince", () => {
  it("dates a PERM case by the move its events show, and leaves out one only seen in the record's first days", async () => {
    rows.mockResolvedValue([
      { case_number: "G-1", at: at("2026-11-10T15:00:00Z"), t: "RFI ISSUED" },
      { case_number: "G-1", at: at("2026-12-01T15:00:00Z"), t: "ANALYST REVIEW" },
      { case_number: "G-2", at: at("2026-08-28T15:00:00Z"), t: "ANALYST REVIEW" },
      { case_number: "G-3", at: at("2026-12-01T15:00:00Z"), t: "RFI ISSUED" },
    ]);
    const got = await withStatusSince("perm", [day("G-1"), day("G-2"), day("G-3"), day("G-4")]);
    expect(got.map((c) => c.since)).toEqual(["2026-12-01", undefined, undefined, undefined]);
  });

  it("dates a wage request by its row's stamp, and says or earlier when it never changed", async () => {
    rows.mockResolvedValue([
      { case_number: "P-1", current_status: "IN PROCESS", is_final: 0, first_seen_at: "2026-09-03", last_checked_at: "2026-11-16T14:00:00Z" },
      { case_number: "P-2", current_status: "IN PROCESS", is_final: 0, first_seen_at: "2026-09-03T14:00:00Z", last_checked_at: "2026-09-03T14:00:00Z" },
    ]);
    const got = await withStatusSince("pwd", [day("P-1"), day("P-2")]);
    expect(got[0]).toMatchObject({ since: "2026-11-16" });
    expect(got[0]!.sinceOrEarlier).toBeUndefined();
    expect(got[1]).toMatchObject({ since: "2026-09-03", sinceOrEarlier: true });
  });

  it("asks nothing for a case with DOL's own decided day, and keeps the list when the read fails", async () => {
    const decided = [day("G-9", { final: true, decided: "2026-10-01" })];
    expect(await withStatusSince("perm", decided)).toEqual(decided);
    expect(rows).not.toHaveBeenCalled();
    rows.mockRejectedValue(new Error("down"));
    expect(await withStatusSince("perm", [day("G-1")])).toEqual([day("G-1")]);
  });
});

describe("sweepDayOf", () => {
  it("is the sweep's Eastern day, and nothing once the sweep is over eight days old", async () => {
    vi.useFakeTimers({ now: at("2026-12-22T12:00:00Z") });
    try {
      one.mockResolvedValue({ computed_at: at("2026-12-22T02:30:00Z") });
      expect(await sweepDayOf("perm")).toBe("2026-12-21");
      one.mockResolvedValue({ computed_at: at("2026-12-10T02:30:00Z") });
      expect(await sweepDayOf("pwd")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
