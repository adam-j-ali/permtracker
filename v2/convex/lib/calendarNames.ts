/**
 * Whether the name its owner gave a case ("Mom's green card") goes to a calendar outside the app: a Google Calendar
 * event's title, or a private calendar address's. The Privacy Policy says those titles name the employer and the step,
 * and a given name can hold a family member's name, so it waits for its own line: the switch is the Convex env var
 * CALENDAR_CASE_NAMES_OPEN, and anything but "on" is off. The app's own calendar shows the name either way. An event keeps the title it was
 * made with until its case next syncs, as an employer's name does.
 *
 * A calendar outside the app is read by whoever shares it: a family, an office. So nothing there says a case is about
 * asylum, a removal case, DACA or TPS. Its events have neutral titles (calendarTypes.ts CALENDAR_EVENT_LABELS), and
 * outsideNamesOf holds back what the person typed that would say it.
 *
 * @module
 */
import { givenNameOf } from "./caseLabel";
import { otherFormEntry } from "./otherForm";

/** The kinds of case that say something about a person a stranger shouldn't learn from a calendar. */
const PRIVATE_BASES: ReadonlySet<unknown> = new Set(["asylum", "tps", "daca"]);
/** A case on another form whose timelines are never listed (a waiver, an I-730: convex/lib/formTimeline.ts). */
const isUnlistedForm = (c: { caseBasis?: unknown; otherForm?: unknown }): boolean =>
  c.caseBasis === "other" && (otherFormEntry(c.otherForm) as { listed?: boolean } | undefined)?.listed === false;
/** Those, and the private bases above. */
const isPrivateKind = (c: { caseBasis?: unknown; otherForm?: unknown }): boolean => PRIVATE_BASES.has(c.caseBasis) || isUnlistedForm(c);

/** A case whose details stay out of anything read outside the app: asylum, TPS, DACA, an unlisted form, or one with a court date. */
export const isPrivateCase = (c: Pick<NamedCase, "caseBasis" | "otherForm" | "courtHearings">): boolean =>
  isPrivateKind(c) || (c.courtHearings?.length ?? 0) > 0;

/** Words that give such a case away in a label somebody typed. */
const TELLING = /asyl|refugee|removal|deport|withholding|\bdaca\b|\btps\b|\beoir\b|immigration (?:court|judge)|\bi-?(?:589|821d?)\b/i;

interface NamedCase {
  caseBasis?: unknown;
  otherForm?: unknown;
  courtHearings?: readonly unknown[];
  employerName?: string;
  beneficiaryIdentifier?: string;
  internalCaseNumber?: string;
}

/**
 * The names a case takes to a calendar outside the app. An asylum, TPS or DACA case's given name never goes, and nor
 * does any case's that holds a telling word. On those cases, and on one with a court hearing, an employer, a person or
 * an internal number typed with such a word stays behind too; anywhere else "TPS Logistics" is only a company.
 * On a never-listed form's case nothing typed goes at all: no list of words says every way of writing a waiver.
 */
export function outsideNamesOf(c: NamedCase): { employerName: string; beneficiaryIdentifier: string; internalCaseNumber?: string; roadName?: string } {
  if (isUnlistedForm(c)) return { employerName: "", beneficiaryIdentifier: "", internalCaseNumber: undefined };
  const privateBasis = isPrivateKind(c);
  const guarded = isPrivateCase(c);
  const kept = (s: string | undefined) => (guarded && s && TELLING.test(s) ? undefined : s);
  const given = calendarCaseNamesOpen() && !privateBasis ? givenNameOf(c) : {};
  return {
    employerName: kept(c.employerName) ?? "",
    beneficiaryIdentifier: kept(c.beneficiaryIdentifier) ?? "",
    internalCaseNumber: kept(c.internalCaseNumber),
    ...(given.roadName && !TELLING.test(given.roadName) ? given : {}),
  };
}

/**
 * A to-do's words as they may leave the app (an email, a push, a calendar address): none ("") on an asylum, TPS or
 * DACA case, on one with a court hearing, or when they hold a telling word. What's sent then says only "Your to-do".
 */
export function outsideTodoWords(c: Pick<NamedCase, "caseBasis" | "otherForm" | "courtHearings">, words: string): string {
  return isPrivateCase(c) || TELLING.test(words) ? "" : words;
}

export function calendarCaseNamesOpen(): boolean {
  return process.env.CALENDAR_CASE_NAMES_OPEN === "on";
}
