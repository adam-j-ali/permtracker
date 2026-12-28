/**
 * Which of a person's cases a line is about, named the way their pages name it: wherever an account holds more than
 * one case, every line that reads one case's figures (what's next, people like you, an estimate, a to-do) says which
 * case it's for. One rule for the home (src/lib/greenCard/build.ts) and the cases cards (MyCasesList).
 *
 * WHICH COUNT. The cases the person keeps as theirs or their family's: never the sample, whose numbers are never
 * theirs, and never a duplicate. With one, there's nothing to tell apart and nothing is said.
 *
 * THE NAME. The name the person gave the case comes first. Else a spouse's or child's case is named by whose it is,
 * the person's own H-1B or H-2 by its kind, and their own road "Your case", or by its kind ("Your green card through a
 * job") when they keep more than one case of their own, or its road has no green card at its end. With more than one
 * employment case of their own, one that holds its category is named by it ("Your EB-5 green card"), so two never
 * read the same.
 */
import { givenNameOf, whoseCaseTitle, yourCaseOfKind } from "./caseLabel";
import { greenCardKindName, roadNameOf } from "./road/caseRoadView";
import { caseBasisOf, hasNoGreenCard, isEbCategory, type CaseBasis } from "./perm/greenCard";
import { CASE_TYPE_LABELS, caseTypeOf, type CaseType } from "./perm/workVisa";

/** The parts of a saved case that say whose it is and what kind. */
export interface WhoseRow {
  isSample?: boolean;
  duplicateOf?: unknown;
  householdRole?: unknown;
  ownVisa?: boolean;
  /** The marks a person's own case is saved with. */
  ownRoad?: unknown;
  ownCase?: unknown;
  caseType?: string | null;
  caseBasis?: unknown;
  ebCategory?: unknown;
  roadName?: unknown;
}

/** A case's name, and whether the person gave it (theirs, so the screen-sharing mask covers it). */
export interface CaseName {
  title: string;
  named: boolean;
}

/** The cases that count as the account's own or its family's. */
export function heldCases<T extends WhoseRow>(cases: readonly T[]): T[] {
  return cases.filter((c) => c.isSample !== true && !c.duplicateOf);
}

/** Whether the account holds more than one case, so each line must say which it's for. */
export function manyCases(cases: readonly WhoseRow[]): boolean {
  return heldCases(cases).length > 1;
}

const workVisa = (c: WhoseRow): CaseType | null => {
  const kind = caseTypeOf({ caseType: (c.caseType ?? null) as CaseType | null });
  return kind !== "green-card" ? kind : c.ownVisa === true ? "h1b" : null;
};

/** The kind a road of the person's own is named by beside their other cases; null where "Your case" says enough. */
export function caseKindOf(c: WhoseRow, cases: readonly WhoseRow[]): string | null {
  if (c.householdRole || workVisa(c)) return null;
  const own = heldCases(cases).filter((x) => !x.householdRole).length;
  return own > 1 || hasNoGreenCard(c) ? greenCardKindName(c.caseBasis) : null;
}

const ownEmployment = (c: WhoseRow): boolean => !c.householdRole && !workVisa(c) && caseBasisOf(c as { caseBasis?: CaseBasis | null }) === "employment";

const categoryName = (c: WhoseRow): string | null =>
  ownEmployment(c) && isEbCategory(c.ebCategory) ? `Your ${c.ebCategory === "EB-2-NIW" ? "NIW" : c.ebCategory} green card` : null;

/** "Your EB-5 green card" where the person keeps another employment case to tell this one from; else null. */
function byCategory(c: WhoseRow, cases: readonly WhoseRow[]): string | null {
  return heldCases(cases).filter(ownEmployment).length < 2 ? null : categoryName(c);
}

/** The name the person gave the case, else a family member's, a work visa's, or the person's own road's (`road`). */
function named(c: WhoseRow, road: string): CaseName {
  const visa = workVisa(c);
  const generated =
    c.householdRole === "spouse" ? "Your spouse's case" : c.householdRole === "child" ? "Your child's case" : visa ? `Your ${CASE_TYPE_LABELS[visa]}` : road;
  const title = roadNameOf(c, generated);
  return { title, named: title !== generated };
}

/** A case's name among the account's cases, by the rule at the top of this file. */
export function caseNameOf(c: WhoseRow, cases: readonly WhoseRow[]): CaseName {
  return named(c, byCategory(c, cases) ?? (caseKindOf(c, cases) ? yourCaseOfKind(c.caseBasis) : "Your case"));
}

/**
 * A case's name on its own page, which can't see the account's other cases: the kind is always said ("Your DACA case",
 * "Your EB-2 green card"), so the page and the card that opened it never read as two things. "Your case" only until a
 * kind is picked.
 */
export function caseNameAlone(c: WhoseRow): CaseName {
  return named(c, categoryName(c) ?? (c.caseBasis ? yourCaseOfKind(c.caseBasis) : "Your case"));
}

/** A line's case, said under it: "For your green card through a job". A name the person gave stays as typed. */
export function forCase(n: CaseName): string {
  return `For ${n.named ? n.title : `y${n.title.slice(1)}`}`;
}

/** A case as a server list holds it: whose it is, and what names it. */
export interface ListedRow extends WhoseRow {
  employerName?: string | null;
  beneficiaryIdentifier?: string | null;
  caseNumber?: string | null;
}

/** Whether a case is the account holder's own or their household's, by the marks it was saved with, never one kept for a client. */
export function isOwnCaseMarked(c: { ownRoad?: unknown; ownCase?: unknown; ownVisa?: unknown; householdRole?: unknown }): boolean {
  return c.ownRoad === true || c.ownCase === true || c.ownVisa === true || !!c.householdRole;
}

/**
 * What a list that heads a row with its employer calls a case that has none: the name the case's own pages give it.
 * Null where the row already has something to go by (a given name, an employer, or, on a case that isn't marked as the
 * person's own, a person or a number).
 */
export function unnamedRowName(c: ListedRow, cases: readonly ListedRow[]): string | null {
  if (roadNameOf(c, "") || c.employerName) return null;
  if (!isOwnCaseMarked(c) && (c.beneficiaryIdentifier || c.caseNumber)) return null;
  return caseNameOf(c, cases).title;
}

/** Whether another of the person's own cases is at the same employer, whose name then can't tell the two apart. */
function sharesEmployer(c: ListedRow, cases: readonly ListedRow[]): boolean {
  const own = (x: ListedRow) => isOwnCaseMarked(x) && !x.householdRole;
  return own(c) && !!c.employerName && cases.some((x) => x !== c && own(x) && x.employerName === c.employerName);
}

/**
 * The parts a list that heads its rows with caseTitle needs to name one, the timeline and its picker: a family member's
 * case by whose it is, the name given to it, or the name its own pages give it, which also tells two of the person's own
 * at one employer apart. A client's case carries its person for that, and with no employer its number, the next thing
 * caseTitle reads.
 */
export function rowNameParts(c: ListedRow, cases: readonly ListedRow[]): { roadName?: string; beneficiaryIdentifier?: string; caseNumber?: string } {
  if (c.householdRole) return { roadName: whoseCaseTitle(c) ?? "" };
  const person = !isOwnCaseMarked(c) && c.beneficiaryIdentifier ? { beneficiaryIdentifier: c.beneficiaryIdentifier } : {};
  const given = givenNameOf(c);
  if (given.roadName) return { ...given, ...person };
  const name = sharesEmployer(c, cases) ? caseNameOf(c, cases).title : unnamedRowName(c, cases);
  if (name) return { roadName: name };
  if (c.employerName) return person;
  return { ...person, ...(c.caseNumber ? { caseNumber: c.caseNumber } : {}) };
}

/**
 * The person's own case with no employer, named by its kind, where the account's other cases can't be seen: the case's
 * page and the recent changes, on a managing account too. Null for every other case, which has something to go by.
 */
export function ownTitleAlone(c: ListedRow): string | null {
  return isOwnCaseMarked(c) && !c.employerName ? caseNameAlone(c).title : null;
}
