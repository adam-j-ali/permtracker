import { expect, it } from "vitest";

import { sameMonthWords } from "../recruitmentMonths";

const rows = [
  { month: "2024-11", cases: 8000, certified: 7600, denied: 400, to_filing_p50: 124 },
  { month: "2023-11", cases: 7000, certified: 6900, denied: 100, to_filing_p50: 130 },
];

it("compares a case with its own recruiting month, or names the closest year it falls back to", () => {
  expect(sameMonthWords("2024-11-04", rows)).toEqual({
    filed: "Of the 8,000 PERM cases that also began recruiting in November 2024, half were filed within 124 days of the first step.",
    certified: "DOL certified 95% of the ones it decided.",
  });
  expect(sameMonthWords("2026-11-04", rows)!.filed).toBe(
    "Of the 8,000 PERM cases that began recruiting in November 2024, half were filed within 124 days of the first step. DOL's file has no finished count for November 2026, so this is the closest November.",
  );
  expect(sameMonthWords("2021-11-04", rows)!.filed).toMatch(/^Of the 7,000 .* November 2023/);
  expect(sameMonthWords("2026-03-04", rows)).toBeNull();
  expect(sameMonthWords(null, rows)).toBeNull();
});
