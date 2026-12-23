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

import { getOfficeReportedCases } from "../communityReports";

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
