import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { parseCaseNumber } from "@/lib/permCaseNumber";

import { flagFilingDay } from "./filingDay";

interface Case { why: string; number: string; submitted: string | null; file: string | null; day: string | null }
const { cases } = JSON.parse(readFileSync(join(process.cwd(), "scripts/data/filing_day_cases.json"), "utf8")) as { cases: Case[] };

describe("flagFilingDay", () => {
  // The rows with a file day are the Python rule's: the site never reads the file here.
  it.each(cases.filter((c) => c.file === null).map((c) => [c.why, c] as const))("%s", (_why, c) => {
    expect(flagFilingDay(c.number, c.submitted, parseCaseNumber(c.number)?.filingDate)).toBe(c.day);
  });
});
