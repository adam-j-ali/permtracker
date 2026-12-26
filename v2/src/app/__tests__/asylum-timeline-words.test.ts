import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vitest";

/**
 * The words approved for asylum timelines, word for word, under "Timelines You Share". They go live before the form
 * asks for any of it (ASYLUM_TIMELINES_OPEN), so a line cut or reworded fails here first.
 */
const POLICY = readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8")
  .replace(/" \+\s*"/g, "");

const WORDS =
  "If you share an asylum timeline: the days your I-589 was filed, your fingerprints were taken, " +
  "your interview was held and the asylum office decided, whether it granted your case, denied it " +
  "or referred it to an immigration judge, and which asylum office has it. Each is optional. We " +
  "never ask for your name, your country, your A-number or a receipt number. We use them only in " +
  "totals: how long each step took, for everyone together and for each asylum office, from at least " +
  "five people, and how many cases ended each way, for all offices together, from at least 20 " +
  "decisions. An asylum timeline is never listed, even without your name, and never shown by itself " +
  "in our search, our downloads or our API";

it("says what an asylum timeline holds and how it's used, in its own part", () => {
  const part = POLICY.slice(POLICY.indexOf("Timelines You Share")).split(/<h[23] /)[0]!;
  expect(part).toContain(WORDS);
});

it("dates the page for them, or later", () => {
  const day = /Last Updated: ([A-Z][a-z]+ \d{1,2}, \d{4})/.exec(POLICY)?.[1];
  expect(Date.parse(day!)).toBeGreaterThanOrEqual(Date.parse("December 25, 2026"));
});
