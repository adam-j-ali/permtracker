/**
 * What a saved case is called wherever the app, an email or a calendar names it.
 *
 * A case needn't carry an employer or a job title: a person tracking their own case may know neither, and the
 * case stores each as empty text then (the way an absent beneficiary has always been stored). Every name here
 * falls back in one order: the name its owner gave it (roadName), the employer, the person, DOL's case number, then the
 * words the caller passes. The site imports this module too, so the app and the server never name a case two ways.
 *
 * The given name can hold a family member's name, so it's its owner's alone: a view someone else reads (a shared case,
 * a second reminder address, a calendar outside the app while calendarNames.ts is closed) passes the parts it may show
 * and never `roadName`.
 */

import { otherCaseForm } from "./perm/greenCard";
import { CASE_TYPE_LABELS, isCaseType } from "./perm/workVisa";
import { greenCardKindName, roadNameOf } from "./road/caseRoadView";
import { lowerFirst } from "./format";

/** The parts of a case its names are built from. Any may be missing, empty or null. */
export interface CaseNameParts {
  employerName?: string | null;
  positionTitle?: string | null;
  beneficiaryIdentifier?: string | null;
  caseNumber?: string | null;
  /** The kind of case: with nothing else to go by, an H-1B is "Your H-1B", as its own page names it. */
  caseType?: string | null;
  /** The name its owner gave it ("Mom's green card"). Only for the owner's own screens and mail. */
  roadName?: unknown;
}

/** The name its owner gave a case, or "". */
/** What says whose case it is. */
export type WhoseParts = { householdRole?: unknown; ownRoad?: unknown; ownCase?: unknown; caseBasis?: unknown; caseType?: unknown; roadName?: unknown };

const given = (c: object): string => roadNameOf(c, "");

/** A case's given name as a row carries it: the field, or nothing when it has none. */
export function givenNameOf(c: object): { roadName?: string } {
  const name = given(c);
  return name ? { roadName: name } : {};
}

const part = (s: string | null | undefined): string => (s ?? "").trim();

/** What an import stores in the worker field when its file names nobody. */
export const WORKER_PLACEHOLDER = "[NEEDS ENTRY]";

/** The worker's field as it's printed: the import's placeholder reads "Name needed". The stored value never changes. */
export const shownWorker = (value: string | null | undefined): string => (part(value) === WORKER_PLACEHOLDER ? "Name needed" : part(value));

/** The case's heading: its given name, else the employer, the person, DOL's case number, its kind when that isn't a green
 *  card, and last `fallback`. */
export function caseTitle(c: CaseNameParts, fallback = isCaseType(c.caseType) && c.caseType !== "green-card" ? `Your ${CASE_TYPE_LABELS[c.caseType]}` : "Your case"): string {
  return given(c) || part(c.employerName) || shownWorker(c.beneficiaryIdentifier) || part(c.caseNumber) || fallback;
}

/**
 * The line under the heading: the job title, and the person when the heading is the employer's. Under a given name, the
 * employer too. Nothing the heading already says is repeated; "" when nothing is left.
 */
export function caseSubtitle(c: CaseNameParts): string {
  if (given(c)) return [part(c.positionTitle), part(c.employerName), shownWorker(c.beneficiaryIdentifier)].filter(Boolean).join(", ");
  const byEmployer = part(c.employerName) !== "";
  return [part(c.positionTitle), byEmployer ? shownWorker(c.beneficiaryIdentifier) : ""].filter(Boolean).join(", ");
}

/**
 * The person and the job under a heading, on a list where two cases at one employer must be told apart. The person comes
 * first, so a narrow row cuts the job. Each is "" when there's none, and the person when the heading already is them.
 */
export function personThenJob(c: CaseNameParts): [person: string, job: string] {
  const headed = given(c) !== "" || part(c.employerName) !== "";
  return [headed ? shownWorker(c.beneficiaryIdentifier) : "", part(c.positionTitle)];
}

/** The case on one line: the heading, then the line under it, joined by commas. */
export function caseOneLine(c: CaseNameParts, fallback = "Your case"): string {
  return [caseTitle(c, fallback), caseSubtitle(c)].filter(Boolean).join(", ");
}

/**
 * The case inside a sentence ("for J.D. at Acme Corp"): its given name, else the person at the employer, the job at the
 * employer when there's no person, whichever half there is, or `fallback` when there's neither.
 */
export function caseInSentence(c: CaseNameParts, fallback: string): string {
  if (given(c)) return given(c);
  const employer = part(c.employerName);
  // A sentence never reads "Name needed at Acme": an unnamed worker is left out of it.
  const worker = part(c.beneficiaryIdentifier) === WORKER_PLACEHOLDER ? "" : part(c.beneficiaryIdentifier);
  const who = worker || part(c.positionTitle);
  if (who && employer) return `${who} at ${employer}`;
  return who || employer || fallback;
}

/**
 * A case as a notice names it after it's gone: a family member's or the person's own road by whose it is, a firm's case
 * by its person and employer. A spouse's deleted case read "The case for you was deleted" (Dec 20 2026).
 */
export function caseGoneWords(c: CaseNameParts & WhoseParts): string {
  const phrase = caseGonePhrase(c);
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

/** The same inside a sentence: "your spouse's case", "the case for Ana at Acme". A given name keeps its own capital. */
export function caseGonePhrase(c: CaseNameParts & WhoseParts): string {
  return whoseCasePhrase(c) ?? `the case for ${caseInSentence(c, "you")}`;
}

/** A case by the name its person gave it or by whose it is, inside a sentence; null for a firm's case. */
export function whoseCasePhrase(c: WhoseParts): string | null {
  const whose = given(c) ? null : whoseCaseTitle(c);
  return given(c) || (whose ? lowerFirst(whose) : null);
}

/** A kind whose full name is a program's legal one is called by what people call it. */
const SPOKEN_KINDS: Readonly<Record<string, string>> = {
  asylum: "asylum case",
  tps: "TPS case",
  daca: "DACA case",
  n400: "naturalization case",
  o1: "O-1 case",
  opt: "OPT case",
  i751: "I-751 case",
  h4: "H-4 work permit",
  k1: "K-1 fiancé(e) visa",
};

/** The person's own case by its kind: "Your green card through family", "Your DACA case". */
export function yourCaseOfKind(caseBasis: unknown, otherForm?: unknown): string {
  if (caseBasis === "other") return `Your ${otherCaseForm({ otherForm })} case`;
  const spoken = typeof caseBasis === "string" && Object.prototype.hasOwnProperty.call(SPOKEN_KINDS, caseBasis) ? SPOKEN_KINDS[caseBasis] : undefined;
  return `Your ${spoken ?? lowerFirst(greenCardKindName(caseBasis))}`;
}

/** Whose a thing on a case's page is, before its name: "Your documents", "Your spouse's documents". */
export const whoseWord = (householdRole: unknown): string =>
  householdRole === "spouse" ? "Your spouse's" : householdRole === "child" ? "Your child's" : "Your";

/**
 * A family member's case or the person's own, named by whose it is; null for a firm's case. A second case of the
 * person's own beside their road is named by its kind ("Your green card through family"), as its card names it, and a
 * name the person gave either one stays as typed.
 */
export function whoseCaseTitle(c: WhoseParts): string | null {
  if (c.householdRole === "spouse" || c.householdRole === "child") return roadNameOf(c, `${whoseWord(c.householdRole)} case`);
  if (c.ownRoad === true) return roadNameOf(c, "Your case");
  if (c.ownCase === true) {
    if (isCaseType(c.caseType) && c.caseType !== "green-card") return roadNameOf(c, `Your ${CASE_TYPE_LABELS[c.caseType]}`);
    return roadNameOf(c, yourCaseOfKind(c.caseBasis, (c as { otherForm?: unknown }).otherForm));
  }
  return null;
}

/** What tells two cases at one employer apart when neither names its worker. */
export const UNNAMED_CASE_FIELDS = ["positionTitle", "pwdCaseNumber", "eta9089CaseNumber", "pwdFilingDate", "eta9089FilingDate"] as const;

/** The parts of a case `duplicateKey` reads. */
export type DuplicateParts = { employerName: string; beneficiaryIdentifier?: string } & { [K in (typeof UNNAMED_CASE_FIELDS)[number]]?: string };

/** Those parts of a case, for asking whether it's already held (cases.checkDuplicates). */
export function duplicateParts(c: { [K in keyof DuplicateParts]?: string }): DuplicateParts {
  return {
    employerName: c.employerName ?? "",
    beneficiaryIdentifier: c.beneficiaryIdentifier,
    ...Object.fromEntries(UNNAMED_CASE_FIELDS.flatMap((f) => (c[f] ? [[f, c[f]]] : []))),
  };
}

/**
 * The key two cases share when they look like the same case: the employer and the person, compared without case
 * or spaces. A list that names no workers holds many cases at one employer, so there the job, DOL's numbers and the
 * filing days have to agree too. A case without an employer has no key, since two cases nobody named can't be told
 * apart that way.
 */
export function duplicateKey(c: { [K in keyof DuplicateParts]?: string | null }): string | null {
  const employer = part(c.employerName).toLowerCase();
  if (!employer) return null;
  const person = part(c.beneficiaryIdentifier);
  if (person && person !== WORKER_PLACEHOLDER) return `${employer}|${person.toLowerCase()}`;
  return [employer, "", ...UNNAMED_CASE_FIELDS.map((f) => part(c[f]).toLowerCase())].join("|");
}

/**
 * The key two cases share when they're for the same person: the person's identifier, compared without case or the
 * spaces around it. None when the case names nobody, so two cases that name nobody are never the same person.
 */
export function personKey(identifier: string | null | undefined): string | null {
  return part(identifier).toLowerCase() || null;
}

