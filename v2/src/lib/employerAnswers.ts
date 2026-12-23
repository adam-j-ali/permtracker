/**
 * The questions people type about an employer, answered from the figures its page already holds.
 *
 * Search Console's queries for the employer pages (three months to Nov 27 2026) take a few shapes past the bare
 * name: "<employer> green card sponsorship" and "does <employer> sponsor h1b", "<employer> salary", and
 * "<employer> perm on hold" or "perm process". So the page answers four questions, in plain sentences that stand
 * alone: the same text is shown under the header and carried in the page's FAQPage node, where an answer engine may
 * quote one without the rest of the page.
 *
 * Every answer states a record, never a promise. The two sponsorship answers end on the same caveat the header's
 * note carries, and no answer says "no": a year without filings, or no H-1B filing under the spellings we matched,
 * isn't proof an employer won't sponsor, so that part is left out instead. A figure under the page's own floor (a
 * rate on too few decisions, a median of fewer than 10 wages or 10 decided cases) isn't printed here either.
 *
 * The employer's name is never given a possessive (no-possessive-on-names.test.ts): "cases at", "its", "for this
 * employer".
 */
import { formatApprovalRate, formatDollars, formatInt } from "@/lib/format";
import { MIN_DECIDED_FOR_MEDIAN } from "@/lib/entityPayload";
import { NEWER_FROM_FY, OLDER_FROM_FY, WAGE_FLOOR, type ProgramLine } from "@/lib/employerPrograms";
import { CURRENT_FIRST_FY } from "@/lib/permEras";
import { SPONSORS_NOW } from "@/lib/pastFilingsNote";
import { leadYear, sum, type UscisH1bRecord } from "@/lib/uscisH1b";

export type EmployerAnswerId = "green-card" | "wait" | "pay" | "h1b";

export interface EmployerAnswer {
  id: EmployerAnswerId;
  /** The question as people ask it, shown as the answer's heading. */
  question: string;
  /** Plain text: it's printed on the page and carried in the FAQPage node as it is. */
  answer: string;
}

export interface EmployerAnswerFacts {
  /** The name as DOL prints it. */
  name: string;
  perm: {
    /** Its filings DOL decided since FY2024, the page's filing count. */
    decided: number;
    /** PERM filings received in the last 365 days, published and live; null when unknown. */
    recent12m: number | null;
    /** The approval share over decisions, or null when the page withholds it. */
    ratePct: number | null;
  } | null;
  permWage: { median: number | null; n: number; sinceFy: number } | null;
  lca: {
    /** Every LCA DOL's files hold for it, from `fromFy` on. */
    filed: number;
    fromFy: number;
    median: number | null;
    wageN: number;
    medianFromFy: number;
  } | null;
  /** USCIS's approvals in the year the page leads with (`leadYear`). */
  uscis: { fy: number; approved: number; partial: boolean } | null;
  /** The fiscal year today falls in (Eastern), to keep an old year's approvals out of a present-tense answer. */
  currentFy: number;
  wait: {
    /** Median days from filing to decision over its cases decided since FY2024. */
    medianDays: number | null;
    /** Its decided cases, to judge whether that median is its own or a handful. */
    decided: number;
    /** Its decisions the sweep watched in the field's window, with their median when there are enough. */
    recent: { n: number; p50: number | null } | null;
    /** Every employer's median over the same window. */
    field: { p50: number | null; windowDays: number } | null;
    /** Its cases on hold now, and the day the hold began as the page prints it. */
    onHold: { n: number; since: string | null } | null;
  } | null;
}

/** The column the page's figures share: since FY2024, the newer files. */
const SINCE = `since FY${CURRENT_FIRST_FY}`;

const PERM_IS = "A PERM is the employer's first step toward a worker's green card.";

const plural = (n: number, one: string, many = `${one}s`) => `${formatInt(n)} ${n === 1 ? one : many}`;

/** A sentence ending in the name gets no second full stop when the name ends in one ("Adobe Inc."). */
const end = (s: string) => (s.endsWith(".") ? s : `${s}.`);

/** USCIS's approvals are quoted for this many fiscal years back: the hub publishes a year late, and older isn't now. */
export const USCIS_RECENT_YEARS = 3;

const usable = (median: number | null, n: number): median is number => median !== null && median > 0 && n >= WAGE_FLOOR;

export function greenCardAnswer(f: EmployerAnswerFacts): EmployerAnswer | null {
  const p = f.perm;
  if (!p || p.decided <= 0) return null;
  const rate = p.ratePct !== null ? `its approval rate is ${formatApprovalRate(p.ratePct / 100)}` : null;
  // The answer opens on the employer's own record and says what a PERM is. With a year's filings to lead, the decided
  // record follows them; without, it leads and carries the definition itself.
  const parts =
    p.recent12m && p.recent12m > 0
      ? [
          `${f.name} filed ${plural(p.recent12m, "PERM application")} in the last 12 months.`,
          PERM_IS,
          `DOL decided ${formatInt(p.decided)} of its PERM filings ${SINCE}${rate ? `, and ${rate}` : ""}.`,
        ]
      : [
          `DOL decided ${plural(p.decided, "PERM filing")} from ${f.name} ${SINCE}, ${p.decided === 1 ? "the" : "each one the"} employer's first step toward a worker's green card.`,
          ...(rate ? [`${rate.charAt(0).toUpperCase()}${rate.slice(1)}.`] : []),
        ];
  return { id: "green-card", question: `Does ${f.name} sponsor green cards?`, answer: [...parts, SPONSORS_NOW].join(" ") };
}

export function h1bAnswer(f: EmployerAnswerFacts): EmployerAnswer | null {
  const lca = f.lca && f.lca.filed > 0 ? f.lca : null;
  const u = f.uscis && f.uscis.approved > 0 && f.uscis.fy >= f.currentFy - USCIS_RECENT_YEARS ? f.uscis : null;
  if (!lca && !u) return null;
  const parts: string[] = [];
  if (lca) {
    parts.push(`${f.name} filed ${plural(lca.filed, "labor condition application")} (LCAs) from FY${lca.fromFy} on.`);
    parts.push("An LCA is the filing DOL requires before an H-1B petition.");
  }
  if (u) {
    const who = lca ? "this employer" : f.name;
    parts.push(end(`On its first decisions in FY${u.fy}${u.partial ? " so far" : ""}, USCIS approved ${plural(u.approved, "H-1B worker")} for ${who}`));
  }
  parts.push(SPONSORS_NOW);
  return { id: "h1b", question: `Does ${f.name} sponsor H-1B visas?`, answer: parts.join(" ") };
}

export function payAnswer(f: EmployerAnswerFacts): EmployerAnswer | null {
  const w = f.permWage && usable(f.permWage.median, f.permWage.n) ? f.permWage : null;
  const l = f.lca && usable(f.lca.median, f.lca.wageN) ? f.lca : null;
  if (!w && !l) return null;
  const parts: string[] = [];
  if (w) {
    parts.push(`${f.name} offered a median wage of ${formatDollars(w.median!)} a year on ${plural(w.n, "PERM filing")} since FY${w.sinceFy}.`);
  }
  if (l) {
    const lcas = `${plural(l.wageN, "H-1B labor condition application")} from FY${l.medianFromFy} on`;
    parts.push(
      w
        ? `On ${lcas}, the median wage was ${formatDollars(l.median!)} a year.`
        : `${f.name} listed a median wage of ${formatDollars(l.median!)} a year on ${lcas}.`,
    );
  }
  parts.push("These wages cover sponsored jobs only.");
  return { id: "pay", question: `What does ${f.name} pay sponsored workers?`, answer: parts.join(" ") };
}

export function waitAnswer(f: EmployerAnswerFacts): EmployerAnswer | null {
  const w = f.wait;
  if (!w) return null;
  const parts: string[] = [];
  const own = w.medianDays !== null && w.decided >= MIN_DECIDED_FOR_MEDIAN;
  if (own) {
    parts.push(`PERM cases at ${f.name} decided ${SINCE} took a median of ${plural(Math.round(w.medianDays!), "day")} from filing to decision.`);
  }
  const days = w.field?.windowDays ?? 90;
  if (w.recent && w.recent.p50 !== null) {
    parts.push(`Its ${plural(w.recent.n, "decision")} in the last ${days} days came a median of ${plural(w.recent.p50, "day")} after filing.`);
  } else if (!own && w.field && w.field.p50 !== null) {
    parts.push(`Too few PERM cases at ${f.name} were decided for a median of their own.`);
    parts.push(`Across every employer, decisions in the last ${days} days came a median of ${plural(w.field.p50, "day")} after filing.`);
  }
  if (w.onHold && w.onHold.n > 0) {
    const h = w.onHold;
    parts.push(`${formatInt(h.n)} of its cases ${h.n === 1 ? "is" : "are"} on hold at DOL${h.since ? `, since ${h.since}` : ""}.`);
  }
  if (parts.length === 0) return null;
  return { id: "wait", question: `How long do PERM cases at ${f.name} take?`, answer: parts.join(" ") };
}

/**
 * The LCA facts from the program ledger's LCA line, the same line the ledger prints: its count reaches back to
 * FY2008 once DOL's older files are counted (`olderPublished`), and its median reads the newer files only.
 */
export function lcaFacts(line: ProgramLine | null | undefined): EmployerAnswerFacts["lca"] {
  if (!line || line.published <= 0) return null;
  return {
    filed: line.published,
    fromFy: line.olderPublished !== undefined ? OLDER_FROM_FY : NEWER_FROM_FY.lca,
    median: line.medianAnnualWage,
    wageN: line.wageN,
    medianFromFy: line.medianFromFy || NEWER_FROM_FY.lca,
  };
}

/** USCIS's approvals in the year its H-1B panel leads with: the newest whole year, or the newest so far. */
export function uscisFacts(record: UscisH1bRecord | null, throughIso: string | null): EmployerAnswerFacts["uscis"] {
  const lead = record ? leadYear(record.years, throughIso) : null;
  return lead ? { fy: lead.year.fy, approved: sum(lead.year.approved), partial: lead.partial } : null;
}

/**
 * The answers a page shows. The two sponsorship questions come first (the most searched), side by side on a wide
 * screen, then how long (the holds) and pay.
 */
export function employerAnswers(f: EmployerAnswerFacts): EmployerAnswer[] {
  return [greenCardAnswer(f), h1bAnswer(f), waitAnswer(f), payAnswer(f)].filter((a): a is EmployerAnswer => a !== null);
}

/**
 * The words after an employer's name in its title, longest first (entityTitle takes the first that fits). PERM leads
 * because "<employer> perm" is the qualifier that earns the clicks; "green card sponsorship" is the next search (Oct 6
 * 2026), and H-1B joins it only on a page that holds the employer's H-1B filings, so the title never names what the
 * page can't show.
 */
export const EMPLOYER_TITLE_QUALIFIERS = ["PERM and Green Card Sponsorship", "PERM Sponsorship", "PERM Filings", "PERM"] as const;

export function employerTitleQualifiers(hasH1b: boolean): string[] {
  return hasH1b ? ["PERM, Green Card and H-1B Sponsorship", ...EMPLOYER_TITLE_QUALIFIERS] : [...EMPLOYER_TITLE_QUALIFIERS];
}
