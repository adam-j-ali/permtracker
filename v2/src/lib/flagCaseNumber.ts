/**
 * Which DOL foreign-labor program a FLAG case number belongs to.
 *
 * Every filing DOL's Foreign Labor Application Gateway handles gets a case
 * number from ONE serial counter, and the prefix is what says which program
 * it is: `G-100-` (and the older `A-`) for a PERM, `P-100-` for the
 * prevailing wage request that precedes it, `I-200-` / `I-203-` for a labor
 * condition application. DOL's batch status endpoint answers all three with
 * the same fields, and we store each in its own table on purpose - the PERM
 * tables feed the queue census, the review-stage pages and the RFI funnel,
 * all written against a PERM status vocabulary.
 *
 * This module is the one place that maps a case number to its program, and a
 * program to the things that differ: which table holds it, which freshness
 * row stamps it, what to call it in an email, and which status means it
 * landed well.
 *
 * ## Why it lives here and not in `src/lib/db`
 *
 * `src/lib/db/pwdCases.ts` and `lcaCases.ts` already carry the prefix
 * rules, but both import `server-only`, so Convex cannot read them. This
 * module has no such import and is safe from Convex, the browser and Node
 * alike, exactly as `caseStatusVocabulary.ts` is. The rules are therefore
 * duplicated, and `__tests__/flagCaseNumber.test.ts` reads the other copies
 * off disk and asserts they have not drifted - the same guard
 * `caseStatusVocabulary.ts` already uses against `caseLookup.ts`.
 *
 * @module
 */

import {
  canonicalStatus,
  isApproval,
  normaliseCaseNumber,
} from "./caseStatusVocabulary";
import { normaliseCaseNumber as normaliseAnyShape, OLD_LCA } from "./caseNumberShape";
import { tidyCaseNumber } from "./tidyCaseNumber";

/**
 * The FLAG programs this product tracks per case. `seasonal` is H-2A
 * (`H-300-`, and its job order `JO-A-300-`), H-2B (`H-400-`) and the H-2B
 * prevailing wage request (`P-400-`), plus CW-1 (the application `C-500-` and
 * the wage request `P-500-`), all on the same counter.
 */
/**
 * An LCA number: today's shape (I-200-26055-173457, the prefix naming the visa) and DOL's FY2008 e-file shape
 * (I-07135-3458699: the year and day, then a seven-digit serial), which DOL's FY2008 file prints for every row.
 */
export const LCA_NUMBER_RE = /^I-(?:\d{3}-\d{5}-\d+|\d{5}-\d{7})$/;
/** The FY2008 shape alone: DOL's live case service never knew these, so nothing asks it about one. */
export const OLD_LCA_NUMBER_RE = OLD_LCA;

/**
 * P-100 (a PERM job) and P-200 to P-203 (an H-1B, H-1B1 or E-3 job): one ETA-9141 queue, as DOL publishes it. Never any
 * P-###, which would file an H-2B or CW-1 wage request (P-400, P-500) under the PWD program and its queue. The one rule:
 * the PWD reader (db/pwdCases.ts) takes it from here.
 */
export const PWD_NUMBER_RE = /^P-(?:100|200|201|202|203)-\d{5}-\d+$/;

/** The H-2A, H-2B and CW-1 forms (seasonalForms.ts names each). The seasonal reader (db/seasonalCases.ts) takes it from here. */
export const SEASONAL_NUMBER_RE = /^(?:H-300|H-400|P-400|P-500|JO-A-300|C-500)-\d{5}-\d+$/;

export type FlagProgram = "perm" | "pwd" | "lca" | "seasonal";

/** Every program, in a stable order, for exhaustive iteration in tests. */
export const FLAG_PROGRAMS: readonly FlagProgram[] = ["perm", "pwd", "lca", "seasonal"];

/**
 * The prefix rules, byte-identical to the public-data read layer's own.
 *
 * PERM has no entry: its shape rule accepts any leading letter, so it is the
 * fallback rather than a pattern. See `programOf`.
 */
const PROGRAM_PATTERNS: readonly { program: FlagProgram; re: RegExp }[] = [
  { program: "pwd", re: PWD_NUMBER_RE },
  { program: "seasonal", re: SEASONAL_NUMBER_RE },
  { program: "lca", re: LCA_NUMBER_RE },
];

/**
 * The program a case number belongs to.
 *
 * THE ORDER IS LOAD-BEARING. The PERM shape rule is `^[A-Z]-\d{3}-\d{5}-\d+$`
 * and accepts ANY leading letter, so `P-100-26125-868956` satisfies it too.
 * Testing PERM first would file every prevailing wage request under
 * `perm_case_status`, where no row can ever match it, and the subscription
 * would sit there looking healthy and never fire. The specific prefixes go
 * first and PERM is the fallback, which is also how `/perm-case-status`
 * dispatches a lookup.
 *
 * Total by design: anything unrecognised comes back `perm`. Callers shape-gate
 * first with `normaliseFlagCaseNumber`; this answers "which program",
 * never "is this a case number".
 */
export function programOf(caseNumber: string): FlagProgram {
  // The same tidy `normaliseCaseNumber` reads through, without judging the result.
  const raw = tidyCaseNumber(caseNumber);
  for (const { program, re } of PROGRAM_PATTERNS) {
    if (re.test(raw)) return program;
  }
  return "perm";
}

/** A case number that passed the shape gate, with the program it belongs to. */
export interface FlagCaseRef {
  caseNumber: string;
  program: FlagProgram;
}

/**
 * Normalise and classify in one step, or null when it is not a case number.
 *
 * The shape gate is `normaliseCaseNumber`, unchanged and not re-implemented:
 * one copy of the rule that decides what may be stored as a key, so a number
 * normalised differently by the subscriber than by the reader cannot happen.
 */
export function normaliseFlagCaseNumber(input: string): FlagCaseRef | null {
  const caseNumber = normaliseCaseNumber(input);
  if (!caseNumber) return null;
  return { caseNumber, program: programOf(caseNumber) };
}

/** What each number looks like, for a box that was handed something else. */
export const NUMBER_LOOKS = {
  pwd: "A wage request number looks like P-100-26152-966538.",
  perm: "A PERM case number looks like G-100-26059-671463.",
} as const satisfies Partial<Record<FlagProgram, string>>;

/** What was typed as a number of this program, tidied, or null when it isn't one. */
export function numberOf(program: FlagProgram, typed: string): string | null {
  const ref = normaliseFlagCaseNumber(typed);
  return ref?.program === program ? ref.caseNumber : null;
}

/**
 * A case number to READ a record by: what normaliseFlagCaseNumber takes, or a shape the case page also looks up in DOL's
 * older files: the legacy three-part PERM form (A-23043-00641: 92,248 cases in perm_cases) and the FY2008 LCA form
 * (I-07135-3458699). Only for reading a record (the API's case read): anything that WATCHES a case (alerts, the app's
 * follow, webhooks) keeps normaliseFlagCaseNumber, because these cases are decided and would never send mail.
 */
export function normaliseRecordCaseNumber(input: string): FlagCaseRef | null {
  const ref = normaliseFlagCaseNumber(input);
  if (ref) return ref;
  const caseNumber = normaliseAnyShape(input);
  return caseNumber ? { caseNumber, program: programOf(caseNumber) } : null;
}

const STATUS_TABLE: Record<FlagProgram, string> = {
  perm: "perm_case_status",
  pwd: "pwd_case_status",
  lca: "lca_case_status",
  seasonal: "seasonal_case_status",
};

/**
 * The live status table for a program.
 *
 * THE RESULT IS INTERPOLATED INTO SQL, by `convex/caseAlerts.ts`, so it must
 * never be able to carry caller input - and it cannot: the argument is one of
 * three literal keys, the map is exhaustive over them, so the return value is
 * one of three literal table names whatever anyone passes. Do not widen this
 * to take a `string`; a lookup that can miss puts `undefined` in a query.
 */
export function statusTableFor(program: FlagProgram): string {
  return STATUS_TABLE[program];
}

/**
 * The `data_freshness.dataset` key each program's ingest stamps.
 *
 * PERM's is written by `scripts/ingest_case_status_direct.py` (its pending
 * pass; the full pass owns `perm-case-status-full`), the other two by
 * `scripts/ingest_pwd_status_direct.py`. Reading the wrong one dates a
 * provenance line with another program's refresh, which is a small lie on
 * the one line whose entire job is saying where a number came from.
 */
const FRESHNESS_DATASET: Record<FlagProgram, string> = {
  perm: "perm-case-status",
  pwd: "pwd-status",
  lca: "lca-status",
  seasonal: "seasonal-status",
};

export function freshnessDatasetFor(program: FlagProgram): string {
  return FRESHNESS_DATASET[program];
}

/**
 * What to call one filing, in prose.
 *
 * `withArticle` exists because "a LCA" is wrong and an email that gets the
 * article wrong on its first line reads as machine-written. Both forms are
 * user-visible copy, so they live together rather than being assembled by a
 * caller guessing at the vowel.
 */
const NOUNS: Record<FlagProgram, { noun: string; withArticle: string }> = {
  perm: { noun: "PERM case", withArticle: "a PERM case" },
  pwd: {
    noun: "prevailing wage request",
    withArticle: "a prevailing wage request",
  },
  lca: { noun: "LCA", withArticle: "an LCA" },
  seasonal: { noun: "H-2A, H-2B or CW-1 filing", withArticle: "an H-2A, H-2B or CW-1 filing" },
};

export function programNoun(program: FlagProgram): string {
  return NOUNS[program].noun;
}

export function programNounWithArticle(program: FlagProgram): string {
  return NOUNS[program].withArticle;
}

/**
 * The statuses that mean the filing landed WELL, for the two non-PERM
 * programs.
 *
 * A prevailing wage request ends with DOL issuing the wage: `DETERMINATION
 * ISSUED` is the ordinary good outcome, and a redetermination affirmed or
 * modified is still an issued wage. An LCA is certified.
 *
 * This matters because it drives one visual decision in the alert email.
 * `StatusRail` fills the new status lime when the case is still live or
 * ended well, and drops the fill for every other final status - denied,
 * withdrawn, expired. Judging a PWD by the PERM rule would print the
 * denial treatment on the day someone's wage came through.
 *
 * Deliberately NOT a substring test, for the same reason PERM's is not:
 * `CERTIFIED - WITHDRAWN` contains `CERTIFIED` and is a withdrawal.
 */
const LANDED_WELL: Record<Exclude<FlagProgram, "perm">, ReadonlySet<string>> = {
  pwd: new Set([
    "DETERMINATION ISSUED",
    "REDETERMINATION AFFIRMED",
    "REDETERMINATION MODIFIED",
    "CENTER DIRECTOR REVIEW AFFIRMED DETERMINATION",
  ]),
  lca: new Set(["CERTIFIED"]),
  // A full or partial certification (fewer workers than asked, still
  // certified), or an issued wage for an H-2B wage request.
  seasonal: new Set([
    "FULL CERTIFICATION",
    "PARTIAL CERTIFICATION",
    "DETERMINATION ISSUED",
    "REDETERMINATION AFFIRMED",
    "REDETERMINATION MODIFIED",
    "CENTER DIRECTOR REVIEW AFFIRMED DETERMINATION",
    "CENTER DIRECTOR REVIEW MODIFIED DETERMINATION",
  ]),
};

/**
 * Did this status end the filing well?
 *
 * PERM delegates to `isApproval`, so its rule stays in one place: the
 * narrowness there (exactly `CERTIFIED`, so `CERTIFIED - EXPIRED` is not an
 * approval) is the point of that function and must not be re-derived here.
 */
export function isProgramApproval(
  program: FlagProgram,
  status: string,
): boolean {
  if (program === "perm") return isApproval(status);
  return LANDED_WELL[program].has(canonicalStatus(status));
}

/** A PERM job's prevailing wage request (ETA-9141 for a green card), not an H-1B or E-3 one. */
export function isPermWageRequest(caseNumber: string): boolean {
  return /^P-100-/i.test(caseNumber.trim());
}

/** Case numbers by the DOL program each one belongs to, in the order given. */
export function groupByProgram(caseNumbers: string[]): Map<FlagProgram, string[]> {
  const out = new Map<FlagProgram, string[]>();
  for (const caseNumber of caseNumbers) {
    const program = programOf(caseNumber);
    const held = out.get(program);
    if (held) held.push(caseNumber);
    else out.set(program, [caseNumber]);
  }
  return out;
}
