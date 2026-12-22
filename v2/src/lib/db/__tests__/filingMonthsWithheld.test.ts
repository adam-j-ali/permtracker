import { afterAll, beforeEach, expect, it, vi } from "vitest";

/** The month counts are stored once a day: an employer withheld since the last build is in none of them. Made-up names. */

vi.mock("server-only", () => ({}));

const execute = vi.fn();
vi.mock("@libsql/client/http", () => ({ createClient: () => ({ execute }) }));

const MONTH = { month: "2026-11", filed: 9, newEmployers: 1, titles: [["Cook", 4]], employers: [["acme-widgets", "Acme Widgets Inc", 5], ["other-co", "Other Co", 4]] };

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("DATABASE_URL", "libsql://test");
  vi.stubEnv("DATABASE_AUTH_TOKEN", "t");
  vi.stubEnv("WITHHELD_EMPLOYERS", "acme-widgets|Acme Widgets Inc|Employer||4||ACME WIDGET CO");
  execute.mockImplementation(async (q: { args: unknown[] }) => {
    const json = JSON.stringify(q.args[0] === "filing_months" ? { months: ["2026-11"] } : MONTH);
    return { columns: ["json", "computed_at"], rows: [{ json, computed_at: 1 }], rowsAffected: 0 };
  });
});
afterAll(() => vi.unstubAllEnvs());

it("leaves out an employer withheld after the counts were stored, and keeps the month's total", async () => {
  const { getFilingMonths } = await import("../byTheNumbers");
  const [month] = await getFilingMonths();
  expect(JSON.stringify(month)).not.toMatch(/acme/i);
  expect(month!.employers).toEqual([["other-co", "Other Co", 4]]);
  expect(month!.filed).toBe(9);
});
