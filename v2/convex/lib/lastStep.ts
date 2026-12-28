/**
 * The last thing that happened on a case, by its own dates: "PERM certified", with the day. A step's own days
 * (road/caseRoadView.ts), a work visa's filings and answers (perm/workVisa.ts), and never a day still ahead, an expiry
 * or a day something is due.
 */
import { caseRoadView, type RoadCase, type RoadEvent } from "./road/caseRoadView";
import { caseTypeOf, WORK_VISA_DATE_FIELDS, workVisaFieldLabel, type CaseType, type WorkVisaDateField } from "./perm/workVisa";

/** A work visa's days that are something done or answered; the rest are its periods, its season and what's due. */
const HAPPENED = /(Filing|Certification|Approval|Denial|JobOrder|Application|Deficiency|DeficiencyResponse|ReviewRequest)Date$/;
const WORK_VISA_STEPS: readonly WorkVisaDateField[] = WORK_VISA_DATE_FIELDS.filter((f) => HAPPENED.test(f));

/** A road's event that's a day to watch ("Last day to file the PERM"): nothing happened on it. */
const A_DAY_TO_WATCH = /\b(expires?|ends?|due|opens?|by|day to)\b/i;

export function lastStepOf(c: object, today: string): RoadEvent | null {
  const row = c as RoadCase & { caseType?: CaseType | null };
  const kind = caseTypeOf(row);
  const days: RoadEvent[] =
    kind === "green-card"
      ? caseRoadView(row).flatMap((s) => s.events).filter((e) => !A_DAY_TO_WATCH.test(e.label))
      : WORK_VISA_STEPS.flatMap((f) => {
          const date = row[f];
          return typeof date === "string" && date ? [{ label: workVisaFieldLabel(f, kind), date }] : [];
        });
  // Steps are listed in the road's order, so of two on one day the later step wins.
  return days.reduce<RoadEvent | null>((last, e) => (e.date <= today && (!last || e.date >= last.date) ? e : last), null);
}
