/**
 * The dates the timeline and the full calendar draw for a case that isn't on the PERM or family road: a DACA, TPS, asylum, citizenship,
 * O-1, OPT, H-4, K-1 or I-751 case (its road's own days, as its case page lists them), and an H-1B, H-2 or CW-1 case
 * (its own fields). Null for a PERM or family case, whose dates both read field by field.
 */
import { LATER_DECISION_LABELS, laterDecisionsShown, type LaterDecisionField } from "./laterDecisions";
import { roadDays } from "./roadDays";
import { ROAD_DAY_LABELS } from "./roadDayWords";
import { ownRoadDates, type RoadCase } from "./road/caseRoadView";
import { savedFactUseOpen } from "./savedFactUses";
import { h1bDeniedOn, WORK_VISA_DATE_FIELDS, workVisaFieldLabel, type CaseType } from "./perm/workVisa";

export interface OwnDate {
  label: string;
  date: string;
  /** The case field that holds it; none for a day worked out or read from a request for evidence. */
  field?: string;
}

/** A denied petition's start and end are the stay it asked for, never time in status. */
const ASKED_FOR: ReadonlySet<string> = new Set(["h1bStartDate", "h1bEndDate"]);

export function ownDatesOf(c: RoadCase & { caseType?: CaseType | null }, today: string): OwnDate[] | null {
  if (c.caseType && c.caseType !== "green-card") {
    const denied = c.caseType === "h1b" && h1bDeniedOn(c as { h1bDenialDate?: unknown }) !== null;
    const later = Object.entries(laterDecisionsShown(c)).map(([field, date]) => ({ field, label: LATER_DECISION_LABELS[field as LaterDecisionField], date }));
    return sorted([...later, ...WORK_VISA_DATE_FIELDS.flatMap((field) => {
      const date = c[field];
      if (typeof date !== "string" || !date || (denied && ASKED_FOR.has(field))) return [];
      return [{ field, label: workVisaFieldLabel(field, c.caseType), date }];
    })]);
  }
  const own = ownRoadDates(c);
  if (!own) return null;
  // A DACA or TPS road holds its own days ahead already; an asylum case's day 150 is counted, not saved.
  const day150 = c.caseBasis === "asylum" && c.caseStatus !== "closed" && savedFactUseOpen("roadDays") ? roadDays(c, today) : [];
  return sorted([...own, ...day150.map((d) => ({ label: ROAD_DAY_LABELS[d.type], date: d.date }))]);
}

const sorted = (dates: OwnDate[]): OwnDate[] => dates.sort((a, b) => a.date.localeCompare(b.date));
