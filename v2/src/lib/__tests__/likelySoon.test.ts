import { describe, expect, it } from "vitest";

import { likelySoon, type TrackedCase } from "../likelySoon";

const row = (caseNumber: string | null, status: string | null = "ANALYST REVIEW", source: TrackedCase["source"] = "alert"): TrackedCase => ({
  email: "waiting@example.com",
  caseNumber,
  status,
  source,
});

describe("likelySoon", () => {
  it("keeps waiting cases filed in DOL's month or earlier, oldest first", () => {
    const rows = [
      row("G-100-26130-000001"), // May 2026, DOL's month
      row("G-100-26200-000002"), // July 2026, after it
      row("G-100-26070-000003"), // March 2026, past it
      row("G-100-26060-000004", "CERTIFIED"),
      row("G-100-26061-000005", null),
      row("not a number"),
      row(null),
      row("P-100-26070-000006"),
      row("G-100-26070-000003", "ANALYST REVIEW", "saved case"),
    ];
    expect(likelySoon(rows, "2026-05").map((r) => [r.caseNumber, r.filed, r.source])).toEqual([
      ["G-100-26070-000003", "2026-03-11", "alert"],
      ["G-100-26130-000001", "2026-05-10", "alert"],
    ]);
  });
});
