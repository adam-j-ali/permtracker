import { describe, expect, it } from "vitest";

import { caseOf } from "../caseOf";

type Row = Parameters<typeof caseOf>[0];
const row = (program: string, case_number: string) =>
  ({ program, case_number, status: "APPROVED", status_group: "approved", filed_on: "2026-05-01", decided_on: null, decided_seen: 0, sources: program }) as unknown as Row;

describe("a reported case's answer", () => {
  it("never carries the post it came from, in any field, and each row still has its own key", () => {
    const got = [row("report", "report:reddit:abc123"), row("report", "report:discord:k1-42:77")].map(caseOf);
    expect(JSON.stringify(got)).not.toMatch(/reddit|discord|abc123|:77/);
    expect(new Set(got.map((c) => c.caseNumber)).size).toBe(2);
  });

  it("leaves a government number as it is", () => {
    expect(caseOf(row("perm", "G-100-26045-123456")).caseNumber).toBe("G-100-26045-123456");
  });
});
