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
  drawn = false,
}: {
  /** DOL's status now: a withdrawal is the employer's act, never DOL's decision. */
  status: string;
  seen: { day: string; from: string | null } | null;
  /** The filing day, for how long it took. */
  filedOn?: string | null;
  /** Whether open cases of this program are asked every day. */
  daily?: boolean;
  /** The two days and the wait are drawn above (DecidedPath), so the sentence only says what our day is. */
  drawn?: boolean;
}) {
  if (!seen) return <>DOL prints its decision date in its next quarterly file.</>;
  const later = "DOL prints its own decision date in its next quarterly file.";
  if (drawn) {
    const act = /withdr/i.test(status) ? "it was withdrawn" : "DOL decided it";
    return seen.from ? (
      <>
        Our {daily ? "daily check" : "check"} saw it move from {prettyStatus(seen.from)} that day, so {act}{" "}
        {daily ? "then or just before" : "by then"}. {later}
      </>
    ) : (
      <>
        That&apos;s the first day our {daily ? "daily check" : "check"} saw the case, so {act} by then. {later}
      </>
    );
  }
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
      {took > 0 ? <>, {formatInt(took)} days after filing</> : null}. {later}
    </>
  );
}
