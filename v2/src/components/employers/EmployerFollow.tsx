import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { EmployerFollowForm } from "@/components/employers/EmployerFollowForm";
import { ChartTips } from "@/components/data/ChartTips";
import { StatusRibbon, ribbonLegend, ribbonParts } from "@/components/employers/StatusRibbon";
import { defaultFollowScope } from "@/lib/employerCaseMoves";
import { longDate, workedLabel, type EmployerMove, type EmployerStageRow } from "@/lib/employerStages";
import { formatInt } from "@/lib/format";
import { monthDay } from "@convex/lib/months";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";
import { FoldCaret } from "@/components/data/Fold";

/**
 * Follow an employer: what its pending cases look like today, what DOL has
 * done to them as a group, and a form to hear about the next time, with a
 * tick box that adds every case's own changes (src/lib/employerCaseMoves.ts).
 *
 * The bar and the rail carry the content; the words are the legend. Every
 * rail entry is a sentence naming who acted, dated by the day this site
 * recorded it, with no reason, because DOL gives none. The markers reuse the
 * bar's colours: amber for a hold, lime for a batch certified, brick for a
 * batch denied, grey for everything that is neither.
 */

const RAIL_SHOWN = 6;

function markerClass(m: EmployerMove): string {
  if (m.key.includes("|hold-on|")) return "bg-data-warn-ink";
  if (m.key.endsWith("|CERTIFIED")) return "bg-primary";
  if (m.key.endsWith("|DENIED")) return "bg-data-bad-ink";
  return "bg-background";
}

function MoveItem({ m }: { m: EmployerMove }) {
  return (
    <li className="relative grid grid-cols-1 gap-y-0.5 py-2 pl-6 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-x-4">
      <span aria-hidden="true" className={`absolute -left-[9px] top-3.5 h-4 w-4 border border-input ${markerClass(m)}`} />{" "}
      {/* The short month, as in a table: in the narrow column a long one ran a two-day move's date to three lines. */}
      <span className="text-sm font-semibold tabular-nums text-muted-foreground">{workedLabel(m.worked, (d) => monthDay(d) ?? d)}</span>{" "}
      <span className="text-base font-bold [overflow-wrap:anywhere]">{m.sentence}</span>
    </li>
  );
}

export function EmployerFollow({
  slug,
  name,
  row,
  moves,
  logFrom,
  asOf,
  docMissing = false,
  showPending = true,
  className,
  level = 2,
}: {
  slug: string;
  name: string;
  /** This employer's census row, or null when it has under five pending cases. */
  row: EmployerStageRow | null;
  /** This employer's employer-wide moves, newest first. */
  moves: EmployerMove[];
  logFrom: string | null;
  asOf: string | null;
  /**
   * The employer census couldn't be read, or is more than eight days old.
   * Then neither the bar nor the rail can be drawn, and the panel says so:
   * "Nothing employer-wide" over a stale document would be a false statement.
   */
  docMissing?: boolean;
  /** False where the page already draws its pending cases (the employer page's queue band). */
  showPending?: boolean;
  /** Replaces the default top margin, as inside a grid where the row sets the spacing. */
  className?: string;
  /** 3 inside a page part that has its own heading. */
  level?: 2 | 3;
}) {
  const Heading = level === 3 ? "h3" : "h2";
  const parts = row ? ribbonParts(row) : null;
  const legend = parts ? ribbonLegend(parts) : [];
  const shown = moves.slice(0, RAIL_SHOWN);
  return (
    <section id="follow" className={cn("@container scroll-mt-28 border-2 border-border bg-card p-4 shadow-hard sm:p-6", className ?? "mt-10")}>
      <Heading className="font-heading text-xl font-bold">Follow {name}</Heading>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
        An email when DOL moves its cases as a group: five or more on or off hold in a day, or a batch decided well above its usual pace.
      </p>{" "}
      {/* Wide: what has happened on the left, the form on the right, each as tall as its own content. Narrow: the
          form under the record, as it always was. By the box's own width, never the screen's: beside the data rail
          a 1024px screen leaves this box under 600px, and the form a 220px column. */}
      <div className="mt-3 grid grid-cols-1 gap-x-10 gap-y-4 sm:mt-6 sm:gap-y-6 [&>*]:min-w-0 @3xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div>
          {showPending && parts && parts.pending > 0 ? (
            <div className="mb-4 sm:mb-6">
              <p className="text-base font-bold">
                {`Its ${formatInt(parts.pending)} pending PERM cases${asOf ? `, as of ${longDate(asOf)}` : ""}`}
              </p>{" "}
              <ChartTips label="Where its pending cases sit" className="mt-2">
                <StatusRibbon parts={parts} label={legend.map((l) => l.text).join("; ")} />
              </ChartTips>{" "}
              <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                {legend.map((l) => (
                  <Fragment key={l.key}>
                    <li className="flex items-center gap-2">
                      <span aria-hidden="true" className={`inline-block h-3.5 w-3.5 shrink-0 border border-input ${l.cls}`} />{" "}
                      <span>{keepWhole(l.text)}</span>
                    </li>{" "}
                  </Fragment>
                ))}
              </ul>
            </div>
          ) : docMissing ? (
            <p className="mb-6 text-base text-soft">
              Today&apos;s picture of its pending cases isn&apos;t available: the site&apos;s
              employer census couldn&apos;t be read or is more than eight days old. This usually
              clears by the next day.
            </p>
          ) : !showPending ? null : (
            <p className="mb-6 text-base text-soft">
              {`Fewer than five of its PERM cases are pending${asOf ? ` as of ${longDate(asOf)}` : ""}, and the census that draws this bar starts at five.`}
            </p>
          )}{" "}
          <p className="text-base font-bold">What DOL has done to its cases as a group</p>{" "}
          {docMissing ? (
            <p className="mt-2 text-base text-soft">
              The record of group moves couldn&apos;t be read just now, so this can&apos;t say
              whether DOL has moved its cases as a group. Following still works.
            </p>
          ) : shown.length === 0 ? (
            <p className="mt-2 text-base text-soft">
              {logFrom ? `Nothing employer-wide since this site's record began on ${longDate(logFrom)}.` : "Nothing employer-wide in this site's record."}
            </p>
          ) : (
            <ol className="mt-3 border-l-2 border-border">
              {shown.map((m) => (
                <Fragment key={m.key}>
                  <MoveItem m={m} />{" "}
                </Fragment>
              ))}
            </ol>
          )}{" "}
          {!docMissing && moves.length > RAIL_SHOWN ? (
            <details className="group/fold mt-2">
              <summary className="min-h-11 cursor-pointer py-2 text-sm font-bold link flex items-center gap-1.5">
                {`Show the ${formatInt(moves.length - RAIL_SHOWN)} earlier ${moves.length - RAIL_SHOWN === 1 ? "move" : "moves"}`}
                {" "}
                <FoldCaret />
              </summary>
              <ol className="mt-1 border-l-2 border-border">
                {moves.slice(RAIL_SHOWN).map((m) => (
                  <Fragment key={m.key}>
                    <MoveItem m={m} />{" "}
                  </Fragment>
                ))}
              </ol>
            </details>
          ) : null}
        </div>{" "}
        <div className="border-t-2 border-border pt-3 sm:pt-5 @3xl:border-l-2 @3xl:border-t-0 @3xl:pl-10 @3xl:pt-0">
          <EmployerFollowForm
            slug={slug}
            source="employer-page"
            // Under five pending cases the census has no row, and that's a known small number. An unread census
            // isn't: the box opens on the size that can never flood an inbox.
            defaultScope={defaultFollowScope(docMissing ? null : (row?.pending ?? 0))}
          />{" "}
          {/* For the reader who is here for work: what the tick box is for, on its own page. */}
          <p className="mt-3 text-sm print:hidden">
            <IntentLink href="/for-employers" className="link inline-flex min-h-11 items-center">
              PERM tracking for HR and legal teams
            </IntentLink>
          </p>
        </div>
      </div>
    </section>
  );
}
