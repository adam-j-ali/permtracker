import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";

import { FinePrint } from "@/components/data/FinePrint";
import { ListPages } from "@/components/ui/list-pages";
import { getProcessingTimesHistory } from "@/lib/db/processingTimes";
import { getStageStats } from "@/lib/db/stageStats";
import { formatAsOf, formatMonth } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { furthestWatched, reconsiderationPosted } from "@/lib/reconsiderationPosted";
import { softFail } from "@/lib/softRead";
import { reconsiderationOutcome } from "@/lib/stageMoves";
import { cn } from "@/lib/utils";
import { formatShareOf } from "@convex/lib/format";

/**
 * How long a reconsideration request takes, inside the appeal guide, read when the page renders.
 *
 * Two records, kept apart. DOL's own: the month of requests its processing-times page said it was working
 * on, on every reading kept, and the day that line left the page (October 31, 2026). Ours: of the requests
 * the daily check watched arrive, how many had an answer by the furthest day enough of them have been
 * followed to, and how the decided ones ended. Ours shows only from a document built by the rule that leaves
 * the record's catch-up out (it carries `since`): before that, cases first seen already waiting would be
 * counted as new arrivals. A failed read says where the figures live instead.
 */
const STAGE = "RECONSIDERATION APPEALS";

export async function ReconsiderationNow({ part = "all" }: { part?: "all" | "dol" } = {}) {
  const [history, stats] = await Promise.all([
    getProcessingTimesHistory(120).catch(softFail("ReconsiderationNow.getProcessingTimesHistory", null)),
    getStageStats().catch(softFail("ReconsiderationNow.getStageStats", null)),
  ]);
  const posted = history ? reconsiderationPosted(history) : null;
  const ours = stats?.since ? stats : null;
  // The stage page prints our own record from the cases themselves; it asks for DOL's posting alone.
  const watched = ours && part === "all" ? furthestWatched(ours.durations?.find((d) => d.stage.toUpperCase() === STAGE)?.curve ?? []) : null;
  const outcome = ours && part === "all" ? reconsiderationOutcome(ours.exits) : null;
  const since = ours ? formatAsOf(ours.since) : null;

  if (!posted && !watched && !outcome) {
    return (
      <p>
        The live figures are unavailable for the moment. The{" "}
        <IntentLink href="/perm-rfi-audit#step-by-step" className="link">
          RFI, audit and appeal page
        </IntentLink>{" "}
        carries what our record holds.
      </p>
    );
  }

  return (
    <div className={cn("not-prose text-base leading-relaxed", part === "dol" ? "mt-6 border-t-2 border-border pt-5" : "my-6 object p-5 sm:p-6")}>
      {posted ? (
        <div>
          <p className="text-sm font-bold text-muted-foreground">DOL&apos;s last posting</p>{" "}
          <p className="mt-1 font-heading text-3xl font-bold leading-tight">
            About {posted.last.monthsBehind} {posted.last.monthsBehind === 1 ? "month" : "months"} behind
          </p>{" "}
          <p className="mt-2">
            On {formatAsOf(posted.last.asOf)}, DOL&apos;s processing-times page said it was working on reconsideration
            requests from {formatMonth(posted.last.month)}.
          </p>{" "}
          {posted.droppedAsOf ? (
            <p className="mt-3">
              DOL&apos;s page has left this line out since its {formatAsOf(posted.droppedAsOf)} update, so no newer
              official month exists.
            </p>
          ) : null}{" "}
          <FinePrint summary="Every month DOL posted, newest first" className="mt-2">
            <ul id="dol-reconsideration-months" className="list-disc pl-5 text-base">
              {[...posted.runs].reverse().map((r) => (
                <Fragment key={r.from}>
                  <li>
                    <b className="font-bold">{formatMonth(r.month)}:</b>{" "}
                    {r.from === r.to ? `posted ${formatAsOf(r.from)}` : `posted from ${formatAsOf(r.from)} to ${formatAsOf(r.to)}`}
                  </li>{" "}
                </Fragment>
              ))}
            </ul>{" "}
            <ListPages
              listId="dol-reconsideration-months"
              total={posted.runs.length}
              perPage={25}
              phonePerPage={10}
              paramKey="months"
              noun="posted months"
            />
          </FinePrint>
        </div>
      ) : null}{" "}
      {watched || outcome ? (
        <div className={posted ? "mt-5 border-t-2 border-border pt-5" : undefined}>
          <p className="text-sm font-bold text-muted-foreground">Our own record{since ? `, since ${since}` : ""}</p>{" "}
          {watched ? (
            <p className="mt-1">
              Of the {formatInt(watched.eligible)} requests our check watched arrive and has followed for at
              least {watched.days} days,{" "}
              <b className="font-bold">
                {formatInt(watched.left)} ({formatShareOf(watched.left, watched.eligible)}) had an answer by then
              </b>
              .
            </p>
          ) : null}{" "}
          {outcome ? (
            <p className={watched ? "mt-2" : "mt-1"}>
              Of the {formatInt(outcome.decided)} requests it has seen decided, {formatInt(outcome.certified)} (
              {formatShareOf(outcome.certified, outcome.decided)}) ended in certification, {formatInt(outcome.reopened)} were
              sent back for review or put on hold, and {formatInt(outcome.refused)} were refused with a NORD or a denial.
            </p>
          ) : null}{" "}
          <p className="mt-2 text-sm text-muted-foreground">
            A request already waiting when our record began isn&apos;t timed, because its start isn&apos;t known.
          </p>{" "}
          <p className="mt-3">
            <IntentLink href="/perm-rfi-audit/reconsideration-appeals" className="link">
              Every request waiting now, and every one answered since then
            </IntentLink>
            , with how long each waited.
          </p>
        </div>
      ) : null}
    </div>
  );
}
