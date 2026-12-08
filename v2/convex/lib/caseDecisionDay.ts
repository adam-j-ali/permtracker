/**
 * The day DOL's record moved a PERM case to a status, the day a certification's I-140 window counts from in the
 * next steps (convex/lib/alertNextSteps.ts `nextStepsFor`). One reader for every channel that words those steps: the
 * case alert email (convex/caseAlerts.ts) and the Telegram decision message (convex/telegramSend.ts).
 */
import { dayDolActed } from "./alertNextSteps";
import { one } from "./publicMirror";

/**
 * The day DOL's record moved a PERM case to `status`, from the event the
 * writer logged when it saw the move (scripts/check_watched_cases.py every few
 * minutes, the sweeps twice a day), or null when no event was logged.
 */
export async function dayRecordMoved(caseNumber: string, status: string): Promise<string | null> {
  const row = await one(
    `SELECT max(changed_at) AS seen FROM perm_case_events
      WHERE case_number = ? AND to_status = ?`,
    [caseNumber, status],
  );
  const seen = Number(row?.seen);
  return Number.isFinite(seen) && seen > 0 ? dayDolActed(seen) : null;
}
