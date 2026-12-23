import type { ApprovalRate } from "@/lib/approvalRate";
import { ApprovalBar } from "@/components/home/ApprovalBar";
import { Fragment, type ReactNode } from "react";
import { TrendChip, type FigureTrend } from "@/components/data/FigureRow";
import { ABOUT_ONE_LINER } from "@/lib/constants/about";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { MonthBoard } from "@/components/queue/MonthBoard";
import { NoNumber } from "@/components/tools/CaseLookupForm";
import { FindBox } from "@/components/search/FindBox";
import { FIND_EXAMPLES } from "@/lib/search/findExamples";
import { CasePromises } from "@/components/tools/CasePromises";
import { HeroSteps } from "@/components/home/HeroSteps";
import { aboutMonths } from "@/lib/board";
import type { CheckTimes } from "@/lib/checkTimes";
import { formatMonth, formatMonthDay } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import type { HomeMonth } from "@/lib/homeMonths";
import { dayName, soFarLabel, type TodaySoFar } from "@/lib/todaySoFar";
import { checkedLabel } from "@/lib/time";
import { easternDay } from "@convex/lib/time";
import { HOME_WIDTH } from "./homeWidth";
import { keepWhole } from "@/components/ui/keep-whole";
import { PendingLink } from "@/components/ui/pending-link";

/**
 * The home page's first screen answers before it explains (owner, Oct 27 2026:
 * "first thing should be answer and visual ... less landing page marketing"):
 *
 *   1. the answer, as the H1: which filing month DOL is deciding;
 *   2. four figures from DOL's records, dated;
 *   3. the one box: a case number, a receipt, an employer, a law firm or a job;
 *   4. the picture, "When did you file?": every open filing month as a button to its own page, how much of it DOL has
 *      decided drawn on it, DOL's month marked;
 *   5. what the site is, in one sentence.
 *
 * The box is a plain GET into /find?q=, which answers with the page for what
 * was typed (src/app/find/route.ts), so it works before hydration and reads
 * the same to a crawler.
 *
 * Search engines read this page to learn what "PERM Tracker" is, so the
 * brand sits inside the H1 and the definition stays in this section, naming
 * both audiences (src/app/__tests__/brand-signals.test.ts and
 * about-surfaces.test.ts hold both).
 */


export interface HeroBoard {
  /** The filing month DOL's analysts are deciding, "YYYY-MM" (a day part is ignored). */
  frontierMonth: string | null;
  /** The newest day the sweep counted, and how many PERM cases DOL decided on it. */
  lastDay: { date: string; total: number } | null;
  /**
   * Today's decisions so far with the read's time, and the last whole day (src/lib/db/todaySoFar.ts, the reading the
   * PERM board and the month pages print). With a read of today, the decided figure is today's; without one, the last
   * whole day's.
   */
  today?: { reading: TodaySoFar; now: number } | null;
  /** PERM cases still pending at DOL, in the live record. */
  pending: number | null;
  /** Prevailing wage requests waiting at DOL, from its own backlog table. */
  pwdPending?: number | null;
  /** When DOL's record was last checked, and last read in full. */
  checks: CheckTimes | null;
}

export interface HeroSectionProps {
  /** The figures under the answer. A missing figure drops its row. */
  board?: HeroBoard;
  /**
   * How long the PERM cases DOL decided on its last working day had waited, from the middle of their filing
   * days (/today's own reading, `rulerOf(...).waitedDays`). Null drops the figure. It was the quarterly file's
   * newest month until Oct 28 2026: "13 months", four months behind DOL's own pace.
   */
  wait?: HeroWait | null;
  /** The chart's months, from `homeMonths`. Empty draws no chart. */
  months?: readonly HomeMonth[];
  /** Which way each figure moved; a missing one draws no chip. */
  trends?: HeroTrends;
  /** How often DOL approves PERM, in its plain, dated sentences (lib/approvalRate.ts); null draws none. */
  approval?: ApprovalRate | null;
}

/** The live wait: days, and the DOL working day it was read on. */
export interface HeroWait {
  days: number;
  on: string;
}

/** One figure under the answer: what it counts, and the value as it reads. */
export interface HeroFigure {
  label: string;
  value: string;
  /** Which way it moved, and whether that's good for someone waiting. */
  trend?: FigureTrend;
  /** Where the figure's own page is, for one that counts another step than PERM. */
  href?: string;
  /** A short line under the figure: when it was read, and the day before it. */
  note?: ReactNode;
}

/** Each figure's direction, computed by the page from what it already reads (`src/lib/homeTrends.ts`). */
export interface HeroTrends {
  wait?: FigureTrend;
  pending?: FigureTrend;
  decided?: FigureTrend;
}

/** "2026-10-05" -> "Oct 5": a date, never a weekday ("Decided Mon" read as "decided month"). */
const boardDay = (iso: string) => formatMonthDay(iso) ?? iso;

/** "about 9½ months" as a figure's value: "9½ months". */
const waitValue = (days: number) => aboutMonths(days).replace(/^about /, "");

export function heroFigures(board: HeroBoard | undefined, wait: HeroWait | null, trends: HeroTrends = {}): HeroFigure[] {
  const rows: HeroFigure[] = [];
  if (wait && wait.days > 0) rows.push({ label: `Cases decided ${boardDay(wait.on)} waited`, value: waitValue(wait.days), trend: trends.wait });
  if (board?.pending != null) rows.push({ label: "In the PERM backlog", value: formatInt(board.pending), trend: trends.pending });
  // Today's count so far, from the one reading every page prints, with the read's time and the last whole day under it.
  const reading = board?.today?.reading;
  if (reading?.today && board?.today) {
    const now = board.today.now;
    const last = reading.last;
    rows.push({
      label: easternDay(now) === reading.day ? "Decided today" : `Decided ${boardDay(reading.day)}`,
      value: formatInt(reading.today.counts.decided),
      href: "/perm-queue#today",
      note: (
        <>
          {soFarLabel(reading, now)}
          {last ? (
            <>
              .{" "}
              {/* 44px tall to tap on a phone; the negative margin keeps the line's height. */}
              <PendingLink href={`/perm-updates/${last.day}`} className="link -my-3 inline-flex min-h-11 items-center">
                {`${dayName(last.day)}: ${formatInt(last.counts.decided)}`}
              </PendingLink>
            </>
          ) : null}
        </>
      ),
    });
  } else if (board?.lastDay) {
    // The day's count opens the day's own page: which cases, and the filing dates DOL reached.
    rows.push({ label: `Decided on ${boardDay(board.lastDay.date)}`, value: formatInt(board.lastDay.total), trend: trends.decided, href: `/perm-updates/${board.lastDay.date}` });
  }
  // The step before PERM: its number opens the wage request wait, the way in for someone waiting on a wage request
  // (their request's own number goes in the case box above, like any other).
  if (board?.pwdPending) rows.push({ label: "Wage requests waiting", value: formatInt(board.pwdPending), href: "/pwd-cases" });
  return rows;
}

export function HeroSection({ wait = null, board, months = [], trends = {}, approval = null }: HeroSectionProps) {
  const figures = heroFigures(board, wait, trends);
  const front = board?.frontierMonth ? formatMonth(board.frontierMonth.slice(0, 7)) : null;

  return (
    // Its own ground (Oct 15 to 16 2026): the page's colour, fine dots and
    // grain that fade out behind the words, closed by an ink rule.
    // `hero-ground` in globals.css.
    <section id="hero" className="hero-ground">
      <div className={`mx-auto ${HOME_WIDTH} px-4 pb-12 pt-8 sm:px-8 lg:pb-14 lg:pt-10`}>
        {/* THE FIRST SCREEN DOES ONE JOB: the answer, and the box that takes a case number, a receipt or a name, on a phone
            and on a wide screen alike. One grid and one copy of each part: on a wide screen the answer and the
            month chart share the left column and the box stands beside them; on a phone the box follows the answer and
            the chart follows the box. The chart is the answer's own picture (its marker reads "DOL is here"), so it
            stays beside the words it shows; the four figures are a row under both. */}
        <div className="grid grid-cols-1 gap-y-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(24rem,0.9fr)] lg:grid-rows-[auto_1fr] lg:gap-x-12 lg:[grid-template-areas:'head_box'_'figs_box'] [&>*]:min-w-0">
        <div className="lg:[grid-area:head]">
        {/* `isolate` makes the heading its own layer, so the month's lime (drawn by ::before at z-index -1) sits
            behind every line's letters: drawn on the span itself, it covered the descenders of the line above
            (the "g" of "deciding", Nov 2 2026). lib_covered_text.mjs checks every page for the same. */}
        <h1 className="isolate max-w-4xl text-balance font-heading text-[2.125rem] font-bold leading-[1.08] tracking-[-0.02em] sm:text-[2.75rem] lg:text-[3.25rem]">
          {/* The brand, small, inside the H1: the answer leads, and the name
              tells search engines whose site this is. */}
          <span className="mb-3 block text-base font-semibold tracking-normal text-soft">PERM Tracker</span>{" "}
          {front ? (
            <>
              DOL is deciding PERM cases filed in{" "}
              {/* The month is the way to its own page: every day of it, every status, who filed. */}
              <Link
                href={`/perm-queue/${board!.frontierMonth!.slice(0, 7)}`}
                className="group/month relative inline-flex items-center gap-2 whitespace-nowrap px-2 text-primary-foreground before:absolute before:inset-x-0 before:top-[0.06em] before:bottom-[-0.02em] before:-z-10 before:bg-primary before:shadow-hard before:content-[''] hover:before:bg-primary-hover"
              >
                {front}
                <ArrowRightIcon aria-hidden="true" weight="bold" className="size-[0.7em] shrink-0" />
              </Link>
            </>
          ) : wait && wait.days > 0 ? (
            <>A PERM case takes {aboutMonths(wait.days)}</>
          ) : (
            <>The whole PERM process, tracked</>
          )}
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-base text-soft sm:text-lg lg:text-base">
          From the Department of Labor&apos;s own records{board?.checks ? <>, checked {checkedLabel(board.checks.newest)}</> : null}.
        </p>{" "}
        </div>{" "}
        <div className="lg:[grid-area:box]">
        {/* The data rail's "Check my case" lands here (/#wheres-my-case). */}
        <div id="wheres-my-case" className="object scroll-mt-24 p-5 sm:p-6">
          <p className="font-heading text-lg font-bold lg:text-base">Where&apos;s my case?</p>{" "}
          {/* What the number gets: the two reasons people come (owner, Oct 15). */}
          <CasePromises compact pair anyNumber className="mt-3" />{" "}
          {/* The one box (U1, Dec 2026): a case number, a receipt, an employer, a law firm or a job, answered by /find.
              The placeholder is kept short: the field is 212px wide at 320 (hero-placeholder.test.ts). */}
          <FindBox className="mt-4" examples={FIND_EXAMPLES} source="home-hero" />{" "}
          <NoNumber
            searchHref="#your-filing-month"
            searchLabel="Pick your filing month"
            source="home-hero"
            footnote="Free, and no account needed."
            boxed
            flatFinder={false}
          />
        </div>{" "}
          <HeroSteps className="mt-5" />
        </div>{" "}
        {months.length ? (
          <section id="your-filing-month" aria-labelledby="your-filing-month-h" className="scroll-mt-24 lg:self-end lg:[grid-area:figs]">
            <h2 id="your-filing-month-h" className="font-heading text-2xl font-bold lg:text-xl">
              When did you file?
            </h2>{" "}
            <p className="mt-1 text-base text-soft">Tap your month: how much DOL has decided, and when it should reach you.</p>{" "}
            <MonthBoard months={months} earlierHref="/perm-queue#earlier-months" className="mt-5" />{" "}
            <p className="mt-2 flex flex-wrap items-center gap-x-6">
              <Link href="/perm-queue" className="link inline-flex min-h-11 items-center">
                PERM backlog
              </Link>{" "}
              <Link href="/tools/perm-timeline-calculator" className="link inline-flex min-h-11 items-center">
                Estimate my date
              </Link>
            </p>
          </section>
        ) : null}{" "}
        </div>{" "}
        {figures.length ? (
          <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4 [&>*]:min-w-0">
            {figures.map((f) => (
              <Fragment key={f.label}>
                {" "}
                <div className="border-l-4 border-foreground pl-3">
                  <dt className="text-sm text-soft">{keepWhole(f.label)}</dt>{" "}
                  <dd className="m-0 mt-0.5 font-heading text-xl font-bold tabular-nums sm:text-[1.75rem]">
                    {f.href ? (
                      // 44px tall to tap on a phone; the negative margin keeps the figure's own line height.
                      <Link href={f.href} className="link -my-2 inline-flex min-h-11 items-center">
                        {f.value}
                      </Link>
                    ) : (
                      f.value
                    )}
                  </dd>{" "}
                  {f.trend ? (
                    <dd className="m-0 mt-1">
                      <TrendChip trend={f.trend} />
                    </dd>
                  ) : null}{" "}
                  {f.note ? <dd className="m-0 mt-1 text-sm text-soft">{f.note}</dd> : null}
                </div>
              </Fragment>
            ))}
          </dl>
        ) : null}{" "}
        {/* DOL's own approval rate with its count and dates, then our check's newest 30 days (owner, Nov 4 2026),
            drawn as a bar (Nov 5 2026: the sentences read as a wall of text). */}
        {approval ? <ApprovalBar parts={approval.parts} /> : null}{" "}
        {/* What the site is, in one sentence, after the figures: search engines still read it in the first section. */}
        <p className="mt-8 max-w-3xl border-t-2 border-border pt-6 text-base leading-normal text-soft">{ABOUT_ONE_LINER}</p>
      </div>
    </section>
  );
}
