/**
 * The deadlines a reminder, the Monday email, the day-7 email or an outside calendar may name: the central list without
 * the kinds whose switch is off, since the Privacy Policy doesn't say yet that their days leave the app. The app's own
 * pages list them either way.
 */
import { i539Open } from "./i539";
import { whileN400RemindersOpen } from "./naturalization";
import { whileOptRemindersOpen } from "./optRoad";
import { isWorkVisaDetailDeadline, workVisaDetailsOpen } from "./workVisaDetails";

export interface DeadlineSwitches {
  /** A naturalization case's first day to file (naturalization.ts n400RemindersOpen). */
  n400?: boolean;
  /** An OPT case's days (optRoad.ts optRemindersOpen). */
  opt?: boolean;
  /** An H-1B or H-2 case's days worked out from a switched fact (workVisaDetails.ts). */
  workVisaDetails?: boolean;
  /** An answer due on the person's own I-539 (i539.ts). */
  i539?: boolean;
}

/** Those deadlines, each switch read from this deployment unless it's given. */
export function whileSwitchesOpen<T extends { type: string }>(deadlines: readonly T[], { n400, opt, workVisaDetails = workVisaDetailsOpen(), i539 = i539Open() }: DeadlineSwitches = {}): T[] {
  return whileOptRemindersOpen(whileN400RemindersOpen(deadlines, n400), opt).filter(
    (d) => (workVisaDetails || !isWorkVisaDetailDeadline(d.type)) && (i539 || d.type !== "i539_rfe_due"),
  );
}
