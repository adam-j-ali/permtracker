import { Fragment } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import type { ReviewStage, StageRecord } from "@/lib/db/rfi";
import {
  GROUP_STYLE,
  stageFromSlug,
  stageMeta,
  stageSlug,
  type StageGroup,
} from "./stageMeta";
import { formatShareOf } from "@convex/lib/format";
import { RingChart, RingFigure } from "@/components/data/RingChart";
import { formatInt } from "@/lib/format";
import { MONTH_ABBR, monthYear } from "@convex/lib/months";
import { PhoneFold } from "@/components/ui/phone-fold";
import { keepWhole } from "@/components/ui/keep-whole";
import { PendingLink } from "@/components/ui/pending-link";

/**
 * How many cases sit at each stage right now.
 *
 * SET IN TYPE, NOT IN BARS, AND THAT IS THE POINT (only the three groups are
 * drawn, as the ring that opens the page). The counts run from 94,432 down to 1. On a linear scale everything below the analyst-review bar is a
 * hairline; on a log scale a general reader is being asked to decode an axis
 * to learn that four cases is a small number. Printing the figures at one size
 * gives the one-case stage exactly as much presence as the 94,000-case stage,
 * which is what a census of rare things has to do. A bar would encode a
 * magnitude the reader can already read off the number.
 *
 * Grouped by what the stage means, because the reader's real question is
 * "which of these am I in" and the answer is a group before it is a row.
 */

const ORDER: StageGroup[] = ["queue", "review", "appeal"];

const casesIn = (list: readonly ReviewStage[]) => list.reduce((a, s) => a + s.cases, 0);

const grouped = (stages: readonly ReviewStage[]) =>
  ORDER.map((group) => ({ group, stages: stages.filter((s) => stageMeta(s.status).group === group) })).filter((g) => g.stages.length > 0);

/** The three groups as one ring. The stages stay in type: the rare ones are a handful of cases beside tens of
 *  thousands, too thin to draw. */
export function StageRingOf({ stages }: { stages: readonly ReviewStage[] }) {
  return (
    <RingChart
      label="Pending PERM cases by what is happening to them"
      shares
      className="max-w-xl"
      parts={grouped(stages).map(({ group, stages: inGroup }) => ({
        key: group,
        label: GROUP_STYLE[group].name,
        value: casesIn(inGroup),
        color: GROUP_STYLE[group].fill,
      }))}
    >
      <RingFigure figure={formatInt(casesIn(stages))} words="waiting" />
    </RingChart>
  );
}

export function StageCensus({
  stages,
  smallRecords,
  smallMax,
}: {
  stages: ReviewStage[];
  smallRecords: StageRecord[];
  smallMax: number;
}) {
  const total = casesIn(stages);
  // Each row's own date is said only where it differs from the newest: the page's stamp already carries that one.
  const newest = stages.reduce<string | null>((latest, st) => (st.seenTo && (latest === null || st.seenTo > latest) ? st.seenTo : latest), null);

  return (
    <div className="grid gap-6">
      {grouped(stages).map(({ group, stages: inGroup }) => {
        const style = GROUP_STYLE[group];
        const n = casesIn(inGroup);
        return (
          <Fragment key={group}>{" "}
          <section className="bg-tint">
            <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b-2 border-border px-4 py-3">
              <span
                className="inline-block h-3.5 w-3.5 shrink-0 border-input border"
                style={{ backgroundColor: style.fill }}
                aria-hidden="true"
              />{" "}
              <h3 className="font-heading text-base font-bold">
                {style.name}
              </h3>{" "}
              <span className="ml-auto font-mono text-sm font-bold tabular-nums">
                {n.toLocaleString()}
              </span>{" "}
              <span className="font-mono text-sm tabular-nums text-muted-foreground">
                {pct(n, total)} of pending
              </span>
            </header>
            <ul>
              {inGroup.map((s) => (
                <Fragment key={s.status}>{" "}
                <StageRow
                  stage={s}
                  total={total}
                  newest={newest}
                  smallMax={smallMax}
                  records={smallRecords.filter((r) => r.status === s.status)}
                />
                </Fragment>
              ))}
            </ul>
          </section>
          </Fragment>
        );
      })}
    </div>
  );
}

function StageRow({
  stage,
  total,
  newest,
  smallMax,
  records,
}: {
  stage: ReviewStage;
  total: number;
  /** The newest day any stage was read. */
  newest: string | null;
  smallMax: number;
  records: StageRecord[];
}) {
  const meta = stageMeta(stage.status);
  const dominant =
    stage.cases >= smallMax &&
    stage.topEmployer !== null &&
    stage.topEmployerCases / stage.cases >= 0.2
      ? stage
      : null;
  const names = (
    <ul className="mt-1.5 grid gap-0.5">
      {records.map((r, i) => (
        <Fragment key={`${r.employer ?? "?"}-${r.jobTitle ?? "?"}-${i}`}>{" "}
        <li className="text-sm text-muted-foreground">
          {r.employer ?? "No employer name"}
          {", "}
          {r.jobTitle?.trim() || "no job title"}
          {r.filingMonth ? `, filed ${monthYear(r.filingMonth) ?? r.filingMonth}` : null}
        </li>
        </Fragment>
      ))}
    </ul>
  );

  return (
    <li className="border-b border-border/30 px-4 py-3 last:border-b-0 max-sm:pt-1">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {/* The stage name is the link, not the number: a row is scanned by
            its label, and a bare figure that happens to be clickable is a
            target nobody looks for. `stageFromSlug` is the membership test,
            so a stage with no route renders as plain text rather than as a
            link into a 404 - the queue group is the case that matters, and
            /perm-queue is where it belongs. */}
        <span className="font-heading text-sm font-bold">
          {stageFromSlug(stageSlug(stage.status)) ? (
            <IntentLink
              href={`/perm-rfi-audit/${stageSlug(stage.status)}`}
              className="link max-sm:inline-flex max-sm:min-h-11 max-sm:items-center"
            >
              {keepWhole(meta.label)}
            </IntentLink>
          ) : (
            meta.label
          )}
        </span>{" "}
        <span className="ml-auto font-mono text-lg font-bold tabular-nums">
          {stage.cases.toLocaleString()}
        </span>{" "}
        <span className="w-14 text-right font-mono text-sm tabular-nums text-muted-foreground">
          {pct(stage.cases, total)}
        </span>
      </div>{" "}

      <p className="mt-1 text-sm tabular-nums text-muted-foreground">
        {stage.employerNames.toLocaleString()}{" "}
        {stage.employerNames === 1 ? "employer name" : "employer names"}
        {stage.seenTo && stage.seenTo !== newest ? <>, checked {fmtDate(stage.seenFrom, stage.seenTo)}</> : null}
      </p>{" "}

      {/*
        CONCENTRATION IS PART OF THE COUNT, NOT A FOOTNOTE. "1,789 applications
        on hold" reads as a thing happening across the programme. 1,768 of them
        are one employer, and a reader who does not know that has been told
        something false by a true number.
      */}
      {dominant ? (
        <p className="mt-2 border-l-2 border-border bg-secondary px-3 py-2 text-sm">
          <b className="font-bold">
            {dominant.topEmployerCases.toLocaleString()} of these (
            {pct(dominant.topEmployerCases, dominant.cases)})
          </b>{" "}
          are filed by {dominant.topEmployer}.
        </p>
      ) : null}{" "}

      {records.length > 0 ? (
        <div className="mt-2 border-l-2 border-border bg-secondary px-3 py-2">
          <p className="text-sm">
            {records.length === 1 ? "There's only one, so here it is." : `There are only ${records.length}, so here's each one.`}
          </p>
          {/* A long list waits behind a line on a phone; two or three names just stand. */}
          {records.length > 3 ? (
            <PhoneFold phoneOnly title={<span className="text-sm font-bold">Show the list</span>}>
              {names}
            </PhoneFold>
          ) : (
            names
          )}
        </div>
      ) : null}
    </li>
  );
}

/** A share of the total. A rare stage reads "under 0.1%", never a rounded zero. */
const pct = (n: number, total: number) => (total > 0 ? formatShareOf(n, total) : "0%");

/** One date, or a range when the stage was not all read on one day. */
function fmtDate(from: string | null, to: string | null): string {
  if (!to) return "date unknown";
  if (!from || from === to) return short(to);
  return `${short(from)} to ${short(to)}`;
}

function short(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${MONTH_ABBR[Number(m[2]) - 1]} ${Number(m[3])}`;
}

/**
 * The counts feed the rest of the site, so the census links back out.
 *
 * Kept in this file rather than the page because the destinations follow from
 * the census rows: an employer named here has a page, and the queue the
 * analyst-review count belongs to has one too.
 */
export function CensusLinks() {
  return (
    <p className="mt-4 text-sm text-muted-foreground">
      The analyst-review queue is broken down by filing month on{" "}
      <Link href="/perm-queue" className="link">
        the queue page
      </Link>
      , and the employers behind these filings have their own pages under{" "}
      <PendingLink href="/perm-employers" className="link">
        employers
      </PendingLink>
      .
    </p>
  );
}
