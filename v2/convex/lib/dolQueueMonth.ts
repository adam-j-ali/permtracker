import { analystReviewQueue, type PermQueueRow, type PwdQueueRow } from "./dolProcessingTimes";
import { wageQueue, type DolQueue } from "./mailKinds";

/**
 * The month one DOL queue is on, from a stored reading of DOL's table: the one rule the alerts fire by and the forms
 * answer from. Null when DOL prints no month for it.
 */
export function frontierFor(
  queue: DolQueue,
  snapshot: { permQueues: readonly PermQueueRow[]; pwdQueues: readonly Pick<PwdQueueRow, "program" | "oewsReceiptDate" | "nonOewsReceiptDate">[] },
): string | null {
  const wage = wageQueue(queue);
  if (!wage) return analystReviewQueue(snapshot.permQueues)?.priorityDate ?? null;
  const row = snapshot.pwdQueues.find((q) => q.program.toUpperCase() === wage.program);
  if (!row) return null;
  return wage.survey === "oews" ? row.oewsReceiptDate : row.nonOewsReceiptDate;
}
