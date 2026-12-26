import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * "Your Cases in the Public Figures", word for word as approved on December 26 2026: every fact on a saved case that
 * changes a wait counts, for every kind of case (convex/lib/countedFacts.ts, which sends nothing until this is live).
 */

const page = readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8")
  .replace(/" \+\s*"/g, "")
  .replace(/\\"/g, '"')
  .replace(/&quot;/g, '"')
  .replace(/&apos;|’/g, "'")
  .replace(/\s+/g, " ");
const section = page.slice(page.indexOf('id="counted-cases"'), page.indexOf('id="reminder-recipients"'));

const APPROVED = [
  "Your Cases in the Public Figures",
  'Unless you switch off "Count my cases in the public figures" in Settings, the facts on your saved cases that change how long a case waits are counted in the figures our public pages show. This covers every kind of case you can save: employment, family, asylum, TPS, DACA and the others.',
  "What counts: the day of each step, such as filed, biometrics, interview and decided, and whether it was approved or denied; the form and category; premium processing; a request for evidence and the day it was answered; the country of birth; the priority date; and the USCIS office, service center, asylum office or consulate. Dates we filled in from your own USCIS account count too",
  "What never counts: a name, an employer, a law firm, a job, a case number, receipt number or A-number, why a visa was refused, what an immigration judge decided, a note, a document or anything else about your account",
  "Only counts and times across many cases are published, never one case. Nothing is shown from fewer than five cases, and how asylum cases ended is shown only as totals",
  "If you manage cases for others, the same facts count from your clients' cases. Switch it off if a client hasn't agreed",
  "For an account made from December 26, 2026, the switch starts on. If your account is older, we ask you once, and these facts count only if you say yes. If you already count your cases, the dates you agreed to keep counting",
  "When you switch it off, or delete a case or your account, that case leaves the figures at the next update, within the hour",
];

describe("the privacy page and what a saved case adds to the public figures", () => {
  it.each(APPROVED)("%s", (text) => {
    expect(section).toContain(text);
  });

  it("no other line still promises a counted fact never counts", () => {
    // What keeps its "never": facts that change no wait (citizenship, a refusal's grounds, a judge's decision, a passport's or an I-94's end).
    const still = [...page.matchAll(/[^.{>]*\bnever in our public figures\b[^.<]*/g)].map((m) => m[0].trim());
    expect(still.length).toBeGreaterThan(0);
    for (const line of still) expect(page.slice(Math.max(0, page.indexOf(line) - 700), page.indexOf(line) + line.length)).toMatch(/citizenship|refus|judge|passport|I-94|hearing/i);
    // What counts nowhere keeps its line: a hearing's court, day and kind, and the day a passport, an I-94 or a visa stamp ends.
    const shows = [...page.matchAll(/none of this shows on any public page/g)].map((m) => page.slice(m.index - 400, m.index));
    expect(shows).toHaveLength(2);
    expect(shows[0]).toContain("For an immigration court case");
    expect(shows[1]).toContain("the day your passport, your I-94 and your visa stamp end");
  });
});
