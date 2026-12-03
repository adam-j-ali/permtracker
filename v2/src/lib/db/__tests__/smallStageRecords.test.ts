import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The rarest review stages, printed row by row on /perm-rfi-audit.
 *
 * The stage sizes are counted from the stage index alone, so the count never reads the
 * table: the old count read the employer of every pending case (about 80,000) to leave out
 * DOL's test record, 1.7 s on a quiet night and 13 s under load (Sentry, Dec 2 2026). The
 * test record is left out of the rows instead, and a stage is kept only while its real
 * rows stay under the line.
 *
 * Runs the real SQL on an in-memory SQLite with the server's own index.
 */

vi.mock("server-only", () => ({}));

let db: DatabaseSync;
const sqls: string[] = [];
const params: unknown[][] = [];

vi.mock("../client", () => ({
  rows: async (sql: string, args: unknown[] = []) => {
    sqls.push(sql);
    params.push(args);
    return db.prepare(sql).all(...(args as (string | number | null)[]));
  },
  one: vi.fn(),
  exec: vi.fn(),
  turso: () => ({}),
}));

const FIXTURE = "bah-test-company-name";
let n = 0;

function add(status: string, count: number, opts: { employer?: string; isFinal?: 0 | 1; day?: string } = {}) {
  const insert = db.prepare(
    "INSERT INTO perm_case_status (case_number, current_status, is_final, employer_name, job_title, filing_date) " +
      "VALUES (?, ?, ?, ?, ?, ?)",
  );
  for (let i = 0; i < count; i++) {
    n += 1;
    insert.run(`G-100-25001-${String(n).padStart(6, "0")}`, status, opts.isFinal ?? 0, opts.employer ?? `Employer ${n}`,
      "Engineer", opts.day ?? `2025-0${(i % 9) + 1}-15`);
  }
}

beforeEach(() => {
  vi.resetModules();
  sqls.length = 0;
  params.length = 0;
  n = 0;
  db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE perm_case_status (case_number TEXT PRIMARY KEY, current_status TEXT, is_final INTEGER,
             employer_name TEXT, job_title TEXT, filing_date TEXT)`);
  db.exec("CREATE INDEX case_status_stage ON perm_case_status (current_status, is_final, filing_date)");
});

describe("getSmallStageRecords", () => {
  it("prints every pending case at a stage under the line, and no stage at or over it", async () => {
    add("SUPERVISED RECRUITMENT", 3);
    add("ANALYST REVIEW", 25);
    add("SUPERVISED RECRUITMENT", 4, { isFinal: 1 });
    const { getSmallStageRecords, SMALL_STAGE_MAX } = await import("../rfi");
    const got = await getSmallStageRecords();
    expect(SMALL_STAGE_MAX).toBe(20);
    expect(got.map((r) => r.status)).toEqual(Array(3).fill("SUPERVISED RECRUITMENT"));
  });

  it("leaves DOL's test record out of the rows and out of the stage's size", async () => {
    add("REQUEST FOR REVIEW", 19);
    add("REQUEST FOR REVIEW", 3, { employer: FIXTURE });
    add("RFI ISSUED", 20);
    add("RFI ISSUED", 1, { employer: FIXTURE });
    add("PENDING AUDIT RESPONSE", 1, { employer: FIXTURE });
    const { getSmallStageRecords } = await import("../rfi");
    const got = await getSmallStageRecords();
    expect(got).toHaveLength(19);
    expect(new Set(got.map((r) => r.status))).toEqual(new Set(["REQUEST FOR REVIEW"]));
    expect(got.some((r) => r.employer === FIXTURE)).toBe(false);
  });

  it("orders by stage, then filing day", async () => {
    add("BALCA APPEALS", 1, { day: "2025-03-01" });
    add("BALCA APPEALS", 1, { day: "2025-01-01" });
    add("APPLICATION ON HOLD", 1, { day: "2025-06-01" });
    const { getSmallStageRecords } = await import("../rfi");
    const got = await getSmallStageRecords();
    expect(got.map((r) => `${r.status} ${r.filingMonth}`)).toEqual([
      "APPLICATION ON HOLD 2025-06",
      "BALCA APPEALS 2025-01",
      "BALCA APPEALS 2025-03",
    ]);
  });

  it("sizes the stages from the stage index alone, never the table", async () => {
    add("SUPERVISED RECRUITMENT", 3);
    const { getSmallStageRecords } = await import("../rfi");
    await getSmallStageRecords();
    expect(sqls).toHaveLength(1);
    const plan = db
      .prepare(`EXPLAIN QUERY PLAN ${sqls[0]}`)
      .all(...(params[0] as (string | number | null)[]))
      .map((r) => String((r as { detail: string }).detail));
    expect(plan.some((d) => /COVERING INDEX case_status_stage/.test(d))).toBe(true);
    expect(plan.some((d) => /^SCAN perm_case_status$/.test(d))).toBe(false);
  });
});
