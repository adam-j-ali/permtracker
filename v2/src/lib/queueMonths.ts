import { frontierFor } from "@convex/lib/dolQueueMonth";
import { DOL_QUEUES, type DolQueue } from "@convex/lib/mailKinds";
import { longDate, monthYear } from "@convex/lib/months";
import type { ProcessingTimesSnapshot } from "@/lib/db/processingTimes";
import type { PermLine } from "@/lib/permLine";

/** The month one DOL queue is on, and the sentence that says so with its source and day. */
export interface QueueMonth {
  month: string;
  standing: string;
}
export type QueueMonths = Partial<Record<DolQueue, QueueMonth>>;

/**
 * Where each DOL queue is, for the form that offers an alert on a month: DOL's table, and for PERM our own check of
 * DOL's case status when it's further along, the two readings the alert itself fires by (convex/queueAlerts.ts).
 */
export function queueMonths(times: ProcessingTimesSnapshot | null, line: PermLine | null): QueueMonths {
  const out: QueueMonths = {};
  for (const queue of times ? DOL_QUEUES : []) {
    const month = frontierFor(queue, times!)?.slice(0, 7);
    const day = longDate(queue === "perm" ? times!.permAsOf : times!.pwdAsOf);
    if (month) out[queue] = { month, standing: `DOL is on ${monthYear(month)}, by its own table${day ? ` of ${day}` : ""}.` };
  }
  if (line && (!out.perm || line.month >= out.perm.month)) {
    out.perm = { month: line.month, standing: `DOL is on ${monthYear(line.month)}, by our check of its case status on ${longDate(line.asOf)}.` };
  }
  return out;
}
