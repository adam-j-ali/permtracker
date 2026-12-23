/**
 * The questions people type about an industry code, answered from the figures its page already holds.
 *
 * Search Console's queries for the industry pages (three months to Nov 30 2026) are the code itself: "naics code
 * 541710", "naics code 722110", "722211". So the page says what the code is (the Census Bureau's title and sector)
 * before what PERM cases carry it, then how DOL decided them, who files them and for which jobs. The same text is
 * shown on the page and carried in its FAQPage node (the employer pages' pattern, src/lib/employerAnswers.ts).
 *
 * A rate the page withholds (under GROUP_FLOOR decisions) isn't printed here either. A name DOL prints is never
 * given a possessive (no-possessive-on-names.test.ts).
 */
import { approvedShareOfDecisions } from "@convex/lib/approval";

import { formatApprovalRate, formatInt } from "@/lib/format";
import { GROUP_FLOOR } from "@/lib/groupFloor";


export type IndustryAnswerId = "what" | "rate" | "sponsors" | "jobs";

export interface IndustryAnswer {
  id: IndustryAnswerId;
  question: string;
  answer: string;
}

export interface IndustryAnswerFacts {
  code: string;
  /**
   * The code's title from the Census lists (naicsTitle in src/lib/naicsTitles.ts): its own, or its nearest listed
   * group's (a shorter code), with the edition it comes from; null when no edition lists it or a group above it.
   * Read from the table, never from the page's stored name, which waits for the next group build.
   */
  naics: { code: string; title: string; edition: number } | null;
  /** The first and last editions the table holds. */
  editions: readonly [number, number];
  /** The Census sector the code sits in, or null. */
  sector: string | null;
  /** The page's own span of fiscal years ("FY2016 to FY2026"), or null. */
  years: string | null;
  total: number;
  certified: number;
  denied: number;
  /** The median yearly wage on the certified cases, as filed. */
  medianWage: number | null;
  employers: ReadonlyArray<{ name: string; n: number }>;
  occupations: ReadonlyArray<{ title: string; n: number }>;
}

const cases = (n: number, verb?: [string, string]) =>
  `${formatInt(n)} PERM ${n === 1 ? "case" : "cases"}${verb ? ` ${n === 1 ? verb[0] : verb[1]}` : ""}`;

function list(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const counted = (rows: ReadonlyArray<{ label: string; n: number }>) => list(rows.map((r) => `${r.label} (${formatInt(r.n)})`));

export function industryAnswers(f: IndustryAnswerFacts): IndustryAnswer[] {
  const out: IndustryAnswer[] = [];
  const when = f.years ? (f.years.includes(" to ") ? ` from ${f.years}` : ` in ${f.years}`) : "";
  const inSector = f.sector ? `, in the ${f.sector} sector` : "";
  const carried = `DOL decided ${cases(f.total, ["that carries it", "that carry it"])}${when}.`;

  const lists = `any of the Census Bureau's lists from ${f.editions[0]} to ${f.editions[1]}`;
  const n = f.naics;
  let what: string;
  if (!n) {
    what = `NAICS code ${f.code} isn't in ${lists}, and neither is any group above it. Employers wrote it on their PERM green card applications, and ${carried}`;
  } else if (n.code !== f.code) {
    what = `NAICS code ${f.code} isn't in ${lists}. Its nearest listed group, ${n.code}, is ${n.title}${inSector}, and this page uses that name. Employers wrote the code on their PERM green card applications, and ${carried}`;
  } else if (n.edition < f.editions[1]) {
    what = `In the Census Bureau's ${n.edition} NAICS list, code ${f.code} is ${n.title}${inSector}. Later lists replaced the code, and employers still write it on their PERM green card applications. ${carried.charAt(0).toUpperCase()}${carried.slice(1)}`;
  } else {
    what = `In the Census Bureau's ${n.edition} NAICS list, code ${f.code} is ${n.title}${inSector}. Employers write the code on their PERM green card applications, and ${carried}`;
  }
  out.push({ id: "what", question: `What's NAICS code ${f.code}?`, answer: what });

  const decided = f.certified + f.denied;
  const share = approvedShareOfDecisions(f.certified, f.denied);
  if (decided >= GROUP_FLOOR && share !== null) {
    out.push({
      id: "rate",
      question: `What share of PERM cases under NAICS ${f.code} does DOL certify?`,
      answer: `Of the ${cases(decided)} under this code that DOL certified or denied${when}, it certified ${formatInt(f.certified)} (${formatApprovalRate(share)}) and denied ${formatInt(f.denied)}.`,
    });
  }

  const sponsors = f.employers.filter((e) => e.name).slice(0, 3);
  if (sponsors.length > 0) {
    out.push({
      id: "sponsors",
      question: `Which employers file PERM cases under NAICS ${f.code}?`,
      answer: `The employers with the most PERM decisions under this code: ${counted(sponsors.map((e) => ({ label: e.name, n: e.n })))}.`,
    });
  }

  const jobs = f.occupations.filter((o) => o.title).slice(0, 3);
  if (jobs.length > 0) {
    const wage = f.medianWage != null ? ` The median wage on its certified cases is $${formatInt(Math.round(f.medianWage))} a year, as filed.` : "";
    out.push({
      id: "jobs",
      question: `Which jobs do employers sponsor under NAICS ${f.code}?`,
      answer: `The jobs with the most PERM decisions under this code: ${counted(jobs.map((o) => ({ label: o.title, n: o.n })))}.${wage}`,
    });
  }
  return out;
}
