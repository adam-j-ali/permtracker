import type { FigureSpec } from "@/lib/shareSpecs";
import { LinePicture } from "@/components/tools/LinePicture";
import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { getFAQPageSchema } from "@/lib/structuredData";
import { buttonVariants } from "@/components/ui/button";

import { DataProvenance } from "@/components/data/DataProvenance";
import { CitedBy } from "@/components/press/CitedBy";
import { BehindMonths } from "@/components/employers/BehindMonths";
import { EmployerStagesTable } from "@/components/employers/EmployerStagesTable";
import { HoldCheck } from "@/components/employers/HoldCheck";
import { ShareLine } from "@/components/updates/ShareLine";
import { ChartTips } from "@/components/data/ChartTips";
import { StatusRibbon, ribbonLegend, ribbonParts } from "@/components/employers/StatusRibbon";
import { stageMeta, stageSlug, hasStagePage } from "@/components/rfi/stageMeta";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import {
  HOLD_STATUS,
  QUEUE_STATUS,
  SHARE_FLOOR,
  breakdownParts,
  dayHoldSentence,
  heldRanking,
  holdSincePhrase,
  holdSinceShort,
  movesByDay,
  longDate,
  holdSentence,
  nationalShare,
  rankByReview,
  rankByShare,
  type EmployerStageRow,
  type HoldDay,
} from "@/lib/employerStages";
import { openGraphBase } from "@/lib/openGraphBase";
import { searchStageSlug } from "@/lib/searchStages";
import { getEmployerStages } from "@/lib/db/employerStages";
import { withSocialCard } from "@/lib/socialCard";
import { formatInt, formatShare } from "@/lib/format";
import { getDebarmentsSummary, listDebarments, phase } from "@/lib/db/debarments";
import type { DebarredLists } from "@/lib/debarred";
import { softFail } from "@/lib/softRead";
import { daysBetween, easternDay } from "@/lib/time";
import { caseSearchHref } from "@/lib/caseSearchPlan";
import { entityHref } from "@/lib/entityPayload";
import { keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { OCTOBER_HOLDS_DAY, SUSPENSION_RULE_URL, suspensionCheckpoint } from "@/lib/octoberHolds";
import { FoldCaret } from "@/components/data/Fold";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * Employers by their PERM cases outside DOL's normal queue.
 *
 * WHY THIS PAGE EXISTS. When most of the cases on hold nationwide belong to
 * one employer, the next question is always "who else". This answers it from
 * the record, once a sweep, for every employer with pending cases, with the
 * date DOL confirmed the statuses.
 *
 * WHAT IT DOES NOT SAY. A hold, an RFI or an appeal is DOL's status for a
 * case, and nothing here calls it a finding. The page prints counts, shares
 * and dates; the reader decides what a concentration means.
 *
 * EVERY SENTENCE NAMES WHO ACTED. A heading like "Whose PERM cases DOL has
 * pulled aside" over a census that is nearly half appeals the employers
 * filed themselves says DOL did what the employers did. A hold, an RFI and
 * supervised recruitment are DOL's doing; an appeal, a refused
 * reconsideration (NORD) included, is the employer's; the copy says so.
 *
 * NEVER A REASON DOL HASN'T GIVEN, AND NEVER ONE EMPLOYER'S NEXT TO ANOTHER'S.
 * A public explanation of one employer's hold, printed beside a different
 * employer's count, reads as an explanation of both. That is the one way this
 * page's true numbers could become a false statement, so explanations live in
 * the on-hold guide, named and sourced, and never here.
 *
 * THE DATES COME FROM THIS SITE'S OWN RECORD (`perm_case_events`, which begins
 * Aug 27 2026 Eastern). The sweep writes `holdSince` per employer and the
 * `holdMoves` feed into the same doc; a doc without them renders the counts
 * and hides the dated parts.
 *
 * THE FIRST SCREEN ANSWERS ONE EMPLOYER. The question people bring is "is my
 * company suspended?", so a name box comes first (`HoldCheck`): a picked
 * employer answers in one line from the same doc, PERM only, because no other
 * program's record has a status for a stopped employer. The rule people point to
 * and its 180-day mark sit in their own section, with no reason for any hold.
 */

const TITLE = "PERM Employers With Cases On Hold or Audited";
const DESCRIPTION =
  "Is your employer suspended from PERM? Type its name for DOL's record of its held cases. Every employer with PERM cases on hold, at RFI or under appeal.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/perm-employers/under-review" },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/perm-employers/under-review" },
}, "perm-employers-under-review");

// The document is rewritten by the 4:10 AM ET sweep; six hours keeps the
// page within a working day of it without a rebuild per visit.
export const revalidate = 21600;

/** The employer with the most cases at one status, or null when nobody has any. */
function topHolder(rows: readonly EmployerStageRow[], status: string): EmployerStageRow | null {
  let best: EmployerStageRow | null = null;
  for (const r of rows) {
    const n = r.byStatus[status] ?? 0;
    if (n > 0 && (best === null || n > (best.byStatus[status] ?? 0))) best = r;
  }
  return best;
}
/** The questions people ask about holds and suspensions (none named an employer: DOL hasn't published a list). */
const FAQS = [
  {
    q: "Which employers were suspended from PERM?",
    a: "DOL hasn't published a list. Its own case system shows which pending cases it holds, and this page counts them by employer, so an employer whose cases DOL holds is listed here with how many and since when. The name box at the top answers for one employer.",
  },
  {
    q: "What does on hold mean for my case?",
    a: "DOL's case system lists the case as on hold, outside the normal queue, and DOL hasn't said when or how holds end. What it means at each stage, from a case not yet filed to a pending I-485, is in the guide for people whose employer was suspended.",
  },
  {
    q: "How current are these counts?",
    a: "They're rebuilt from DOL's own case statuses each day. The date beside the nationwide figures says which day they read.",
  },
];

const BUTTON = buttonVariants({ size: "lg" });
const QUIET_BUTTON = buttonVariants({ variant: "outline", size: "lg" });
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** "Thursday, October 8, 2026" from an ISO date. */
function weekdayDate(iso: string): string {
  return `${WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()]}, ${longDate(iso)}`;
}


/** A news lead older than this reads as history, not news. */
const NEWS_DAYS = 21;

function breakdown(r: EmployerStageRow): string {
  const parts = breakdownParts(r);
  return parts.length ? `, ${parts.join(", ")}` : "";
}

const MOVES_SHOWN = 12;

/**
 * The holds of October 8, 2026, the rule people point to and its 180-day mark. Static, so it shows with or without
 * the census. No reason for any hold: what the rule says about why stays in the guide, never beside a count.
 */
function OctoberSuspensions() {
  return (
    <section className="mt-10 max-w-3xl" aria-labelledby="october-suspensions">
      <h2 id="october-suspensions" className="font-heading text-xl font-bold">
        {`The ${longDate(OCTOBER_HOLDS_DAY)} suspensions and the 180-day mark`}
      </h2>{" "}
      <p className="mt-2 text-base leading-relaxed text-soft">
        {`On ${longDate(OCTOBER_HOLDS_DAY)}, DOL put the pending PERM cases of several large employers on hold, 598 at Microsoft and 169 at Capgemini among them. News reports and law firms call it a suspension. DOL hasn't named the rule it used.`}
      </p>{" "}
      <p className="mt-3 text-base leading-relaxed text-soft">
        Law firms point to{" "}
        <a href={SUSPENSION_RULE_URL} className="link" rel="noopener" target="_blank">
          20 CFR 656.31(b)
        </a>
        . Its paragraph (b)(2) says a suspension &ldquo;may last initially for up to 180 days&rdquo;. By the 180th
        day, DOL&apos;s National Certifying Officer may resume processing some or all of the applications, or extend
        the suspension.{" "}
        {`Counted from ${longDate(OCTOBER_HOLDS_DAY)}, the 180th day is ${suspensionCheckpoint(OCTOBER_HOLDS_DAY)}. The regulation promises no end date.`}
      </p>{" "}
      <p className="mt-3 text-base">
        <Link href="/guides/employer-suspended-from-perm" className="link inline-flex min-h-11 items-center">
          What a suspension means for a case, stage by stage
        </Link>
      </p>
    </section>
  );
}

/** The day's holds as counts: the picture is about no one employer, so it names none. */
function holdDaySpec(day: HoldDay): FigureSpec {
  const counts = (["on", "off"] as const).flatMap((dir) => {
    const moves = day.moves.filter((m) => m.dir === dir);
    const cases = moves.reduce((n, m) => n + m.n, 0);
    const firms = `${formatInt(moves.length)} ${moves.length === 1 ? "employer" : "employers"}`;
    const words = `PERM ${cases === 1 ? "case" : "cases"} ${dir === "on" ? "put on hold" : "off hold"}`;
    return cases ? [{ cases, words, at: `at ${firms}` }] : [];
  });
  const [first, ...rest] = counts;
  return {
    kind: "figure",
    kicker: "PERM cases on hold at DOL",
    title: longDate(day.date) ?? day.date,
    ...(first ? { value: formatInt(first.cases), unit: first.words } : {}),
    under: [...(first ? [first.at] : []), ...rest.map((c) => `${formatInt(c.cases)} ${c.words} ${c.at}`)],
  };
}

export default async function EmployersUnderReviewPage() {
  const [doc, bars, barsRead] = await Promise.all([
    getEmployerStages(),
    listDebarments().catch(softFail("under-review.listDebarments", null)),
    getDebarmentsSummary(),
  ]);
  // The check's line about every program: a list that couldn't be read, or has no day, says nothing about anyone.
  const debarred: DebarredLists | null =
    bars?.length && barsRead
      ? {
          asOf: barsRead.asOf,
          pdfDate: barsRead.pdfDate,
          h1bEffective: barsRead.h1bEffective,
          rows: bars
            .filter((b) => phase(b, easternDay()) !== "ended")
            .map((b) => ({ program: b.program, entity: b.entity, slug: b.entitySlug, from: b.startDate, to: b.endDate })),
        }
      : null;

  const stages = doc
    ? Object.entries(doc.nationwide)
        .filter(([status]) => status !== QUEUE_STATUS)
        .sort((a, b) => b[1] - a[1])
    : [];
  const byReview = doc ? rankByReview(doc.employers, 10) : [];
  const byShare = doc ? rankByShare(doc.employers, 10) : [];
  const days = doc ? movesByDay(doc.holdMoves) : [];
  const newest = days[0] && doc && daysBetween(days[0].date, doc.asOf) <= NEWS_DAYS ? days[0] : null;
  const followFirst = newest?.moves.find((m) => m.dir === "on" && m.slug) ?? null;
  const shownDays = days.slice(0, MOVES_SHOWN);
  const earlierDays = days.slice(MOVES_SHOWN);
  const held = doc ? heldRanking(doc.employers, 5, 10) : [];
  const heldMax = held.length ? held[0]!.byStatus[HOLD_STATUS] ?? 1 : 1;
  const onHold = doc ? doc.nationwide[HOLD_STATUS] ?? 0 : 0;
  const outside = doc ? doc.pendingTotal - (doc.nationwide[QUEUE_STATUS] ?? 0) : 0;
  const dayItem = (d: (typeof days)[number]) => (
    <Fragment key={d.date}>{" "}
    <li className="grid grid-cols-1 gap-y-1 py-3 sm:grid-cols-[11rem_minmax(0,1fr)] sm:items-baseline sm:gap-x-4">
      <span className="font-mono text-sm font-semibold">{longDate(d.date)}</span>{" "}
      <ul className="space-y-1 text-base [overflow-wrap:anywhere]">
        {d.moves.map((m) => (
          <Fragment key={`${m.slug ?? m.name}-${m.dir}-${m.to}`}>{" "}
          <li className="flex items-baseline gap-2.5">
            {/* The day's move as a count chip: amber for cases put on hold,
                lime for cases released or certified, red for denials. The
                sentence beside it carries the same figure in words. */}
            <span
              aria-hidden="true"
              className={
                "inline-flex min-w-[4.5rem] shrink-0 justify-end font-mono text-sm font-bold tabular-nums border-2 px-1.5 border-border " +
                (m.dir === "on"
                  ? "text-data-warn-ink"
                  : m.to === "DENIED"
                    ? "text-data-bad-ink"
                    : m.to === "ANALYST REVIEW" || m.to === "CERTIFIED"
                      ? "text-black bg-primary"
                      : "text-muted-foreground")
              }
            >
              {m.dir === "on" ? "+" : "\u2212"}
              {formatInt(m.n)}
            </span>{" "}
            <span className="min-w-0">
              {m.slug ? (
                <Link href={entityHref("employer", m.slug)} className="link">
                  {m.name}
                </Link>
              ) : (
                <span className="font-bold">{m.name}</span>
              )}
              {`: ${holdSentence(m)}`}
            </span>
          </li>
          </Fragment>
        ))}
      </ul>
    </li>
    </Fragment>
  );

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-10 sm:px-6 sm:pb-24 sm:pt-14">
      <PagePicture name="find" />{" "}
      <h1 className={PAGE_TITLE}>
        Employers under review: PERM cases on hold, at RFI or under appeal
      </h1>{" "}
      {doc ? (
        <section aria-labelledby="hold-check" className="mt-6 border-2 border-border bg-card p-5 shadow-hard sm:p-6" data-answer>
          <h2 id="hold-check" className="font-heading text-xl font-bold sm:text-2xl">
            Is your employer suspended or barred?
          </h2>{" "}
          <HoldCheck employers={doc.employers} alsoHeld={doc.alsoHeld} asOf={doc.asOf} logFrom={doc.logFrom} behind={doc.behind} debarred={debarred} />
        </section>
      ) : null}{" "}
      <p className="mt-5 max-w-3xl text-lg leading-relaxed text-soft">
        Most pending PERM cases wait in DOL&apos;s normal queue. This page counts the rest by employer: cases on
        hold, questioned (an RFI or a deficiency notice), in supervised recruitment, or under the employer&apos;s
        appeal.
      </p>{" "}

      {!doc ? (
        <>
          <p className="mt-10 bg-tint p-5 text-base border-2 border-border">
            The employer census hasn&apos;t been written yet, or it&apos;s more than
            eight days old. The daily sweep of DOL&apos;s case system rebuilds it.
            Until then the{" "}
            <Link href="/perm-rfi-audit" className="link">
              stage pages
            </Link>{" "}
            carry the same cases one stage at a time.
          </p>{" "}
          <OctoberSuspensions />
        </>
      ) : (
        <>
          {newest ? (
            <section className="mt-8 border-2 shadow-hard p-6 sm:p-8 bg-card border-border" aria-labelledby="newest-move" data-answer>
              <h2 id="newest-move" className="font-heading text-lg font-bold sm:text-xl">
                {`DOL's newest move: ${weekdayDate(newest.date)}`}
              </h2>{" "}
              <p className="mt-3 max-w-3xl font-heading text-2xl font-bold leading-snug tracking-tight sm:text-3xl">
                {dayHoldSentence(newest)}
              </p>{" "}
              <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
                DOL publishes no reason with a status change. Held cases stay filed and wait outside the ordinary line.
              </p>{" "}
              <div className="mt-5 flex flex-wrap gap-3 [&>a]:max-w-full [&>a]:whitespace-normal [&>a]:text-center">
                {followFirst?.slug ? (
                  <Link href={`${entityHref("employer", followFirst.slug)}#follow`} className={BUTTON}>
                    {`Follow ${followFirst.name}`}
                  </Link>
                ) : null}{" "}
                <Link href="/perm-case-status" className={QUIET_BUTTON}>
                  Check my case
                </Link>{" "}
                <Link href="/guides/perm-application-on-hold-meaning" className={QUIET_BUTTON}>
                  What &ldquo;on hold&rdquo; means
                </Link>{" "}
                <Link href="/guides/employer-suspended-from-perm" className={QUIET_BUTTON}>
                  If your employer was suspended
                </Link>{" "}
                <Link href="/sponsor-finder" className={QUIET_BUTTON}>
                  Find other sponsors
                </Link>
              </div>{" "}
              {/* The newest move as one line for a group chat, its day and this page typed out. */}
              <ShareLine
                className="mt-5"
                quiet
                line={`${longDate(newest.date)}: ${dayHoldSentence(newest)} permtracker.app/perm-employers/under-review`}
                day={newest.date}
                event="hold_line_shared"
                picture={
                  <LinePicture
                    spec={holdDaySpec(newest)}
                    line={`${longDate(newest.date)}: ${dayHoldSentence(newest)}`}
                    file={`perm-holds-${newest.date}`}
                    event="hold_line_shared"
                    day={newest.date}
                  />
                }
              />
            </section>
          ) : null}{" "}

          {held.length > 0 ? (
            <section className="mt-10" aria-labelledby="on-hold-now" data-answer>
              <h2 id="on-hold-now" className="font-heading text-xl font-bold">On hold right now</h2>{" "}
              <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
                {`${formatInt(onHold)} PERM cases are on hold, ${formatShare(doc.pendingTotal ? onHold / doc.pendingTotal : 0)} of the ${formatInt(doc.pendingTotal)} DOL has pending, as of ${longDate(doc.asOf)}.`}
              </p>{" "}
              <ChartTips label="PERM cases on hold, by employer" className="mt-4">
              <ol className="divide-y divide-border border-y-2 border-border">
                {held.map((r) => {
                  const n = r.byStatus[HOLD_STATUS] ?? 0;
                  const since = holdSinceShort(r, doc.logFrom);
                  return (
                    <Fragment key={r.slug ?? r.name}>{" "}
                    <li
                      className="grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_4.5rem]"
                      data-tip={`${r.name}\n${formatInt(n)} of ${formatInt(r.pending)} pending cases on hold${since ? `, ${since}` : ""}`}
                    >
                      <span className="min-w-0">
                        {/* On a phone the name is a 44px tap target: 12px above and below its line, taken back off as
                            margin, so a one-line name sits as close to the line under it as a two-line name does. */}
                        <span className="block font-bold [overflow-wrap:anywhere]">
                          {r.slug ? (
                            <Link href={entityHref("employer", r.slug)} className="link max-sm:-my-3 max-sm:block max-sm:py-3">
                              {r.name}
                            </Link>
                          ) : (
                            r.name
                          )}
                        </span>{" "}
                        <span className="block text-sm text-muted-foreground">
                          {`${n === r.pending ? "Every pending case" : `${formatInt(n)} of ${formatInt(r.pending)} pending`}${since ? `, ${since}` : ""}`}
                        </span>
                      </span>{" "}
                      <span className="col-span-2 row-start-2 block h-4 border-input bg-background sm:col-span-1 sm:row-start-auto border" aria-hidden="true">
                        <span className="block h-full bg-data-warn-ink" style={{ width: `${Math.max(2, Math.round((n / heldMax) * 100))}%` }} />
                      </span>{" "}
                      <span className="col-start-2 row-start-1 text-right font-heading text-xl font-bold tabular-nums sm:col-start-auto sm:row-start-auto">
                        {formatInt(n)}
                      </span>
                    </li>
                    </Fragment>
                  );
                })}
              </ol>
              </ChartTips>{" "}
              <p className="mt-4 max-w-3xl text-base leading-relaxed">
                What the status means for one case, and what to do while it waits:{" "}
                <Link href="/guides/perm-application-on-hold-meaning" className="link font-bold">
                  what &ldquo;on hold&rdquo; means
                </Link>
                .
              </p>
            </section>
          ) : null}{" "}

          {doc.behind ? <BehindMonths behind={doc.behind} /> : null}{" "}

          <OctoberSuspensions />{" "}

          {doc.logFrom && days.length > 0 ? (
            <section className="mt-10" aria-labelledby="when-moved">
              <h2 id="when-moved" className="font-heading text-xl font-bold">When DOL moved them</h2>{" "}
              <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
                {`Days DOL moved five or more of one employer's cases into or out of hold, from this site's daily record since ${longDate(doc.logFrom)}.`}
              </p>{" "}
              <ol className="mt-4 divide-y divide-border border-y-2 border-border">
                {shownDays.map(dayItem)}
              </ol>{" "}
              {earlierDays.length > 0 ? (
                <details className="group/fold mt-3">
                  <summary className="min-h-11 cursor-pointer py-2 text-base font-bold link flex items-center gap-1.5">
                    {`Show the ${formatInt(earlierDays.length)} earlier days`}
                    {" "}
                    <FoldCaret />
                  </summary>
                  <ol className="mt-2 divide-y divide-border border-y-2 border-border">
                    {earlierDays.map(dayItem)}
                  </ol>
                </details>
              ) : null}
            </section>
          ) : null}{" "}

          <details className="group/fold mt-10 bg-tint">
            <summary className="flex min-h-12 cursor-pointer items-center px-5 py-3 font-heading text-lg font-bold gap-1.5">
              {`Every stage outside the line: holds, RFIs and appeals (${formatInt(outside)} cases)`}
              {" "}
              <FoldCaret />
            </summary>
            <div className="border-t-2 border-border px-5 pb-6">
          <section className="mt-10 border-2 shadow-hard p-6 sm:p-8 bg-card border-border">
            <h2 className="font-heading text-xl font-bold">Nationwide, as of {longDate(doc.asOf)}</h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
              {formatInt(doc.pendingTotal)} PERM cases are pending. {formatInt(doc.nationwide[QUEUE_STATUS] ?? 0)} of them
              are in analyst review. The rest sit at one of these stages.
            </p>{" "}
            <dl className="mt-5 border-t-2 border-border">
              {stages.map(([status, n]) => (
                <Fragment key={status}>{" "}
                <div className="grid grid-cols-1 gap-y-1 border-b-2 border-border py-3 sm:grid-cols-[7.5rem_minmax(0,1fr)_auto] sm:items-baseline sm:gap-x-4">
                  <dt className="font-heading text-xl font-bold tabular-nums tracking-tight sm:text-2xl">{formatInt(n)}</dt>{" "}
                  <dd className="text-base leading-snug">
                    {hasStagePage(status) ? (
                      <Link href={`/perm-rfi-audit/${stageSlug(status)}`} className="link inline-flex min-h-11 items-center sm:min-h-0">
                        {keepWhole(stageMeta(status).label)}
                      </Link>
                    ) : (
                      stageMeta(status).label
                    )}
                  </dd>{" "}
                  <dd className="font-mono text-sm text-muted-foreground sm:text-right">
                    {(() => {
                      const top = topHolder(doc.employers, status);
                      return top ? `largest single employer holds ${formatShare(nationalShare(top, status, doc.nationwide))}` : "";
                    })()}
                  </dd>
                </div>
                </Fragment>
              ))}
            </dl>
          </section>{" "}


          <section className="mt-10">
            <h2 className="font-heading text-xl font-bold">Most cases outside the normal queue</h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
              By count. The biggest filers lead this list because they file the
              most. The share list below corrects for size.
            </p>{" "}
            <ChartTips label="Pending cases outside the normal queue, by employer" className="mt-4">
            <ol className="divide-y divide-border border-y-2 border-border">
              {byReview.map((r, i) => (
                <Fragment key={r.slug ?? r.name}>{" "}
                <li className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-3">
                  <span className="font-mono text-sm text-muted-foreground">{i + 1}</span>{" "}
                  <span>
                    {r.slug ? (
                      <Link href={entityHref("employer", r.slug)} className="link">
                        {r.name}
                      </Link>
                    ) : (
                      <span className="font-bold">{r.name}</span>
                    )}{" "}
                    <span className="text-sm text-muted-foreground">
                      {`${formatInt(r.review)} of ${formatInt(r.pending)} pending${breakdown(r)}`}
                    </span>{" "}
                    <span className="mt-2 block max-w-sm">
                      <StatusRibbon
                        size="sm"
                        name={r.name}
                        parts={ribbonParts(r)}
                        label={ribbonLegend(ribbonParts(r)).map((l) => l.text).join("; ")}
                      />
                    </span>{" "}
                    {(() => {
                      const since = holdSincePhrase(r, doc.logFrom);
                      return since ? <span className="mt-0.5 block text-sm text-muted-foreground">{`${since.charAt(0).toUpperCase()}${since.slice(1)}.`}</span> : null;
                    })()}
                  </span>{" "}
                  <span className="flex flex-col items-end">
                    <span className="font-heading text-lg font-bold tabular-nums">{formatShare(r.share)}</span>{" "}
                    {r.slug ? (
                      <Link
                        href={`${entityHref("employer", r.slug)}#follow`}
                        className="link inline-flex min-h-[44px] items-center text-sm"
                        aria-label={`Follow ${r.name}`}
                      >
                        Follow
                      </Link>
                    ) : null}
                  </span>
                </li>
                </Fragment>
              ))}
            </ol>
            </ChartTips>
          </section>{" "}

          <section className="mt-10">
            <h2 className="font-heading text-xl font-bold">Highest share of their own queue</h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
              Employers with at least {SHARE_FLOOR} pending cases, ranked by the
              share outside the normal queue. Below that floor a share is noise:
              two of two isn&apos;t a pattern.
            </p>{" "}
            <ChartTips label="Share of each employer's queue outside the normal queue" className="mt-4">
            <ol className="divide-y divide-border border-y-2 border-border">
              {byShare.map((r, i) => (
                <Fragment key={r.slug ?? r.name}>{" "}
                <li className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-3">
                  <span className="font-mono text-sm text-muted-foreground">{i + 1}</span>{" "}
                  <span>
                    {r.slug ? (
                      <Link href={entityHref("employer", r.slug)} className="link">
                        {r.name}
                      </Link>
                    ) : (
                      <span className="font-bold">{r.name}</span>
                    )}{" "}
                    <span className="text-sm text-muted-foreground">
                      {`${formatInt(r.review)} of ${formatInt(r.pending)} pending${breakdown(r)}`}
                    </span>{" "}
                    <span className="mt-2 block max-w-sm">
                      <StatusRibbon
                        size="sm"
                        name={r.name}
                        parts={ribbonParts(r)}
                        label={ribbonLegend(ribbonParts(r)).map((l) => l.text).join("; ")}
                      />
                    </span>
                  </span>{" "}
                  <span className="flex flex-col items-end">
                    <span className="font-heading text-lg font-bold tabular-nums">{formatShare(r.share)}</span>{" "}
                    {r.slug ? (
                      <Link
                        href={`${entityHref("employer", r.slug)}#follow`}
                        className="link inline-flex min-h-[44px] items-center text-sm"
                        aria-label={`Follow ${r.name}`}
                      >
                        Follow
                      </Link>
                    ) : null}
                  </span>
                </li>
                </Fragment>
              ))}
            </ol>
            </ChartTips>
          </section>{" "}

          <section className="mt-10">
            <h2 className="font-heading text-xl font-bold">Every employer with five or more pending cases</h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
              {formatInt(doc.employers.length)} employers. Search by name, sort any column, or
              download the table. Each name opens the employer&apos;s page. To see the
              cases themselves, open the{" "}
              <Link href={caseSearchHref({ stage: searchStageSlug(HOLD_STATUS) ?? "" })} className="link">
                case search with a stage selected
              </Link>{" "}
              and type the employer.
            </p>{" "}
            <div className="mt-5">
              <EmployerStagesTable rows={doc.employers} asOf={doc.asOf} logFrom={doc.logFrom} />
            </div>
          </section>{" "}

            </div>
          </details>{" "}

          <details className="group/fold mt-4 bg-tint">
            <summary className="flex min-h-12 cursor-pointer items-center px-5 py-3 font-heading text-lg font-bold gap-1.5">
              What a count here does and doesn&apos;t mean
              {" "}
              <FoldCaret />
            </summary>
            <div className="border-t-2 border-border px-5 pb-6">
          <section className="mt-4 max-w-3xl">
            <p className="mt-3 text-base leading-relaxed text-soft">
              These are DOL&apos;s own status words, confirmed on the date above. They say where a case is,
              never why: a hold can be administrative, an RFI is routine, and an appeal is the
              employer&apos;s own filing.
            </p>{" "}
            <p className="mt-3 text-base leading-relaxed text-soft">
              This site&apos;s record of status changes began on {longDate(doc.logFrom ?? "2026-08-27")}, so a
              hold already in place then reads &ldquo;since before&rdquo; that date.{" "}
              <Link href="/perm-decision-activity" className="link">
                Decision activity
              </Link>{" "}
              shows each day&apos;s changes since.
            </p>
          </section>
            </div>
          </details>
        </>
      )}{" "}

      <section aria-labelledby="hold-questions" className="mt-12">
        <JsonLdScript schema={getFAQPageSchema(FAQS)} />
        <h2 id="hold-questions" className="font-heading text-xl font-bold">
          Questions about holds and suspensions
        </h2>{" "}
        <div className="mt-4">
          <FaqList items={FAQS} openFirst={false} />
        </div>
      </section>{" "}

      <CitedBy path="/perm-employers/under-review" />{" "}

      <DataProvenance datasets={["perm-case-status"]} />

      <ToolPageFooter
        currentHref="/perm-employers/under-review"
        reading={[
          { href: "/perm-rfi-audit", label: "RFIs, audits and appeals", note: "the same cases, stage by stage" },
          { href: "/perm-employers", label: "Every PERM employer", note: "filings, approval rates and wages from DOL's files" },
          { href: "/case-search", label: "Case search", note: "an employer, a stage, a filing month, combined" },
        ]}
      />
    </div>
  );
}
