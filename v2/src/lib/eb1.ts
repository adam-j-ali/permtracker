/**
 * The three EB-1 kinds side by side, and the sentences the EB-1 page builds from USCIS's posted times. The facts about
 * who files and what shows someone qualifies are 8 CFR 204.5(h), (i) and (j) alone, each column naming its section.
 */

import { postedWords, type OfficeTimes } from "@/lib/postedOffices";

export const EB1_KINDS = [
  { code: "E11", posted: "136A-E11", short: "EB-1A", name: "Extraordinary ability" },
  { code: "E12", posted: "136A-E12", short: "EB-1B", name: "Outstanding professor or researcher" },
  { code: "E13", posted: "136A-E13", short: "EB-1C", name: "Multinational executive or manager" },
] as const;

const ecfr = (p: string) => `https://www.ecfr.gov/current/title-8/chapter-I/subchapter-B/part-204/section-204.5#p-204.5(${p})`;

/** One row of the table: the same fact for the three kinds, in the order of EB1_KINDS. */
export const EB1_FACTS: readonly { label: string; cells: readonly [string, string, string] }[] = [
  {
    label: "Who files the I-140",
    cells: ["You, or anyone on your behalf", "A US employer", "A US employer"],
  },
  {
    label: "Job offer",
    cells: [
      "None needed, with clear evidence you're coming to keep working in your field",
      "A tenured or tenure-track teaching job, or a permanent research job. A private employer needs at least 3 full-time researchers",
      "A job in the US as a manager or executive",
    ],
  },
  { label: "Labor certification (PERM)", cells: ["Not needed", "Not needed", "Not needed"] },
  {
    label: "What shows you qualify",
    cells: [
      "A major international award, or at least 3 of 10 listed kinds of evidence",
      "At least 2 of 6 listed kinds of evidence of international recognition, and 3 years of teaching or research",
      "At least 1 year abroad as a manager or executive for the same company, its affiliate or its subsidiary, in the 3 years before the petition is filed, or before you came to work for it in the US. The US employer has done business for at least a year",
    ],
  },
];

export const EB1_SECTIONS = [
  { text: "8 CFR 204.5(h)", href: ecfr("h") },
  { text: "8 CFR 204.5(i)", href: ecfr("i") },
  { text: "8 CFR 204.5(j)", href: ecfr("j") },
] as const;

/** A kind's newest posted time where USCIS posts it now, as a sentence says it, or null. */
export function eb1Posted(times: OfficeTimes | null): { words: string; published: string } | null {
  const line = times?.now[0];
  return line ? { words: postedWords(line.last.text, line.last.months), published: line.last.published } : null;
}

/** The page's first sentence: the three posted times and their posting date, or what the page holds without them. */
export function eb1Lead(posted: readonly ({ words: string; published: string } | null)[], day: (iso: string) => string): string {
  const have = EB1_KINDS.flatMap((k, i) => (posted[i] ? [{ k, p: posted[i]! }] : []));
  if (have.length !== EB1_KINDS.length) return "USCIS's posted I-140 times for EB-1A, EB-1B and EB-1C, how often it approves each, and where the EB-1 line stands.";
  const [a, b, c] = have.map((h) => h.p.words);
  return `USCIS posts ${a} for EB-1A, ${b} for EB-1B and ${c} for EB-1C I-140s (${day(have[0]!.p.published)}).`;
}
