/**
 * The deadlines a reminder, the Monday email, the day-7 email or an outside calendar may name: the central list without
 * the kinds whose switch is off, since the Privacy Policy doesn't say yet that their days leave the app. The app's own
 * pages list them either way.
 */
import { i539Open } from "./i539";
import { whileN400RemindersOpen } from "./naturalization";
import { whileOptRemindersOpen } from "./optRoad";
import { h2AppealOpen, isWorkVisaDetailDeadline, workVisaDetailsOpen } from "./workVisaDetails";

export interface DeadlineSwitches {
  /** A naturalization case's first day to file (naturalization.ts n400RemindersOpen). */
  n400?: boolean;
  /** An OPT case's days (optRoad.ts optRemindersOpen). */
  opt?: boolean;
  /** An H-1B or H-2 case's days worked out from a switched fact (workVisaDetails.ts). */
  workVisaDetails?: boolean;
  /** The day to appeal DOL's decision on an H-2 application, its own switch in the same file. */
  h2Appeal?: boolean;
  /** An answer due on the person's own I-539 (i539.ts). */
  i539?: boolean;
}

/** Those deadlines, each switch read from this deployment unless it's given. */
export function whileSwitchesOpen<T extends { type: string }>(deadlines: readonly T[], { n400, opt, workVisaDetails = workVisaDetailsOpen(), h2Appeal = h2AppealOpen(), i539 = i539Open() }: DeadlineSwitches = {}): T[] {
  return whileOptRemindersOpen(whileN400RemindersOpen(deadlines, n400), opt).filter(
    (d) => (d.type === "h2_appeal_due" ? h2Appeal : workVisaDetails || !isWorkVisaDetailDeadline(d.type)) && (i539 || d.type !== "i539_rfe_due"),
  );
}
