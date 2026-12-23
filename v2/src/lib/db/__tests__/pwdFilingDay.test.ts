import { beforeEach, describe, expect, it, vi } from "vitest";

/** The day a wage request found by a lookup is stored as filed: DOL's submitted time read in Eastern time. */

vi.mock("server-only", () => ({}));
const exec = vi.fn<(sql: string, args?: unknown[]) => Promise<number>>();
vi.mock("../client", () => ({ rows: vi.fn(async () => []), one: vi.fn(async () => ({ n: 1 })), exec, rowsPaged: vi.fn() }));

const { pwd } = await import("../pwdCases");
const { lca } = await import("../lcaCases");

const dol = (caseNumber: string, submittedDate: string | null) =>
  vi.fn(async () =>
    new Response(JSON.stringify({ value: [{ caseNumber, caseStatus: "IN PROCESS", employerName: "Acme Test Company", jobTitle: "Tester", visaType: "PERM", submittedDate }] }), {
      headers: { "content-type": "application/json" },
    }),
  ) as unknown as typeof fetch;

beforeEach(() => {
  exec.mockReset();
  exec.mockResolvedValue(1);
});

const filedOn = async (program: typeof pwd, number: string, submitted: string | null) => {
  const { row } = await program.discoverOutcome(number, dol(number, submitted), new Date("2026-10-02T15:00:00Z"));
  const insert = exec.mock.calls.find(([sql]) => sql.includes("INSERT OR IGNORE INTO"));
  expect(insert?.[1]?.[1]).toBe(row?.filingDate);
  return row?.filingDate;
};

describe("a wage request's filing day", () => {
  it("is the Eastern day of DOL's submitted time, so an evening filing isn't a day late", async () => {
    expect(await filedOn(pwd, "P-100-26275-000101", "2026-10-02T01:30:00.26Z")).toBe("2026-10-01");
  });

  it("is the printed day for a filing in working hours", async () => {
    expect(await filedOn(pwd, "P-100-26275-000102", "2026-10-02T14:30:00Z")).toBe("2026-10-02");
  });

  it("is the number's own day when DOL gives no time", async () => {
    expect(await filedOn(pwd, "P-100-26275-000103", null)).toBe("2026-10-02");
  });

  it("leaves an LCA on its number's day, as its ingest stores it", async () => {
    expect(await filedOn(lca, "I-200-26275-000104", "2026-10-02T01:30:00.26Z")).toBe("2026-10-02");
  });
});
