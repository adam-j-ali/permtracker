/**
 * Our counts by the day hold paper receipt numbers beside the online ones, and one line says so (COUNTED_CASES). No
 * surface that prints one may call them online cases, or say paper cases are left out, in words of its own.
 */
import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

import { COUNTED_CASES } from "@/lib/uscisMonthPace";

/** Each file with a count by the day in it, and whether it must print the line itself. */
const SURFACES: [string, boolean][] = [
  ["src/app/(site)/(public)/uscis-decisions/[form]/page.tsx", true],
  ["src/app/(site)/(public)/uscis-decisions/page.tsx", false],
  ["src/components/uscis/MonthSoFar.tsx", true],
  ["src/components/uscis/DecisionsOverTime.tsx", true],
  ["src/components/uscis/FormsBeside.tsx", true],
  ["src/components/uscis/WeekAgainstLast.tsx", false],
  ["src/components/uscis/WeekdayDecisions.tsx", false],
  ["src/components/uscis/MovesByDay.tsx", false],
  ["src/components/uscis/DecisionLetters.tsx", false],
  ["src/lib/telegramApprovals.ts", true],
  ["src/lib/uscisMonthPace.ts", false],
  ["src/lib/uscisMoves.ts", false],
  ["src/lib/formPace.ts", false],
  ["src/lib/weeklyWaits.ts", false],
  ["src/lib/rfeSample.ts", false],
  ["src/lib/decisionsOverTime.ts", false],
  ["src/lib/decisionLetters.ts", false],
  ["src/lib/api/figureReads.ts", false],
  ["src/lib/api/mcpTools.ts", false],
  ["src/app/llms.txt/route.ts", false],
  ["src/app/api/chat/create-tools.ts", false],
];

const PAPER_OUT = /paper (?:cases|filings|receipts|numbers)[^.]{0,20}(?:aren(?:'|&apos;)t|not) (?:here|included|counted|in )|without the paper|online cases (?:only|on USCIS|our sample|we (?:saw|check)|approved|denied)|\bonline \$\{/i;
const read = (path: string) => readFileSync(path, "utf8");

it("finds the wordings that were wrong", () => {
  for (const was of ["Paper cases aren&apos;t included", "paper cases aren't here", "this month without the paper cases", "Online cases only, from USCIS's page", "the online cases we check one by one", "Online cases we saw decided", "Online cases denied in the month", "12 online ${form}s approved"]) expect(was).toMatch(PAPER_OUT);
  expect(COUNTED_CASES).not.toMatch(PAPER_OUT);
});

it.each(SURFACES)("%s never says paper cases are left out", (path, prints) => {
  const text = read(path);
  expect(PAPER_OUT.exec(text)?.[0]).toBeUndefined();
  if (prints) expect(text).toContain("${COUNTED_CASES}");
});

it("the API describes both day counts with the same line", () => {
  // The filing-month endpoints in these files count online numbers alone, so only the day counts' own parts are read.
  const schemas = read("src/lib/api/figureSchemas.ts");
  const days = schemas.slice(schemas.indexOf("export const UscisMonthSoFarSchema"));
  expect(PAPER_OUT.exec(days)?.[0]).toBeUndefined();
  expect(days.split("${COUNTED_CASES}").length - 1).toBe(2);
  const api = read("src/lib/api/openapi.ts");
  for (const id of ["getUscisMonthSoFar", "getUscisDecisions"]) {
    const from = api.indexOf(`id: "${id}"`);
    const part = api.slice(from, api.indexOf("example:", from));
    expect(part, id).toContain("${COUNTED_CASES}");
    expect(PAPER_OUT.exec(part)?.[0], id).toBeUndefined();
  }
});
