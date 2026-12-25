/**
 * Where a road waiting on DOL sits: when it was filed, beside the filing month (PERM) or day (a wage request) DOL is
 * deciding. The Monday email, the day-7 note and the check-in say this one line. It says where DOL is, never when a
 * case will be decided or why one is still open.
 *
 * Nothing for a step that isn't at DOL or is decided, a case with no filing day (its own date, else the day in its DOL
 * number), or a line that couldn't be read or is too old (./dolCheck.ts).
 */
import { dolFiledDays, pastDol, waitsOnDol, type DolWaitCase } from "../../src/lib/dolWait";
import { isPermWageRequest, programOf } from "../../src/lib/flagCaseNumber";
import { permLineSentence } from "../../src/lib/permLine";
import { lineSentence } from "../../src/lib/pwdLine";
import type { DolLines } from "./dolCheck";
import { longDate, monthYear } from "./months";
import { caseRoadView, stepAt, type RoadCase } from "./road/caseRoadView";

/** Whose filing it is, as the sentence opens: the reader's own road, or their household's. */
function filedBy(c: RoadCase, what: string): string {
  const role = (c as { householdRole?: unknown }).householdRole;
  return role ? `Your ${role === "spouse" ? "spouse" : "child"}'s ${what} was filed` : "You filed";
}

/** A wage request still in DOL's line: a PERM job's, and in process wherever DOL's status is on the case. */
function wageInLine(c: DolWaitCase): boolean {
  const watched = c.caseNumber?.trim();
  const live = watched && programOf(watched) === "pwd" ? c.liveStatus?.trim().toUpperCase() : null;
  if (live && live !== "IN PROCESS") return false;
  const number = c.pwdCaseNumber?.trim() || (watched && programOf(watched) === "pwd" ? watched : null);
  return !number || isPermWageRequest(number);
}

export function dolPlaceLine(c: RoadCase, lines: DolLines | null | undefined, today: string): string | null {
  if (!lines) return null;
  const step = stepAt(caseRoadView(c))?.id;
  const waiting = c as DolWaitCase;
  if ((step !== "perm" && step !== "pwd") || !waitsOnDol({ ...waiting, pastDol: pastDol(waiting) })) return null;
  const filed = dolFiledDays(waiting)[step];
  if (!filed || filed > today) return null;

  if (step === "perm") {
    const line = lines.perm;
    const month = filed.slice(0, 7);
    const named = monthYear(month);
    if (!line || !named) return null;
    const opening = `${filedBy(c, "PERM")} in ${named}`;
    if (month === line.month) return `${opening}, the month DOL is deciding now, by our daily check of ${longDate(line.asOf)}.`;
    return `${opening}. ${permLineSentence(line)}${month < line.month ? " Some cases filed before that month are still open." : ""}`;
  }

  const line = lines.pwd;
  const named = longDate(filed);
  if (!line || !named || !wageInLine(waiting)) return null;
  const opening = `${filedBy(c, "wage request")} on ${named}`;
  if (filed === line.day) return `${opening}, the day DOL is deciding now, by our daily check of ${longDate(line.asOf)}.`;
  return `${opening}. ${lineSentence(line, { frontier: null, asOf: null })}${filed < line.day ? " Some requests filed before that day are still open." : ""}`;
}
