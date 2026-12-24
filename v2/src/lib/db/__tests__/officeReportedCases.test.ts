import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The cases an office page prints one by one, each with its exact dates. The Privacy Policy says a list never shows an
 * exact date of a timeline shared on this site, so a case holding one is never in it: the figures count it instead.
 */

vi.mock("server-only", () => ({}));

let db: DatabaseSync;
vi.mock("../client", () => ({
  rows: async (sql: string, args: unknown[] = []) => db.prepare(sql).all(...(args as (string | number | null)[])),
}));

import { getOfficeReportedCases, getPostReportedCases } from "../communityReports";

const COLUMNS =
  "case_id, source_names, possible_dupes, category, chargeability, priority_date, priority_note, i485_receipt, biometrics, transfer, " +
  "i485_decision, i485_decided, card, visa_available, nonimmigrant_status, interview_scheduled, as_of, office, shows, adds_nothing, basis, listed";

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE reported_cases (${COLUMNS})`);
  const put = db.prepare("INSERT INTO reported_cases (case_id, source_names, i485_receipt, office, shows, adds_nothing, listed) VALUES (?, ?, '2026-02-03', 'SNJ', ?, ?, ?)");
  put.run("reddit:1", '["reddit"]', 1, 0, 1);
  put.run("timeline:1", '["timeline"]', 1, 0, 0);
  put.run("reddit:2", '["reddit", "timeline"]', 1, 0, 0);
  put.run("reddit:3", '["reddit"]', 1, 1, 0);
  put.run("reddit:4", '["reddit"]', 0, 0, 1);
});

describe("the cases an office page lists", () => {
  it("leaves out a timeline shared on this site, alone or joined to a post, a repeat, and one that doesn't show", async () => {
    expect((await getOfficeReportedCases("SNJ")).map((c) => c.id)).toEqual(["reddit:1"]);
  });
});

describe("the cases a consulate's page lists", () => {
  beforeEach(() => {
    db = new DatabaseSync(":memory:");
    db.exec(
      "CREATE TABLE reported_cases (case_id, source_names, possible_dupes, category_code, priority_date, nvc_complete, " +
        "consular_scheduled, consular_interview, visa_issued, consular_outcome, post, shows, listed)",
    );
    const put = db.prepare("INSERT INTO reported_cases VALUES (?, ?, '[]', ?, '2024-05-01', '2025-02-03', NULL, ?, NULL, ?, ?, ?, ?)");
    put.run("reddit:1", '["reddit"]', "eb2", "2025-06-03", "issued", "mumbai", 1, 1);
    put.run("telegram:2", '["telegram"]', "unsaid", "2025-09-10", null, "mumbai", 1, 1);
    // A report made on the consulate's page here, alone and joined to a post: neither ever shows singly.
    put.run("consular-report:3", '["consular-report"]', "eb3", "2025-10-01", null, "mumbai", 1, 0);
    put.run("reddit:4", '["reddit", "consular-report"]', "eb3", "2025-10-02", null, "mumbai", 1, 0);
    put.run("reddit:5", '["reddit"]', "eb3", "2025-10-03", null, "mumbai", 0, 1);
    put.run("reddit:6", '["reddit"]', "eb3", "2025-10-04", null, "manila", 1, 1);
  });

  it("holds only public posts about that consulate, newest interview first", async () => {
    const got = await getPostReportedCases("mumbai");
    expect(got.map((c) => [c.category, c.interviewDate, c.outcome])).toEqual([
      [null, "2025-09-10", null],
      ["EB-2", "2025-06-03", "issued"],
    ]);
  });

  it("never carries a case's id", async () => {
    expect(JSON.stringify(await getPostReportedCases("mumbai"))).not.toMatch(/reddit:|telegram:/);
  });
});
