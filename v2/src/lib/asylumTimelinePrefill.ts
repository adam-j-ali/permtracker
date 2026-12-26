/**
 * What a saved asylum case can hand the share form (AsylumTimelineShare on the person's own case page), and only what
 * they tick. A saved case is never copied whole: the Privacy Policy says "the ones you pick", so each day, the office and
 * what it decided is a pick of its own, all of them unticked to start.
 */

import { ASYLUM_DATES, ASYLUM_FROM_CASE_OPEN, ASYLUM_OFFICE_CHOICES, ASYLUM_OUTCOMES, type AsylumField } from "@convex/lib/asylumTimeline";
import type { TimelineInput } from "@convex/lib/communityTimeline";
import { isDerivative } from "@convex/lib/derivative";
import { shortDate } from "@convex/lib/months";
import { caseBasisOf } from "@/lib/perm";

type SavedCase = Record<string, unknown>;

/** The case field each of the timeline's fields is read from. A judge's decision has none: it's never offered. */
const FROM_CASE: Readonly<Record<AsylumField, string>> = {
  i589FiledOn: "i589FilingDate",
  asylumBiometricsOn: "asylumBiometricsDate",
  asylumInterviewOn: "asylumInterviewDate",
  asylumDecidedOn: "asylumDecisionDate",
  asylumOutcome: "asylumOfficeOutcome",
  asylumOffice: "asylumOffice",
};

export interface AsylumPick {
  field: AsylumField;
  label: string;
  /** The answer as the person reads it: "Jan 10, 2024", "Referred to an immigration judge". */
  said: string;
  value: string;
  /** The pick this one can't be copied without: what was decided, without its day, is refused by the save. */
  needs?: AsylumField;
}

const labelled = (options: readonly { id: string; label: string }[], id: unknown) => options.find((o) => o.id === id)?.label;

/**
 * What the case offers, in the form's order: each day already behind `today`, what the office decided and the office.
 * Empty while the switch is off, for a case that isn't asylum, for a family member's case on the main applicant's
 * I-589, and while no day has passed, since a timeline needs one.
 */
export function asylumPicksOf(c: SavedCase, today: string, open: boolean = ASYLUM_FROM_CASE_OPEN): AsylumPick[] {
  if (!open || caseBasisOf(c as Parameters<typeof caseBasisOf>[0]) !== "asylum" || isDerivative(c)) return [];
  const days = ASYLUM_DATES.flatMap(({ id, label }): AsylumPick[] => {
    const value = c[FROM_CASE[id]];
    const said = typeof value === "string" && value <= today ? shortDate(value) : null;
    return said ? [{ field: id, label, said, value: value as string }] : [];
  });
  if (days.length === 0) return [];
  const outcome = labelled(ASYLUM_OUTCOMES, c[FROM_CASE.asylumOutcome]);
  const office = labelled(ASYLUM_OFFICE_CHOICES, c[FROM_CASE.asylumOffice]);
  return [
    ...days,
    ...(outcome && days.some((d) => d.field === "asylumDecidedOn")
      ? [{ field: "asylumOutcome" as const, label: "What the office decided", said: outcome, value: c[FROM_CASE.asylumOutcome] as string, needs: "asylumDecidedOn" as const }]
      : []),
    ...(office ? [{ field: "asylumOffice" as const, label: "Asylum office", said: office, value: c[FROM_CASE.asylumOffice] as string }] : []),
  ];
}

/** The form's answers: the ticked picks and nothing else. One that needs another goes only with it. */
export function asylumTimelineFrom(picks: readonly AsylumPick[], ticked: ReadonlySet<AsylumField>): TimelineInput {
  const kept = picks.filter((p) => ticked.has(p.field) && (!p.needs || ticked.has(p.needs)));
  return { category: "asylum", ...Object.fromEntries(kept.map((p) => [p.field, p.value])) };
}
