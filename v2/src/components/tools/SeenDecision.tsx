import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { prettyStatus } from "@/components/queue/stages";
import { daysBetween } from "@/lib/time";

/**
 * A case DOL decided whose decision day DOL hasn't printed yet. Never the day we looked as the decision's day: on or
 * just before a move a daily check saw, and by that day when the check isn't daily or first saw the case decided.
 */
export function SeenDecision({
  status,
  seen,
  filedOn,
  daily = true,
}: {
  /** DOL's status now: a withdrawal is the employer's act, never DOL's decision. */
  status: string;
  seen: { day: string; from: string | null } | null;
  /** The filing day, for how long it took. */
  filedOn?: string | null;
  /** Whether open cases of this program are asked every day. */
  daily?: boolean;
}) {
  if (!seen) return <>DOL prints its decision date in its next quarterly file.</>;
  const ended = /withdr/i.test(status) ? "It was withdrawn" : "DOL decided it";
  const took = filedOn ? daysBetween(filedOn.slice(0, 10), seen.day) : 0;
  return (
    <>
      {seen.from ? (
        <>
          {ended} {daily ? "on or just before" : "by"} {formatAsOf(seen.day)}, when our {daily ? "daily check" : "check"} saw it
          move from {prettyStatus(seen.from)}
        </>
      ) : (
        <>
          {ended} by {formatAsOf(seen.day)}, the first day our {daily ? "daily check" : "check"} saw the case
        </>
      )}
      {took > 0 ? <>, {formatInt(took)} days after filing</> : null}. DOL prints its own decision date in its next quarterly file.
    </>
  );
}
