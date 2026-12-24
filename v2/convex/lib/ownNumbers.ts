/**
 * The numbers a signed-in person can look up again in the public site's boxes, read from their own saved cases: DOL
 * case numbers for the case box, USCIS receipts for the receipt box, and bulletin lines (category, country and
 * priority date) for the bulletin's. Each comes with a short label (the form or step, then the employer) so a person
 * with several cases can tell them apart.
 *
 * Only the caller's own cases are read (convex/lookupNumbers.ts), and the sample case every new account starts with is
 * never one of them: its numbers are made up. A number held by two cases is listed once, under the newest case.
 */
import type { Doc, Id } from "../_generated/dataModel";
import { normaliseRecordCaseNumber, type FlagProgram } from "../../src/lib/flagCaseNumber";
import { caseTitle, whoseCaseTitle } from "./caseLabel";
import { receiptsOfCase } from "./caseReceipts";
import { bulletinCategoryOf, bulletinCountryOf, chargeabilityOf, type BulletinCategory } from "./perm/greenCard";
import type { CountryKey } from "./perm/calculators/priorityDate";
import { casePriorityDate } from "./perm/calculators/priorityDate";

/** The most numbers of each kind a box offers. */
export const OWN_NUMBERS_MAX = 30;
/** The most cases one read looks through, newest first: an account with thousands still answers at once. */
export const OWN_CASES_READ = 100;

export interface OwnNumber {
  /** The number as the box takes it: DOL's spelling, or three letters and ten digits. */
  number: string;
  /** "PERM, Acme Robotics", "I-485, Acme Robotics". */
  label: string;
  /** The case it's on, so a lookup of the same number can open it. */
  caseId: Id<"cases">;
}

export interface OwnLine {
  category: BulletinCategory;
  country: CountryKey;
  /** YYYY-MM-DD, or null while the case has none. */
  priorityDate: string | null;
  /** The case it comes from: "Acme Robotics". */
  label: string;
}

export interface OwnNumbers {
  cases: OwnNumber[];
  receipts: OwnNumber[];
  lines: OwnLine[];
}

/** Each kind of DOL number by its short name, as a label leads with it. */
const STEP_OF_PROGRAM: Record<FlagProgram, string> = {
  perm: "PERM",
  pwd: "Wage request",
  lca: "LCA",
  seasonal: "H-2A, H-2B or CW-1",
};

/** The DOL number fields on a case, the later step first. */
const DOL_FIELDS = ["eta9089CaseNumber", "pwdCaseNumber", "caseNumber"] as const;

/** Who or what a case is about, without its number: the employer, the person, or whose case it is. */
function nameOf(c: Doc<"cases">): string {
  const named = caseTitle({ employerName: c.employerName, beneficiaryIdentifier: c.beneficiaryIdentifier }, "");
  return named || whoseCaseTitle(c) || "";
}

const labelOf = (kind: string, name: string) => [kind, name].filter(Boolean).join(", ");

/**
 * The numbers on a list of cases, newest case first, each kind capped at OWN_NUMBERS_MAX. The caller passes only the
 * signed-in account's own live cases; the sample case is left out here as well.
 */
export function ownNumbersOf(cases: readonly Doc<"cases">[]): OwnNumbers {
  const out: OwnNumbers = { cases: [], receipts: [], lines: [] };
  const seen = new Set<string>();
  for (const c of cases) {
    if (c.isSample === true || c.deletedAt !== undefined) continue;
    const name = nameOf(c);

    for (const field of DOL_FIELDS) {
      const raw = c[field];
      const ref = typeof raw === "string" ? normaliseRecordCaseNumber(raw) : null;
      if (!ref || seen.has(ref.caseNumber) || out.cases.length >= OWN_NUMBERS_MAX) continue;
      seen.add(ref.caseNumber);
      out.cases.push({ number: ref.caseNumber, label: labelOf(STEP_OF_PROGRAM[ref.program], name), caseId: c._id });
    }

    for (const r of receiptsOfCase(c)) {
      if (seen.has(r.receipt) || out.receipts.length >= OWN_NUMBERS_MAX) continue;
      seen.add(r.receipt);
      out.receipts.push({ number: r.receipt, label: labelOf(r.form, name), caseId: c._id });
    }

    const category = bulletinCategoryOf(c);
    const country = bulletinCountryOf(chargeabilityOf(c));
    if (category && country && out.lines.length < OWN_NUMBERS_MAX) {
      const priorityDate = casePriorityDate(c)?.date ?? null;
      const key = `${category}|${country}|${priorityDate ?? ""}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.lines.push({ category, country, priorityDate, label: name });
      }
    }
  }
  return out;
}
