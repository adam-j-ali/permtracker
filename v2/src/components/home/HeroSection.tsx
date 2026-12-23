import type { ApprovalRate } from "@/lib/approvalRate";
import { ApprovalBar } from "@/components/home/ApprovalBar";
import { Fragment, type ReactNode } from "react";
import { TrendChip, type FigureTrend } from "@/components/data/FigureRow";
import { ABOUT_ONE_LINER } from "@/lib/constants/about";
import Link from "next/link";
import { FolderSimpleIcon, MagnifyingGlassIcon, PathIcon, SquaresFourIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";

import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { NoNumber } from "@/components/tools/CaseLookupForm";
import { FindBox } from "@/components/search/FindBox";
import { FIND_EXAMPLES } from "@/lib/search/findExamples";
import { CasePromises } from "@/components/tools/CasePromises";
import { HeroSteps } from "@/components/home/HeroSteps";
import { aboutMonths } from "@/lib/board";
import { checkedPhrase, type CheckTimes } from "@/lib/checkTimes";
import { formatMonth, formatMonthDay } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import type { HomeMonth } from "@/lib/homeMonths";
import { dayName, soFarLabel, type TodaySoFar } from "@/lib/todaySoFar";
import { easternDay } from "@convex/lib/time";
import { cn } from "@/lib/utils";
import { monthTick } from "@convex/lib/months";
import { HOME_WIDTH } from "./homeWidth";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { formatShareOf } from "@convex/lib/format";
import { PendingLink } from "@/components/ui/pending-link";

/**
 * The home page's first screen answers before it explains (owner, Oct 27 2026:
 * "first thing should be answer and visual ... less landing page marketing"):
 *
 *   1. the answer, as the H1: which filing month DOL is deciding;
 *   2. four figures from DOL's records, dated;
 *   3. the picture: PERM cases by filing month, decided and still waiting,
 *      with DOL's month marked;
 *   4. the one box, directly under it: a case number, a receipt, an employer,
 *      a law firm or a job;
 *   5. what the site is, both halves, in two short lines.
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


/** What the site does, each half and each road past PERM, one line each with its way in (Dec 9 2026: the list named two). */
const WHAT_IT_DOES = [
  { Icon: MagnifyingGlassIcon, text: "A lookup of any PERM, wage request, LCA, H-2A or H-2B case, and any USCIS receipt.", link: null },
  {
    Icon: SquaresFourIcon,
    text: "The USCIS cases filed beside yours as they move, the visa bulletin, and each consulate's wait.",
    link: { href: "/after-perm", label: "USCIS and visas" },
  },
  { Icon: UsersThreeIcon, text: "Green card timelines people share, with how long each step took.", link: { href: "/green-card-timelines", label: "See them" } },
  {
    Icon: PathIcon,
    text: "A free account for your own green card: your road, when each step is likely, an email the day it changes.",
    link: { href: "/signup?side=waiting", label: "Make one" },
  },
  {
    Icon: FolderSimpleIcon,
    text: "A case-management app for attorneys, paralegals and HR teams.",
    link: { href: "/for-attorneys", label: "How it works" },
  },
] as const;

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

// The site's status colours (Oct 27 2026): decided green, still waiting yellow.
// A soft yellow sits near 1.3:1 on paper, so the waiting part carries an ink cap
// (WCAG 1.4.11's 3:1), as every ColumnChart column does.
const DECIDED_FILL = "bg-data-good-ink";
const WAITING_SWATCH = "bg-chart-yellow";
const WAITING_FILL = `${WAITING_SWATCH} border-t-2 border-data-warn-ink`;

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

/** The chart's columns: decided at the bottom in green, still waiting above in blue. */
export function monthColumns(months: readonly HomeMonth[]): Column[] {
  return months.map((m) => {
    const name = formatMonth(m.month) ?? m.month;
    const lines = [`Filed in ${name}`];
    if (m.isFront) lines.push("DOL is deciding this month");
    if (m.total === 0) lines.push("No cases on DOL's record");
    else {
      lines.push(`${formatInt(m.decided)} decided`, `${formatInt(m.waiting)} waiting`);
      lines.push(`${formatShareOf(m.decided, m.total)} decided`);
    }
    if (m.isPartial) lines.push("Still taking filings");
    return {
      key: m.month,
      value: m.total,
      label: name,
      tip: lines.join("\n"),
      now: m.isFront,
      top: m.isFront ? "DOL is here" : undefined,
      href: m.total > 0 ? `/perm-queue/${m.month}` : undefined,
      parts: [
        { value: m.decided, fill: DECIDED_FILL },
        { value: m.waiting, fill: WAITING_FILL },
      ],
    };
  });
}

export function HeroSection({ wait = null, board, months = [], trends = {}, approval = null }: HeroSectionProps) {
  const figures = heroFigures(board, wait, trends);
  const front = board?.frontierMonth ? formatMonth(board.frontierMonth.slice(0, 7)) : null;
  const columns = monthColumns(months);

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
              <span className="relative whitespace-nowrap px-2 text-primary-foreground before:absolute before:inset-x-0 before:top-[0.06em] before:bottom-[-0.02em] before:-z-10 before:bg-primary before:shadow-hard before:content-['']">
                {front}
              </span>
            </>
          ) : wait && wait.days > 0 ? (
            <>A PERM case takes {aboutMonths(wait.days)}</>
          ) : (
            <>The whole PERM process, tracked</>
          )}
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-base text-soft sm:text-lg lg:text-base">
          From the Department of Labor&apos;s own records
          {board?.checks ? <>, {checkedPhrase(board.checks)}</> : null}.
        </p>{" "}
        </div>{" "}
        <div className="lg:[grid-area:box]">
        {/* The data rail's "Check my case" lands here (/#wheres-my-case). */}
        <div id="wheres-my-case" className="object scroll-mt-24 p-5 sm:p-6">
          <p className="font-heading text-lg font-bold lg:text-base">Where&apos;s my case?</p>{" "}
          {/* What the number gets: the two reasons people come (owner, Oct 15). */}
          <CasePromises compact anyNumber className="mt-3" />{" "}
          {/* The one box (U1, Dec 2026): a case number, a receipt, an employer, a law firm or a job, answered by /find.
              The placeholder is kept short: the field is 212px wide at 320 (hero-placeholder.test.ts). */}
          <FindBox className="mt-4" examples={FIND_EXAMPLES} source="home-hero" />{" "}
          <NoNumber
            searchHref="/tools/perm-timeline-calculator"
            searchLabel="Estimate your wait from your filing month"
            source="home-hero"
            footnote="Free, and no account needed."
            boxed
            flatFinder={false}
          />
        </div>{" "}
          <HeroSteps className="mt-5" />
        </div>{" "}
        {columns.length ? (
          <figure className="lg:self-end lg:[grid-area:figs]">
            <ColumnChart
              label="PERM cases by the month they were filed, decided and still waiting"
              unit="Cases"
              first={monthTick(months[0]!.month) ?? ""}
              last={monthTick(months[months.length - 1]!.month) ?? ""}
              height="h-24 sm:h-36 lg:h-40"
              showMax={false}
              columns={columns}
            />{" "}
            <figcaption className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-soft">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className={cn("size-3", DECIDED_FILL)} />
                Decided
              </span>{" "}
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className={cn("size-3 border-2 border-data-warn-ink", WAITING_SWATCH)} />
                Still waiting
              </span>{" "}
              <span className="hidden sm:inline">Each bar is one filing month. Tap one to see its cases.</span>{" "}
              {/* 44px tall to tap on a phone; the negative margin keeps the caption's line height. */}
              <Link href="/perm-queue" className="link -my-3 inline-flex min-h-11 items-center">
                PERM backlog
              </Link>
            </figcaption>
          </figure>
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
        {/* What the site is, both halves, after the figures: search engines still read it in the first section. */}
        <div className="mt-8 max-w-3xl border-t-2 border-border pt-6">
          <p className="text-base leading-normal text-soft sm:text-lg lg:text-base">{ABOUT_ONE_LINER}</p>{" "}
          <ul aria-label="Free on both sides" className="mt-3 flex flex-col gap-2 text-base">
            {WHAT_IT_DOES.map(({ Icon, text, link }) => (
              <li key={text} className="flex items-start gap-2.5">
                <Icon size={20} weight="bold" aria-hidden="true" className="mt-0.5 shrink-0 text-primary-text" />{" "}
                <span>
                  <KeepWhole>{text}</KeepWhole>
                  {link ? (
                    <>
                      {" "}
                      <Link href={link.href} className="link">
                        {link.label}
                      </Link>
                    </>
                  ) : null}
                </span>{" "}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
