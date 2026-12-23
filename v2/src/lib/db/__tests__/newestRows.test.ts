import { DatabaseSync } from "node:sqlite";
import { beforeAll, describe, expect, it, vi } from "vitest";

/**
 * An employer page's newest filings, read over its spellings: the same rows, in the same order, as one read over them
 * all, with each spelling stopping at the limit. Runs the real SQL on an in-memory SQLite with the server's indexes.
 */

vi.mock("server-only", () => ({}));
vi.mock("../client", () => ({ rows: vi.fn(), one: vi.fn(), exec: vi.fn(), rowsPaged: vi.fn() }));

const { newestRowsSql } = await import("../flagCases");
const { slugListMatch } = await import("../employerSlugs");

let db: DatabaseSync;
const run = (q: { sql: string; args: (string | number)[] }) => db.prepare(q.sql).all(...q.args).map((r) => r.case_number);
const plan = (q: { sql: string; args: (string | number)[] }) => db.prepare(`EXPLAIN QUERY PLAN ${q.sql}`).all(...q.args).map((r) => String(r.detail));

const read = (slugs: string[], over: Partial<Parameters<typeof newestRowsSql>[0]> = {}) =>
  newestRowsSql({
    cols: "case_number, filing_date, visa_type",
    table: "pwd_case_status",
    index: "pwd_case_status_emp_kind",
    date: "filing_date",
    scope: slugListMatch(slugs, "map"),
    conds: ["visa_type = ?"],
    params: ["PERM"],
    take: 5,
    ...over,
  });

beforeAll(() => {
  db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE pwd_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, visa_type TEXT, employer_slug TEXT);
    CREATE INDEX pwd_case_status_emp ON pwd_case_status (employer_slug, filing_date);
    CREATE INDEX pwd_case_status_emp_kind ON pwd_case_status (employer_slug, visa_type, filing_date, case_number);`);
  const insert = db.prepare("INSERT INTO pwd_case_status VALUES (?, ?, ?, ?)");
  // Days repeat across spellings and within one, and one row has no day, so the ties decide the order.
  for (let i = 0; i < 300; i++) {
    const day = i === 7 ? null : `2026-${String((i % 9) + 1).padStart(2, "0")}-${String((i % 4) + 1).padStart(2, "0")}`;
    insert.run(`P-100-${String((i * 37) % 300).padStart(4, "0")}`, day, i % 3 ? "PERM" : "H-1B", ["acme", "acme-inc", "acme-llc", "other"][i % 4]!);
  }
});

describe("the newest rows under one employer", () => {
  it("are the ones a single read over every spelling gives, on either index, at any limit", () => {
    for (const index of ["pwd_case_status_emp", "pwd_case_status_emp_kind"]) {
      for (const slugs of [["acme"], ["acme", "acme-inc"], ["acme", "acme-inc", "acme-llc"], ["acme", "acme", "acme-inc"], ["nobody", "acme"]]) {
        for (const take of [1, 5, 200]) {
          const whole = db
            .prepare(
              `SELECT case_number FROM pwd_case_status WHERE employer_slug IN (${slugs.map(() => "?").join(", ")}) AND visa_type = ? AND filing_date >= ? ` +
                "ORDER BY filing_date DESC, case_number DESC LIMIT ?",
            )
            .all(...slugs, "PERM", "2026-02-01", take)
            .map((r) => r.case_number);
          expect(run(read(slugs, { index, take, conds: ["visa_type = ?", "filing_date >= ?"], params: ["PERM", "2026-02-01"] })), `${index} ${slugs} ${take}`).toEqual(whole);
        }
      }
    }
  });

  it("read each spelling on its own, in the index's order", () => {
    const steps = plan(read(["acme", "acme-inc"]));
    expect(steps.filter((s) => /^SEARCH .*INDEX pwd_case_status_emp_kind \(employer_slug=\? AND visa_type=\?\)/.test(s))).toHaveLength(2);
  });

  it("keep one read for a typed name's range, and for more spellings than one statement joins", () => {
    const range = read([], { scope: { where: "employer_slug >= ? AND employer_slug < ?", args: ["acme", "acmf"] } });
    expect(range.sql).not.toContain("UNION");
    expect(range.args).toEqual(["acme", "acmf", "PERM", 5]);
    const many = read(Array.from({ length: 400 }, (_, i) => `s${i}`));
    expect(many.sql).not.toContain("UNION");
    expect(run(many)).toEqual([]);
  });
});
