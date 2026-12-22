/**
 * When two cases a firm keeps are possibly the same person's (their H-1B, their green card, their asylum or
 * naturalization case). A possible match is shown for the firm to judge, and never links, merges or changes anything.
 *
 * The rule, first that fits:
 * 1. The two hold the same number: a USCIS receipt, a DOL case number or an NVC case number, whichever field either
 *    holds it in. A number belongs to one filing.
 * 2. They name the same person (personKey, spaces and punctuation aside) at the same employer.
 * 3. They name the same person by a full name or an ID of the firm's own (two words of two letters or more, or a digit),
 *    whatever the employer. Initials alone match only at the same employer: "J.D." at two companies is two people.
 *
 * Never a match: a case with itself, the sample case, and two cases of one household, which are a family's by the
 * person's own link (households.ts). Dates, countries, offices and consulates are never enough: many people share them.
 *
 * @module
 */
import { receiptsOfCase, type CaseReceiptSource } from "./caseReceipts";

export interface MatchCase extends CaseReceiptSource {
  _id: string;
  employerName?: string | null;
  beneficiaryIdentifier?: string | null;
  caseNumber?: string | null;
  pwdCaseNumber?: string | null;
  eta9089CaseNumber?: string | null;
  nvcCaseNumber?: string | null;
  isSample?: boolean;
  householdOf?: string | null;
}

export type MatchReason = { by: "number"; number: string } | { by: "person" };

const plain = (s: string | null | undefined) => (s ?? "").normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

function numbersOf(c: MatchCase): Set<string> {
  const typed = [c.caseNumber, c.pwdCaseNumber, c.eta9089CaseNumber, c.nvcCaseNumber].map((n) => plain(n)).filter((n) => n.length >= 10 && /\d{6}/.test(n));
  return new Set([...receiptsOfCase(c).map((r) => plain(r.receipt)), ...typed]);
}

/** Whether a person's identifier tells them apart from others outside one employer: a full name, or an ID with a digit. */
function namesOnePerson(identifier: string): boolean {
  return /\d/.test(identifier) || (identifier.match(/\p{L}{2,}/gu) ?? []).length >= 2;
}

/** Whether a case holds anything a match can rest on, so a case that names nobody and holds no number reads nothing. */
export function canMatch(c: MatchCase): boolean {
  return c.isSample !== true && (plain(c.beneficiaryIdentifier) !== "" || numbersOf(c).size > 0);
}

/** Why `other` is possibly the same person's case as `c`, or null. */
export function possibleMatch(c: MatchCase, other: MatchCase): MatchReason | null {
  if (c._id === other._id || c.isSample || other.isSample) return null;
  if ((c.householdOf ?? c._id) === (other.householdOf ?? other._id)) return null;
  const theirs = numbersOf(other);
  for (const n of numbersOf(c)) if (theirs.has(n)) return { by: "number", number: n.toUpperCase() };
  const person = plain(c.beneficiaryIdentifier);
  if (!person || person !== plain(other.beneficiaryIdentifier)) return null;
  const employer = plain(c.employerName);
  if (employer && employer === plain(other.employerName)) return { by: "person" };
  return namesOnePerson(c.beneficiaryIdentifier!) && namesOnePerson(other.beneficiaryIdentifier!) ? { by: "person" } : null;
}
