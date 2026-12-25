import { certifiedShareOfOutcomes } from "@convex/lib/approval";
import type { ActivityDay } from "@/lib/activityStats";
import { formatDays, formatInt, formatShareOf } from "@/lib/format";
import { Fragment, type ReactNode } from "react";
import { EnvelopeSimpleIcon, SealCheckIcon, TimerIcon } from "@phosphor-icons/react/ssr";

import { ChartTips } from "@/components/data/ChartTips";
import { FinePrint } from "@/components/data/FinePrint";
import { SplitBar } from "@/components/data/FigureVisual";
import { kindsOf, type FigureKind } from "@/lib/sourceKind";
import { formatAsOf } from "@/lib/dolFormat";
import type { RfiClock } from "@/lib/perm";
import { stageDurationFor, type StageStats } from "@/lib/db/stageStats";
import {
  MOVE_FILL,
  movesFrom,
  parseRfiPath,
  reconsiderationOutcome,
  sumOutcomes,
  type MoveRow,
} from "@/lib/stageMoves";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";
import { statusAnchor } from "@/lib/statusDictionary";

/**
 * What happens next at each step, from our own sweep of every PERM case: the
 * RFIs it watched DOL issue (how many are still open, how long the reply takes,
 * how long the decision takes after it, how the decided ones ended) and, for
 * every review stage, where its cases went next.
 *
 * Built Oct 16 2026 so the page answers what a competitor answers for RFIs,
 * from a sweep of every case rather than a watch list, and for every stage
 * rather than the RFI alone. Each figure names its count and window.
 */

const pct = (x: number) => formatShareOf(x, 1);

/** The stages a case can be diverted into, in the order the process runs. */
const STEPS: ReadonlyArray<{ status: string; title: string }> = [
  { status: "RFI ISSUED", title: "After an RFI" },
  { status: "APPLICATION ON HOLD", title: "After a hold" },
  { status: "DENIED", title: "After a denial" },
  { status: "RECONSIDERATION APPEALS", title: "After a motion to reconsider" },
  { status: "NORD ISSUED", title: "After a NORD" },
  { status: "REQUEST FOR REVIEW", title: "After a request for review" },
  { status: "BALCA APPEALS", title: "After a BALCA appeal" },
];

function Figure({
  icon,
  label,
  value,
  kind,
  visual,
  children,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  /** The kind of source the figure comes from (src/lib/sourceKind.ts). */
  kind: FigureKind;
  /** A small picture of the figure, drawn under the number. */
  visual?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div data-source-kind={kindsOf(kind).join(" ")} className="flex h-full flex-col border-2 border-border bg-card p-4 shadow-hard-sm sm:p-5">
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <span aria-hidden="true" className="inline-flex shrink-0 [&_svg]:size-4">
          {icon}
        </span>
        {label}
      </p>{" "}
      <p className="mt-1 font-heading text-3xl font-bold tabular-nums">{value}</p>{" "}
      {visual ? <div className="mt-2">{visual}</div> : null}{" "}
      {children ? <div className="mt-2 text-sm leading-relaxed text-soft">{children}</div> : null}
    </div>
  );
}

/** Where cases leaving a step went, as one bar (the key below carries the figures). */
export function MoveBar({ rows, label }: { rows: MoveRow[]; label: string }) {
  return (
    <ChartTips label={label}>
      <div className="flex h-7 w-full overflow-hidden border-2 border-border" role="img" aria-label={label}>
        {rows.map((r) => (
          <span
            key={r.to}
            className={cn("h-full border-r border-foreground/30 last:border-r-0", MOVE_FILL[r.tone])}
            style={{ width: `${r.share * 100}%` }}
            data-tip={`${r.label}\n${formatInt(r.n)} cases, ${pct(r.share)}`}
            aria-hidden="true"
          />
        ))}
      </div>
    </ChartTips>
  );
}

export function MoveKey({ rows }: { rows: MoveRow[] }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {rows.map((r) => (
        <Fragment key={r.to}>
          {" "}
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("size-3 shrink-0 border border-foreground/40", MOVE_FILL[r.tone])} />
            <span>
              {keepWhole(r.label)} <b className="font-bold tabular-nums">{pct(r.share)}</b>{" "}
              <span className="text-muted-foreground tabular-nums">({formatInt(r.n)})</span>
            </span>
          </li>
        </Fragment>
      ))}
    </ul>
  );
}

/** The two waits end to end, as one line of time: the days the reply took, then DOL's days after it. */
function ReplyThenDecision({ reply, after }: { reply: number; after: number }) {
  const parts = [
    { name: "The reply", days: reply, fill: "bg-chart-yellow border-data-warn-ink" },
    { name: "DOL's decision after it", days: after, fill: "bg-chart-blue border-data-info-ink" },
  ];
  return (
    <ChartTips label="From the RFI to the decision, in days">
      <div className="flex h-7 w-full bg-sage" role="img" aria-label={`The reply, ${formatDays(reply)}, then DOL's decision, ${formatDays(after)}.`}>
        {parts.map((p) => (
          <span
            key={p.name}
            aria-hidden="true"
            data-tip={`${p.name}\nHalf within ${formatDays(p.days)}`}
            className={cn("h-full min-w-1 border-r-[3px]", p.fill)}
            style={{ width: `${(p.days / Math.max(1, reply + after)) * 100}%` }}
          />
        ))}
      </div>{" "}
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {parts.map((p) => (
          <Fragment key={p.name}>
            {" "}
            <li className="flex items-center gap-1.5">
              <span aria-hidden="true" className={cn("size-3 shrink-0 border", p.fill)} />{" "}
              <span>
                {p.name} <b className="font-bold tabular-nums">{formatDays(p.days)}</b>
              </span>
            </li>
          </Fragment>
        ))}
      </ul>
    </ChartTips>
  );
}

/** The middle half in words, where both ends are known. */
const middleHalf = (d: { p25: number | null; p75: number | null }) =>
  d.p25 === null || d.p75 === null ? "" : d.p25 === d.p75 ? ` At least half took exactly ${formatDays(d.p75)}.` : ` The middle half took ${formatInt(d.p25)} to ${formatDays(d.p75)}.`;

export function RfiJourney({
  stats,
  clock,
  observed = [],
  narrow = false,
}: {
  stats: StageStats | null;
  clock: RfiClock | null;
  /** Every PERM case our sweep saw end, a day each: the comparison for the RFI cases. */
  observed?: readonly ActivityDay[];
  /** Inside an article's text column: two tiles across at most, never four. */
  narrow?: boolean;
}) {
  const path = parseRfiPath(stats?.rfiPath);
  const decided = path ? sumOutcomes(path.decided) : 0;
  // Every PERM case that ended over the same weeks, for the comparison.
  const since = path?.since ?? null;
  const all = since ? observed.filter((d) => d.date >= since) : [];
  const allTotal = all.reduce((a, d) => a + d.total, 0);
  const allCertified = all.reduce((a, d) => a + d.certified, 0);
  // Both over every outcome, withdrawals included, so the two sit on one footing.
  const rfiShare = path ? certifiedShareOfOutcomes(path.decided.certified, decided) : null;
  const allShare = certifiedShareOfOutcomes(allCertified, allTotal);
  const compare =
    path && decided >= 30 && rfiShare !== null && allShare !== null
      ? [
          { label: "Cases DOL sent an RFI", share: rfiShare, n: decided },
          { label: "Every PERM case", share: allShare, n: allTotal },
        ]
      : null;
  const afterReply = path ? sumOutcomes(path.afterReply) : 0;
  if (!path && !clock) return null;
  const ends = path
    ? (
        [
          ["certified", path.decided.certified],
          ["denied", path.decided.denied],
          ["withdrawn", path.decided.withdrawn],
          ["decided another way", path.decided.other],
        ] as const
      )
        .filter(([, n]) => n > 0)
        .map(([how, n]) => `${formatInt(n)} ${n === 1 ? "was" : "were"} ${how}`)
    : [];

  return (
    <div>
      <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${narrow ? "" : "lg:grid-cols-4"} [&>*]:min-w-0`}>
        {path ? (
          <Figure kind="measured" icon={<EnvelopeSimpleIcon weight="bold" className="text-primary-text" />} label="RFIs we watched DOL issue" value={formatInt(path.entered)}>
            {formatInt(path.inRfi)} waiting on the reply, {formatInt(path.repliedWaiting)} replied and back in review,{" "}
            {formatInt(decided)} decided.
          </Figure>
        ) : null}{" "}
        {clock ? (
          <div className={narrow ? "sm:order-last sm:col-span-2" : "lg:col-span-2"}>
            <Figure kind="measured" icon={<TimerIcon weight="bold" className="text-primary-text" />} label="Time to reply" value={`${clock.leaveDays.p50} days`}
              visual={<ReplyThenDecision reply={clock.leaveDays.p50} after={clock.afterLeaveDays.p50} />}>
              Half of the RFIs left RFI status by day {clock.leaveDays.p50}. The letter sets the date, and DOL usually gives 30 days.{middleHalf(clock.leaveDays)}{" "}
              Once the reply was in, half were decided within {formatDays(clock.afterLeaveDays.p50)} of going back to review
              {clock.afterLeaveWatched ? `, over ${formatInt(clock.afterLeaveWatched)} decided cases` : ""}.{middleHalf(clock.afterLeaveDays)}
            </Figure>
          </div>
        ) : null}{" "}
        {path && afterReply > 0 ? (
          <Figure kind="measured"
            icon={<SealCheckIcon weight="bold" className="text-primary-text" />}
            label="Certified after a reply"
            value={pct(path.afterReply.certified / afterReply)}
            visual={
              <SplitBar
                parts={[
                  { value: path.afterReply.certified, tone: "good" },
                  { value: path.afterReply.denied, tone: "bad" },
                  { value: path.afterReply.withdrawn, tone: "withdrawn" },
                  { value: path.afterReply.other, tone: "none" },
                ]}
                label={`After a reply: ${formatInt(path.afterReply.certified)} certified, ${formatInt(path.afterReply.denied)} denied and ${formatInt(path.afterReply.withdrawn)} withdrawn`}
              />
            }
          >
            {formatInt(path.afterReply.certified)} of the {formatInt(afterReply)} decided after a reply so far.
          </Figure>
        ) : null}
      </div>{" "}
      {ends.length > 0 ? (
        <p className="mt-6 max-w-3xl text-base leading-relaxed">
          {`Of the ${formatInt(decided)} RFIs we've watched reach a decision, ${new Intl.ListFormat("en-US").format(ends)}.`}
        </p>
      ) : null}{" "}
      {compare ? (
        <div className="mt-6">
          <p className="text-base font-semibold">How many were certified: RFI cases against every PERM case</p>{" "}
          <dl className="mt-2 max-w-2xl space-y-3">
            {compare.map((c) => (
              // One row of the list: a dt and its dd's only (axe: no other element sits in a dl's row).
              <div key={c.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3">
                <dt className="text-base">{keepWhole(c.label)}</dt>{" "}
                <dd className="font-heading text-2xl font-bold tabular-nums">{pct(c.share)}</dd>{" "}
                <dd className="col-span-2">
                  <div className="mt-1 h-3 w-full bg-muted" aria-hidden="true">
                    <div className="h-full border-r-2 border-data-good-ink bg-chart-green" style={{ width: `${c.share * 100}%` }} />
                  </div>{" "}
                  <span className="mt-1 block text-sm text-muted-foreground">of the {formatInt(c.n)} that ended{since ? ` since ${formatAsOf(since)}` : ""}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}{" "}
      {/* The credit line stays open under the figures; what they leave out is folded. */}
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        {path ? (
          <>
            Decided so far, out of RFIs our sweep of every PERM case saw DOL issue
            {path.since ? ` since ${formatAsOf(path.since)}` : ""}.
          </>
        ) : (
          <>Measured over the RFIs our sweep of every PERM case saw DOL issue{clock ? ` since ${formatAsOf(clock.watchedFrom)}` : ""}.</>
        )}
      </p>{" "}
      <FinePrint summary="What these figures leave out" className="mt-1">
        <p>
          {path ? <>The slow cases are still open and some of them will be denied, so these shares will move.{" "}</> : null}
          A case already at an RFI when our record began is left out: its start isn&apos;t known.
        </p>
      </FinePrint>
    </div>
  );
}

export function StageMoves({
  stats,
  since,
  only,
}: {
  stats: StageStats | null;
  since: string | null;
  /** The steps to show, by DOL's status word; every step when left out. The appeal guide shows the appeal's own. */
  only?: readonly string[];
}) {
  const exits = stats?.exits ?? [];
  // The RFI's stay is the "Time to reply" figure above, from the RFI clock; a
  // second reading of it here, rounded differently, would print 30 beside 31.
  const rows = STEPS.filter((s) => !only || only.includes(s.status)).map((s) => ({
    ...s,
    moves: movesFrom(exits, s.status),
    dwell: s.status === "RFI ISSUED" ? null : stageDurationFor(stats, s.status),
  }))
    .filter((s) => s.moves !== null);
  if (rows.length === 0) return null;
  const recon = reconsiderationOutcome(exits);
  // The sentence is about decided motions; the bar under it draws every move away from the step.
  const motions = rows.find((r) => r.status === "RECONSIDERATION APPEALS")?.moves ?? null;

  return (
    <div>
      {recon ? (
        <p className="max-w-3xl text-base leading-relaxed">
          <b className="font-bold">
            {pct(recon.certifiedShare)} of decided motions to reconsider ended in certification
          </b>{" "}
          ({formatInt(recon.certified)} of {formatInt(recon.decided)}). Another {formatInt(recon.reopened)} were sent back for review or put
          on hold, and {formatInt(recon.refused)} were refused with a NORD or a denial.
          {motions && motions.total > recon.decided
            ? ` The bar below counts all ${formatInt(motions.total)}, with the ${formatInt(motions.total - recon.decided)} that went another way, such as on to an appeal.`
            : ""}
        </p>
      ) : null}{" "}
      <ol className="mt-5 divide-y-2 divide-border border-2 border-border bg-card">
        {rows.map((s) => (
          <Fragment key={s.status}>
            {" "}
            <li id={`step-${statusAnchor(s.status)}`} className="scroll-mt-32 p-4 sm:p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 className="font-heading text-lg font-bold">{keepWhole(s.title)}</h3>{" "}
                <p className="text-sm text-muted-foreground">
                  {formatInt(s.moves!.total)} moves seen
                  {s.dwell ? `, typically ${s.dwell.p50} days at this step` : ""}
                </p>
              </div>{" "}
              <div className="mt-3">
                <MoveBar rows={s.moves!.rows} label={`${s.title}: where ${formatInt(s.moves!.total)} cases went next`} />
                <MoveKey rows={s.moves!.rows} />
              </div>
            </li>
          </Fragment>
        ))}
      </ol>{" "}
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        Every status change our sweep has seen{since ? ` since ${formatAsOf(since)}` : ""}, from DOL&apos;s case-status
        service, for every PERM case.
      </p>{" "}
      <FinePrint summary="What these moves can't tell you" className="mt-1">
        <p>
          A move is counted whether or not we saw the case arrive at the step, so this says where cases go. It
          doesn&apos;t say how long they stay, and the typical stay is shown only where we watched enough cases arrive.
        </p>
      </FinePrint>
    </div>
  );
}
