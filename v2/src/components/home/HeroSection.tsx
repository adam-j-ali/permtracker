import type { ApprovalRate } from "@/lib/approvalRate";
import { LiveTag } from "@/components/data/LiveTag";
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
import { HomeTasks } from "@/components/home/HomeTasks";
import { SampleAnswer } from "@/components/home/SampleAnswer";
import { BoldPicture } from "@/components/ui/bold-picture";
import type { HomeSample } from "@/lib/homeSample";
import { aboutMonths } from "@/lib/board";
import type { CheckTimes } from "@/lib/checkTimes";
import { formatMonth, formatMonthDay } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import type { HomeMonth } from "@/lib/homeMonths";
import { closedLine, dayName, soFarLabel, type TodaySoFar } from "@/lib/todaySoFar";
import { checkedLabel } from "@/lib/time";
import { easternDay } from "@convex/lib/time";
import { HOME_WIDTH } from "./homeWidth";
import { keepWhole } from "@/components/ui/keep-whole";
import { PendingLink } from "@/components/ui/pending-link";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * The home page's first screen answers before it explains (the owner's call, Oct 27
 * 2026: the answer and a picture come before anything that sells):
 *
 *   1. the answer, as the H1: which filing month DOL is deciding, the month itself opening its page;
 *   2. the one box: a case number, a receipt, an employer, a law firm or a job;
 *   3. four figures from DOL's records, dated;
 *   4. six pictures, each a way to one thing people come for (HomeTasks), and the steps after PERM;
 *   5. "When did you file?": every open filing month as a button to its own page, beside the approval rate.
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
  /** What the box answers with, for a real filing month (lib/homeSample.ts); null says it in words instead. */
  sample?: HomeSample | null;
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
  if (wait && wait.days > 0) rows.push({ label: `People who heard ${boardDay(wait.on)} waited`, value: waitValue(wait.days), trend: trends.wait });
  if (board?.pending != null) rows.push({ label: "PERM cases still waiting", value: formatInt(board.pending), trend: trends.pending });
  // Today's count so far, from the one reading every page prints, with the read's time and the last whole day under it.
  const reading = board?.today?.reading;
  // On a day DOL is closed the last working day leads, and the note says why.
  const closed = reading && board?.today ? closedLine(reading.day, reading.today?.counts.decided ?? 0, board.today.now) : null;
  if (reading?.last && closed) {
    const last = reading.last;
    rows.push({
      label: `Decided on ${boardDay(last.day)}`,
      value: formatInt(last.counts.decided),
      trend: board?.lastDay?.date === last.day ? trends.decided : undefined,
      href: `/perm-updates/${last.day}`,
      note: closed,
    });
  } else if (reading?.today && board?.today) {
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

export function HeroSection({ wait = null, board, months = [], trends = {}, approval = null, sample = null }: HeroSectionProps) {
  const figures = heroFigures(board, wait, trends);
  const front = board?.frontierMonth ? formatMonth(board.frontierMonth.slice(0, 7)) : null;

  return (
    <>
      {/* The first screen: the answer and the one box, on the header's own black, so the two read as one front door. The
          words sit in the dark scope; the box keeps the page's theme and stands out as the one bright thing. */}
      <section id="hero" className="hero-ground hero-ink">
        <div
          className={`mx-auto ${HOME_WIDTH} grid grid-cols-1 gap-x-12 gap-y-6 px-4 pb-14 pt-8 sm:px-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(24rem,0.9fr)] lg:grid-rows-[auto_1fr] lg:gap-y-10 lg:pb-20 lg:pt-14 lg:[grid-template-areas:'head_box'_'figs_box'] [&>*]:min-w-0`}
        >
          <div className="dark text-foreground lg:[grid-area:head]">
            {/* `isolate` makes the heading its own layer, so the month's lime (drawn by ::before at z-index -1) sits
                behind every line's letters: drawn on the span itself, it covered the descenders of the line above
                (the "g" of "deciding", Nov 2 2026). lib_covered_text.mjs checks every page for the same. */}
            <h1 className="isolate max-w-4xl text-balance font-heading text-[2.125rem] font-bold leading-[1.1] tracking-[-0.02em] sm:text-[2.75rem] lg:text-[3.5rem]">
              {/* The brand, small, inside the H1: the answer leads, and the name
                  tells search engines whose site this is. */}
              <span className="mb-3 block text-base font-semibold tracking-normal text-soft">PERM Tracker</span>{" "}
              {front ? (
                <>
                  DOL is deciding PERM cases filed in{" "}
                  {/* The month is the way to its own page: every day of it, every status, who filed. */}
                  <Link
                    href={`/perm-queue/${board!.frontierMonth!.slice(0, 7)}`}
                    className="relative inline-flex items-center gap-2 whitespace-nowrap -my-1 px-2 py-1 text-primary-foreground before:absolute before:inset-x-0 before:bottom-[calc(0.25rem-0.02em)] before:top-[calc(0.25rem+0.06em)] before:-z-10 before:bg-primary before:content-[''] hover:before:bg-primary-hover"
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
            <p className="mt-4 max-w-xl text-balance text-lg leading-snug sm:text-xl">
              See how many cases are ahead of yours and when you&apos;ll likely hear. We&apos;ll email you the day it moves.
            </p>{" "}
            <p className="mt-3 max-w-2xl text-sm text-soft">
              {board?.checks ? <LiveTag at={board.checks.newest} className="mr-2" /> : null}
              From the Department of Labor&apos;s own records{board?.checks ? <>, checked {checkedLabel(board.checks.newest)}</> : null}.
            </p>
          </div>{" "}
          {/* The data rail's "Check my case" lands here (/#wheres-my-case). */}
          <div id="wheres-my-case" className="object scroll-mt-24 lg:self-start lg:[grid-area:box]">
            {/* The question on the picture's own ground, so the box is found at a glance. */}
            <div className="flex items-center justify-between gap-3 border-b-2 border-foreground bg-[#DDEBFF] pl-5 dark:bg-[#1B2A40] sm:pl-6">
              <h2 className="py-4 font-heading text-[1.75rem] font-bold leading-none tracking-[-0.02em] sm:text-[2.125rem]">Where&apos;s my case?</h2>{" "}
              <BoldPicture name="find" className="w-28 shrink-0 sm:w-36" />
            </div>{" "}
            <div className="p-5 sm:p-6">
            {/* The one box (U1, Dec 2026): a case number, a receipt, an employer, a law firm or a job, answered by /find.
                The placeholder is kept short: the field is about 180px wide at 320 (hero-placeholder.test.ts). */}
            <FindBox examples={FIND_EXAMPLES} source="home-hero" />{" "}
            {/* What the number gets, on a real filing month; in words when the estimate can't be made. */}
            {sample ? <SampleAnswer sample={sample} waiting={board?.pending ?? null} /> : <CasePromises compact pair anyNumber className="mt-4" />}{" "}
            <NoNumber
              searchHref="#your-filing-month"
              searchLabel="Pick your filing month"
              source="home-hero"
              footnote="Free, and no account needed."
              boxed
              flatFinder={false}
            />
            </div>
          </div>{" "}
          {figures.length ? (
            <dl className="dark grid grid-cols-2 gap-x-6 gap-y-5 text-foreground lg:gap-x-8 lg:gap-y-7 lg:self-end lg:[grid-area:figs] [&>*]:min-w-0">
              {figures.map((f) => (
                <Fragment key={f.label}>
                  {" "}
                  <div className="border-t-2 border-foreground/40 pt-2">
                    <dt className="text-sm text-soft">{keepWhole(f.label)}</dt>{" "}
                    <dd className="m-0 mt-0.5 font-heading text-[1.75rem] font-bold leading-tight tabular-nums sm:text-[2.25rem]">
                      {f.href ? (
                        // 44px tall to tap on a phone; the negative margin keeps the figure's own line height.
                        <Link href={f.href} className="-my-2 inline-flex min-h-11 items-center underline decoration-2 underline-offset-4 hover:text-primary-text">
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
          ) : null}
        </div>
      </section>{" "}
      <section aria-label="PERM right now" className="border-b-3 border-border">
        <div className={`mx-auto ${HOME_WIDTH} px-4 pb-12 sm:px-8 sm:pb-16`}>
          {/* The pictures stand across the line between the two grounds. */}
          <HomeTasks className="relative z-10 -mt-8" /> <HeroSteps className="mt-6" />{" "}
          <div className="part-edge mt-12 grid grid-cols-1 gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] [&>*]:min-w-0">
            {months.length ? (
              <div id="your-filing-month" className="scroll-mt-24">
                <h2 className={SECTION_TITLE}>When did you file?</h2>{" "}
                <p className="mt-1 text-base text-soft">Tap your month: how much DOL has decided, and when it should reach you.</p>{" "}
                <MonthBoard months={months} earlierHref="/perm-queue#earlier-months" className="mt-6" />{" "}
                <Link href="/perm-queue" className="link mt-1 inline-flex min-h-11 items-center">
                  PERM backlog
                </Link>
              </div>
            ) : null}{" "}
            {/* DOL's own approval rate with its count and dates, then our check's newest 30 days,
                drawn as a bar (Nov 5 2026: the sentences read as a wall of text). */}
            <div>
              {approval ? <ApprovalBar parts={approval.parts} /> : null}{" "}
              {/* What the site is, in one sentence: search engines read it in the page's opening. */}
              <p className="mt-8 border-t-2 border-border pt-5 text-base leading-normal text-soft">
                {ABOUT_ONE_LINER} It&apos;s also a free{" "}
                <Link href="/for-attorneys" className="link">case-management app for attorneys, paralegals and HR teams</Link>.
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
