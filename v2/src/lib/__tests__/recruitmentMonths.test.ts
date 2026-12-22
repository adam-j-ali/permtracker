import { expect, it } from "vitest";

import { sameMonthLine } from "../recruitmentMonths";

const rows = [
  { month: "2024-11", cases: 8000, certified: 7600, denied: 400, to_filing_p50: 124 },
  { month: "2023-11", cases: 7000, certified: 6900, denied: 100, to_filing_p50: 130 },
];

it("compares a case with its own recruiting month, or names the older one it falls back to", () => {
  expect(sameMonthLine("2024-11-04", rows)).toBe(
    "Of the 8,000 PERM cases that also began recruiting in November 2024, half filed within 124 days of the first step. DOL certified 95% of the ones it decided.",
  );
  expect(sameMonthLine("2026-11-04", rows)).toMatch(/^DOL hasn't decided enough cases that began recruiting in November 2026\. Of the 8,000 that began in November 2024,/);
  expect(sameMonthLine("2026-03-04", rows)).toBeNull();
  expect(sameMonthLine(null, rows)).toBeNull();
});
