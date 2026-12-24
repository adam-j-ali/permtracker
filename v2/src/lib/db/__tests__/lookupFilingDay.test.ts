import { beforeEach, describe, expect, it, vi } from "vitest";

/** The day a DOL case found by a lookup is stored as filed: DOL's submitted time read in Eastern time. */

vi.mock("server-only", () => ({}));
const exec = vi.fn<(sql: string, args?: unknown[]) => Promise<number>>();
vi.mock("../client", () => ({ rows: vi.fn(async () => []), one: vi.fn(async () => ({ n: 1 })), exec, rowsPaged: vi.fn() }));

const { toFlagRow } = await import("../flagCases");
const { pwd } = await import("../pwdCases");
const { lca } = await import("../lcaCases");
const { seasonal } = await import("../seasonalCases");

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

describe("a looked-up case's filing day", () => {
  it("is the Eastern day of DOL's submitted time, so an evening filing isn't a day late", async () => {
    expect(await filedOn(pwd, "P-100-26275-000101", "2026-10-02T01:30:00.26Z")).toBe("2026-10-01");
  });

  it("is the printed day for a filing in working hours", async () => {
    expect(await filedOn(pwd, "P-100-26275-000102", "2026-10-02T14:30:00Z")).toBe("2026-10-02");
  });

  it("is the number's own day when DOL gives no time", async () => {
    expect(await filedOn(pwd, "P-100-26275-000103", null)).toBe("2026-10-02");
  });

  it("is the same rule for an LCA and an H-2B application", async () => {
    expect(await filedOn(lca, "I-200-26275-000104", "2026-10-02T01:30:00.26Z")).toBe("2026-10-01");
    exec.mockClear();
    expect(await filedOn(seasonal, "H-400-26275-000105", "2026-10-02T01:30:00.26Z")).toBe("2026-10-01");
  });

  it("is never the number's day on an H-2A application, whose number is its job order's", async () => {
    expect(await filedOn(seasonal, "H-300-26250-000106", "2026-10-02T01:30:00.26Z")).toBe("2026-10-01");
    exec.mockClear();
    expect(await filedOn(seasonal, "H-300-26250-000107", null)).toBeNull();
  });
});

describe("a stored case's filing day", () => {
  const stored = (case_number: string, submitted_date: string | null, filing_date: string) =>
    toFlagRow({
      case_number, filing_date, submitted_date, current_status: "IN PROCESS", is_final: 0, employer_name: null,
      employer_slug: null, job_title: null, visa_type: null, first_seen_at: null, last_checked_at: null,
    }).filingDate;

  it("reads DOL's submitted time over the day the row was stored with", () => {
    expect(stored("H-300-26250-000106", "2026-10-02T14:30:00Z", "2026-09-07")).toBe("2026-10-02");
    expect(stored("I-200-26275-000104", "2026-10-02T01:30:00.26Z", "2026-10-02")).toBe("2026-10-01");
    expect(stored("I-200-26275-000104", null, "2026-10-02")).toBe("2026-10-02");
  });
});
