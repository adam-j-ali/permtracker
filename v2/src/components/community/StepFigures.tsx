"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { CaretDownIcon } from "@phosphor-icons/react";

import { MonthRows, runsOf } from "@/components/community/MonthRows";
import { ChartTips } from "@/components/data/ChartTips";
import { TrendChip } from "@/components/data/FigureRow";
import { DaysColumns } from "@/components/data/DaysColumns";
import { WaitTrack } from "@/components/data/WaitBars";
import { ListPages } from "@/components/ui/list-pages";
import { postNameFromSlug } from "@/lib/consular/postName";
import { formatInt, formatDays } from "@/lib/format";
import { averageWords, stepTrend, stepsIn, WHY_MEDIAN, windowText, withinWords, type SideFigure, type StepFigure, type StepGroup, type StepMonth } from "@/lib/reportedSummary";
import type { SourceKind } from "@/lib/sourceKind";
import { cn } from "@/lib/utils";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { daysScaleTop } from "@/lib/greenCard/pictures";
import { STAGE_GROUPS, waitingLine } from "@/lib/stepStages";
import { shortMonthName } from "@/lib/dolFormat";
import { countWords } from "@convex/lib/format";
import { StillWaiting } from "@/components/community/StillWaiting";
import { stillWaitingShort, typicalWords, waitSentences } from "@/lib/stepTimes";

/** A list's page on a phone, where `pages` asks for one. */
const PHONE_STEPS = 5;

/** A row draws a step or a figure beside the case (an RFE, a spouse's H-4) the same way. */
type Figure = StepFigure | SideFigure;

/** A step's note names forms ("the I-140"), so it keeps them whole. */
function keepNote(note: string): ReactNode {
  return <KeepWhole>{note}</KeepWhole>;
}

/**
 * How long each step took, from every case people reported (src/lib/reportedSummary.ts), drawn first and said
 * second (the owner's rule: pictures before words). One row per step on one scale of days, so the steps compare by
 * eye down the list: a bar filled to the day half the cases were done, and a small chart of the
 * median by the month each case finished. The row's own lines hold the step, its count, the median and which way
 * it moved. Everything else about the step (its window, whose record, how many took how long, the middle half and the
 * 6 months before in numbers, each month's median and count) sits in the row's fold, a native `<details>`, so it stays in the page for
 * search and screen readers, open or shut. A step with too few cases shows a hatched bar (the site's mark for "not
 * known yet") and says how many it has, never a figure. Drawn by the client from the figures (and still in the
 * server's HTML): a server-drawn list travelled twice, as HTML and as the page's data, and weighed more than both.
 *
 * Used wherever a step is the page's subject: the timelines page draws them all, a step's own page its group, an
 * office or a consulate its own summary, the both-sources section beside the agency's figure (StepBothSources).
 */

/**
 * Another source's figure for a span people's steps also measure, drawn as its own named bar under those steps' bars,
 * so every source sits on one scale (src/lib/db/stepMarks.ts): USCIS's median for the I-140, our count of DOL's
 * decisions, the receipt sample.
 */
export interface AgencyMark {
  days: number;
  /** Whose figure it is; the agency's when left out. */
  kind?: SourceKind;
  /** What it covers, as a sentence for the row's fold. */
  note?: string;
  /** The mark's short name: "USCIS's median". */
  name: string;
  /** The figure as the agency's card prints it: "3.9 months". */
  value: string;
  /** The reported steps it measures, by id. */
  steps: readonly string[];
}

const monthLine = (m: StepMonth) =>
  m.median !== null
    ? `${shortMonthName(m.month)}: ${formatDays(m.median)}, ${countWords(m.n, "case")}`
    : m.n === 0
      ? `${shortMonthName(m.month)}: none finished`
      : `${shortMonthName(m.month)}: ${countWords(m.n, "case")}, too few for a median`;

/** One month's line, or one for a run of months with nobody. */
function runLine(run: readonly StepMonth[]): string {
  if (run.length === 1) return monthLine(run[0]!);
  const [first, last] = [...run].map((m) => m.month).sort().filter((_, i, all) => i === 0 || i === all.length - 1);
  return `${shortMonthName(first!)} to ${shortMonthName(last!)}: none finished`;
}

/** A row's last line: the bar, then its months. The key's scale uses the same columns, so every bar meets it. */
const BAR_LINE = "grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-x-4 sm:grid-cols-[minmax(0,1fr)_6rem]";

/** One scale for a set of steps and the agency's marks on them: up to a whole 60 days past the widest, so the axis reads as chosen. */
function scaleOf(steps: readonly Figure[], marks: readonly AgencyMark[]): number {
  const ids = new Set(steps.map((s) => s.id));
  return daysScaleTop([...steps.map((s) => s.median ?? 0), ...marks.filter((m) => m.steps.some((id) => ids.has(id))).map((m) => m.days)]);
}

/** A month's bar, or the months in a row with too few cases for one, which are a single gap. */
type Slot = { month: string; bar: StepMonth | null; months: number };

function slotsOf(months: readonly StepMonth[]): Slot[] {
  const slots: Slot[] = [];
  for (const m of months) {
    const last = slots.at(-1);
    if (m.median === null && last && !last.bar) last.months += 1;
    else slots.push({ month: m.month, bar: m.median === null ? null : m, months: 1 });
  }
  return slots;
}

/**
 * The median by the month each case finished, as small bars. A month with too few cases is an empty slot, a gap and
 * never a zero (a dashed stub at this size read as a bracket glyph). Every month's count is in the row's fold.
 */
function MonthBars({ months }: { months: readonly StepMonth[] }) {
  const shown = months.filter((m) => m.median !== null);
  if (shown.length < 2) return <span aria-hidden="true" />;
  const top = Math.max(1, ...shown.map((m) => m.median!));
  const monthOf = (ym: string) => shortMonthName(ym).slice(0, 3);
  return (
    // The tallest bar's days, the row's unit, at the top and the first and last month at the foot: the scale and the axis.
    <span aria-hidden="true" data-axis="" className="block text-sm leading-tight tabular-nums text-muted-foreground">
      <span className="block whitespace-nowrap">{formatInt(top)}</span>{" "}
      <span className="flex h-7 items-end gap-px border-b border-input">
        {slotsOf(months).map(({ month, bar, months: n }) =>
          bar ? (
            // The info blue, 4.5:1 on the tint in light and 6.4:1 in dark, past a chart mark's 3:1. The pale chart blue was 1.6:1.
            <span key={month} data-tip={monthLine(bar)} className="flex-1 bg-data-info" style={{ height: `${Math.max(12, Math.round((bar.median! / top) * 100))}%` }} />
          ) : (
            <span key={month} style={{ flex: n }} />
          ),
        )}
      </span>{" "}
      <span className="flex justify-between">
        <span>{monthOf(months[0]!.month)}</span>{" "}
        <span>{monthOf(months.at(-1)!.month)}</span>
      </span>
    </span>
  );
}

/**
 * A row's head: the step, its count under it, and its figure on the right. On a phone the step takes the whole
 * first line and the figure the second, so a row is three lines with its bar; a count the fold states
 * (`countInFold`) is left to the fold there.
 */
function Head({ s, count, figure, countInFold }: { s: Figure; count: string; figure: ReactNode; countInFold?: boolean }) {
  return (
    // On a phone the count keeps its own width and the figure takes the rest, wrapping its chip under it. Wider, the
    // step takes the rest and the figure its own width. An auto column for the figure on a phone took its whole
    // one-line width and left the count one letter wide.
    <span className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-0.5 sm:grid-cols-[minmax(0,1fr)_auto]">
      <span className="col-span-2 flex min-w-0 items-start gap-1.5 sm:col-span-1">
        <CaretDownIcon className="step-caret fold-caret" weight="bold" aria-hidden="true" />{" "}
        <span className="min-w-0 font-heading text-base font-bold leading-snug">
          <KeepWhole>{s.label}</KeepWhole>
        </span>
      </span>{" "}
      <span className={cn("col-start-1 whitespace-nowrap pl-5 text-sm text-muted-foreground sm:row-start-2", countInFold && "max-sm:hidden")}>{count}</span>{" "}
      <span className="step-head">
        {figure}
      </span>
    </span>
  );
}

/** Another source's figure as its own named bar on the steps' scale. */
function MarkBar({ m, top }: { m: AgencyMark; top: number }) {
  const words = `${m.name}: ${m.value === formatDays(m.days) ? "" : "about "}${formatDays(m.days)}`;
  return (
    <span data-mark="" className={cn(BAR_LINE, "mt-1.5")}>
      {" "}
      <span className="block">
        <span className="mb-0.5 block text-sm tabular-nums text-soft">{keepWhole(words)}</span>{" "}
        <WaitTrack days={m.days} top={top} tone="source" tip={`${m.name}\n${m.value}`} thin onTint />
      </span>
    </span>
  );
}

const SUMMARY =
  "step-row";
const FOLD = "px-3 pb-4 pl-8 text-sm leading-relaxed text-soft [&>*+*]:mt-1.5";

function StepRow({
  s,
  top,
  marks,
  shared,
  placeName,
  when,
}: {
  when?: string;
  s: Figure;
  top: number;
  marks: readonly AgencyMark[];
  /** The marks drawn once over the list, because they cover more than one of its steps. */
  shared: readonly AgencyMark[];
  placeName: (slug: string) => string;
}) {
  const trend = stepTrend(s);
  const own = marks.filter((m) => m.steps.includes(s.id));
  const under = own.filter((m) => !shared.includes(m));
  // A figure over every consulate that is mostly one consulate's cases says which, in the open: that consulate's
  // wait isn't everyone's (lib_reported_summary.most_at).
  const most = s.mostAt ? { ...s.mostAt, name: placeName(s.mostAt.post) } : null;
  const average = averageWords(s);
  const stillWaiting = stillWaitingShort(s.open);
  const fold = useRef<HTMLDetailsElement>(null);
  const [opened, setOpened] = useState(false);
  // Opened before the page's code arrived: no toggle was heard.
  useEffect(() => {
    if (fold.current?.open) setOpened(true);
  }, []);
  return (
    // Every row here is a median of the cases people reported, so its kind is fixed: community.
    <li data-source-kind="community" className="bg-tint">
      <details
        ref={fold}
        className="group/row"
        onToggle={(e) => {
          if (e.currentTarget.open) setOpened(true);
        }}
      >
        <summary className={SUMMARY}>
          <Head
            s={s}
            countInFold
            count={`${countWords(s.n, "case")}${s.verified ? ", DOL's record" : ""}`}
            figure={
              <>
                <span className="whitespace-nowrap">
                  <span className="text-sm text-muted-foreground">half done within</span>{" "}
                  <span className="font-heading text-lg font-bold tabular-nums">{formatDays(s.median!)}</span>
                </span>{" "}
                {trend ? <TrendChip trend={trend} className="whitespace-nowrap" /> : null}
              </>
            }
          />{" "}
          <span className={cn(BAR_LINE, "mt-2")}>
            <WaitTrack days={s.median!} top={top} tip={`${s.label}\nHalf done within ${formatDays(s.median!)}\n${typicalWords(s.p25!, s.p75!)}\n${countWords(s.n, "case")}`} onTint />{" "}
            <MonthBars months={s.months} />
          </span>{" "}
          {under.map((m) => (
            <MarkBar key={m.name} m={m} top={top} />
          ))}
          {average ? <span className="mt-1.5 block pl-5 text-sm tabular-nums text-soft max-sm:hidden sm:text-right">{average}</span> : null}{" "}
          {stillWaiting ? <span className="mt-1.5 block pl-5 text-sm font-semibold tabular-nums">{stillWaiting}</span> : null}{" "}
          {most ? (
            <span className="mt-1.5 block pl-5 text-sm text-muted-foreground">
              {`${formatInt(most.n)} of these ${formatInt(s.n)} are at ${most.name}`}
            </span>
          ) : null}
        </summary>{" "}
        <div className={FOLD}>
          <DaysColumns bins={s.bins} />{" "}
          <p>{`${countWords(s.n, "case")} finished ${when ?? `in ${windowText(s.windowDays)}`}, ${s.verified ? "DOL's record" : "self-reported"}.`}</p>{" "}
          {/* A phone's closed row leaves the average out, so it's said here. */}
          {average ? <p className="tabular-nums sm:hidden">{`${average[0]!.toUpperCase()}${average.slice(1)}.`}</p> : null}{" "}
          {"note" in s && s.note ? <p>{keepNote(s.note)}</p> : null}{" "}
          {most ? (
            <p>
              {`${formatInt(most.n)} of the ${countWords(s.n, "case")} are at ${most.name}, so this figure is mostly that consulate's wait.`}{" "}
              <IntentLink href={`/consular-posts/${most.post}`} className="link">
                {`The figures for ${most.name} alone`}
              </IntentLink>
              .
            </p>
          ) : null}{" "}
          <p>{waitSentences(s).done}</p>{" "}
          <StillWaiting s={s} />{" "}
          {withinWords(s) ? <p>{withinWords(s)}</p> : null}{" "}
          {trend ? <p>{`${trend.text} ${trend.dir === "level" ? "from" : "than"} the 6 months before (${formatDays(s.before!.median)}, ${countWords(s.before!.n, "case")}).`}</p> : null}{" "}
          {/* A figure shared by several rows is said once, over the list. */}
          {under.map((m) => (
            <Fragment key={m.name}>
              <p>{keepWhole(`${m.name}: ${m.value}.${m.note ? ` ${m.note}` : ""}`)}</p>{" "}
            </Fragment>
          ))}{" "}
          {s.months.length ? (
            <>
              <p className="font-bold text-foreground">By the month each case finished</p>{" "}
              {/* Lines of words in the server's HTML, and bars once the fold is opened: a bar a month written into
                  every step's fold weighed more than the rest of its row. */}
              {opened ? (
                <MonthRows months={s.months} unit={s.verified ? "case" : "person"} none="none finished" />
              ) : (
                // Two columns at most, and only where the box holds two whole lines side by side.
                <div className="@container">
                  <ul className="grid grid-cols-1 gap-x-8 tabular-nums @[37rem]:w-fit @[37rem]:grid-cols-2">
                    {runsOf(s.months).map((run) => (
                      <li key={run[0]!.month}>
                        {runLine(run)}{" "}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : null}
        </div>
      </details>
    </li>
  );
}

/** A step with too few cases for a figure: its name and count, a hatched bar, and why, with the agency's line where one is given. */
function WaitingRow({ s, agency, shareHref }: { s: Figure; agency?: string; shareHref?: string }) {
  const count = s.allTime === 0 ? "none reported yet" : `${formatInt(s.allTime)} ever reported`;
  return (
    <li data-source-kind="community" className="bg-tint">
      <details className="group/row">
        <summary className={SUMMARY}>
          <Head s={s} count={count} figure={<span className="text-sm text-muted-foreground">too few yet</span>} />{" "}
          <span className={cn(BAR_LINE, "mt-2")}>
            <span aria-hidden="true" className="block h-5 border border-input bg-card bg-hatch text-muted-foreground" />{" "}
            <span aria-hidden="true" />
          </span>
        </summary>{" "}
        <div className={FOLD}>
          <p>
            {`A figure needs 5 cases finished in the last 12 months${s.n > 0 ? `, and this step has ${formatInt(s.n)}` : ""}.`}
          </p>{" "}
          {agency ? (
            <p data-source-kind="agency" className="text-foreground">
              <KeepWhole>{agency}</KeepWhole>
            </p>
          ) : null}{" "}
          {/* The ask, where the gap is: the page's own share form. */}
          {shareHref ? (
            <p>
              <IntentLink href={shareHref} className="link inline-flex min-h-11 items-center">
                Add your dates for this step
              </IntentLink>
            </p>
          ) : null}
        </div>
      </details>
    </li>
  );
}

/** The scale over the rows: the days every bar sits on. */
function Scale({ span, months }: { span: number; months: boolean }) {
  return (
    <div aria-hidden="true" className={cn(BAR_LINE, "bg-tint px-3 pb-2 pt-3 text-sm text-muted-foreground")}>
      {/* The site's own rule sets the figures in ticks in mono (docs/DESIGN_SYSTEM.md, Type). */}
      <span className="relative block h-5 font-mono tabular-nums" /* taste-skill-ignore */>
        <span className="absolute left-0">0</span>{" "}
        <span className="absolute left-1/2 -translate-x-1/2">{formatInt(span / 2)}</span>{" "}
        <span className="absolute right-0">{`${formatInt(span)} days`}</span>
      </span>{" "}
      <span className="text-right">{months ? "by month" : null}</span>
    </div>
  );
}

export function StepFigures({
  steps,
  scaleFrom,
  marks = [],
  legend = true,
  label = "Days by which half of the cases were done, step by step",
  allHref,
  placeNames,
  pages,
  className,
  when,
}: {
  /** The time frame the figures count, in words ("in the last 3 months"), when a reader picked one; else each step's own window. */
  when?: string;
  steps: readonly Figure[];
  /** The steps the shared scale is set from, when these rows are one part of a longer list. */
  scaleFrom?: readonly Figure[];
  /** The agency's figures for the same spans, drawn on the steps they measure. */
  marks?: readonly AgencyMark[];
  /** Why the median comes first, under the list: said once when several lists share one page. */
  legend?: boolean;
  /** What the list shows, for a screen reader. */
  label?: string;
  /** A link to every step from every source, when this is one page's part of it. */
  allHref?: string;
  /** Each consulate's name by its slug, for a figure that names the consulate most of its cases are at. */
  placeNames?: Readonly<Record<string, string>>;
  /** Pages of rows on a phone, every row kept in the page: the list's own id and what its rows are called. */
  pages?: { id: string; noun: string };
  className?: string;
}) {
  // Only a step with its median and middle half is drawn: one with too few cases has no bar to draw, and a page
  // that hands it here anyway (a consulate with a thin step) must still render (StepsByStage lists those apart).
  const drawn = steps.filter((s) => s.median !== null && s.p25 !== null && s.p75 !== null);
  if (drawn.length === 0) return null;
  const span = scaleOf((scaleFrom ?? drawn).filter((s) => s.median !== null), marks);
  const ids = new Set(drawn.map((s) => s.id));
  const shownMarks = marks.filter((m) => m.steps.some((id) => ids.has(id)));
  // A figure over several of these steps (USCIS's median counts premium and regular I-140s together) is drawn once,
  // over the rows: under each row it would read as that step's own.
  const shared = shownMarks.filter((m) => drawn.filter((s) => m.steps.includes(s.id)).length > 1);
  const placeName = (slug: string) => placeNames?.[slug] ?? postNameFromSlug(slug);
  return (
    <div className={className}>
      {/* Each row is its own tint on the page's ground, 2px apart: the ground between them parts the rows, as the
          figure row's frame does, with no rule drawn. */}
      <div className="grid gap-0.5">
        <Scale
          span={span}
          months={drawn.some((s) => s.months.filter((m) => m.median !== null).length >= 2)}
        />{" "}
        <ChartTips label={label}>
          {shared.length ? (
            <div className="mb-0.5 bg-tint px-3 pb-3 pt-1">
              {shared.map((m) => (
                <Fragment key={m.name}>
                  <MarkBar m={m} top={span} />{" "}
                  {m.note ? <p className="mt-1.5 text-sm leading-relaxed text-soft">{keepWhole(m.note)}</p> : null}
                </Fragment>
              ))}
            </div>
          ) : null}{" "}
          <ul id={pages?.id} aria-label={label} className="grid gap-0.5 scroll-mt-24">
            {drawn.map((s) => (
              <Fragment key={s.id}>
                {" "}
                <StepRow s={s} top={span} marks={shownMarks} shared={shared} placeName={placeName} when={when} />
              </Fragment>
            ))}
          </ul>
        </ChartTips>
      </div>{" "}
      {/* Said once for every row, on the first list. */}
      {legend ? (
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-soft">
          {`Each figure counts finished cases only, so someone still waiting may wait longer.${drawn.some((s) => averageWords(s)) ? ` ${WHY_MEDIAN}` : ""}`}
        </p>
      ) : null}{" "}
      {pages ? <ListPages listId={pages.id} total={drawn.length} phonePerPage={PHONE_STEPS} paramKey={pages.id} noun={pages.noun} /> : null}{" "}
      {allHref ? (
        <p className="mt-4 text-base">
          <IntentLink href={allHref} className="link inline-flex min-h-11 items-center font-bold">
            Every step, from every source
          </IntentLink>
        </p>
      ) : null}
    </div>
  );
}

/**
 * Steps with too few cases for a figure, as rows with a hatched bar. They stand in the open (`open`) when nothing
 * else is there to read. Otherwise they sit in a fold under the steps that have one, named by how many it holds.
 */
export function WaitingSteps({
  steps,
  agency = {},
  summary,
  open = false,
  shareHref,
}: {
  steps: readonly Figure[];
  agency?: Readonly<Record<string, string>>;
  /** The page's share form, offered on each step with too few reports. */
  shareHref?: string;
  /** The fold's line: what it holds. */
  summary: string;
  /** Rows in the open, no fold: the steps are all there is. */
  open?: boolean;
}): ReactNode {
  if (steps.length === 0) return null;
  const rows = (
    <ul aria-label="Steps with too few cases for a figure" className="grid gap-0.5">
      {steps.map((s) => (
        <Fragment key={s.id}>
          {" "}
          <WaitingRow s={s} agency={agency[s.id]} shareHref={shareHref} />
        </Fragment>
      ))}
    </ul>
  );
  if (open) return rows;
  return (
    <details className="group/more">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-base text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <CaretDownIcon className="size-3.5 shrink-0 fold-caret" weight="bold" aria-hidden="true" />{" "}
        <KeepWhole>{summary}</KeepWhole>
      </summary>{" "}
      {rows}
    </details>
  );
}

/**
 * Every step, stage by stage: a row for each step with a figure, all on one scale, and the steps that don't have
 * enough cases yet in a fold under them, each with its count, so a reader sees what's measured first and what's
 * coming when they ask.
 */
export function StepsByStage({
  steps,
  stages = STAGE_GROUPS,
  headingLevel = 3,
  marks,
  agency = {},
  shareHref,
}: {
  steps: readonly StepFigure[];
  /** The page's share form (its anchor), offered on each step with too few reports. */
  shareHref?: string;
  stages?: readonly { groups: readonly StepGroup[]; title: string }[];
  headingLevel?: 3 | 4;
  /** The other sources' figures for the same spans, drawn on the steps they measure. */
  marks?: readonly AgencyMark[];
  /** The agency's own line for a step with too few reports, by step id (agencyStepNotes): shown beneath it. */
  agency?: Readonly<Record<string, string>>;
}) {
  const H = headingLevel === 3 ? "h3" : "h4";
  // One scale for the whole page, so a PERM bar and an I-485 bar compare by eye.
  const measured = steps.filter((s) => s.median !== null);
  // Why the median comes first is said once, under the first stage that draws any.
  const keyed = stages.find((st) => stepsIn(measured, ...st.groups).length > 0)?.title;
  return (
    <div className="grid grid-cols-1 gap-8">
      {stages.map((st) => {
        const inStage = stepsIn(steps, ...st.groups);
        if (inStage.length === 0) return null;
        const shown = inStage.filter((s) => s.median !== null);
        const waiting = inStage.filter((s) => s.median === null);
        return (
          <section key={st.title} aria-label={st.title}>
            <H className="font-heading text-xl font-bold"><KeepWhole>{st.title}</KeepWhole></H>{" "}
            {shown.length ? <StepFigures steps={shown} scaleFrom={measured} marks={marks} legend={st.title === keyed} className="mt-3" /> : null}{" "}
            {waiting.length ? (
              <div className="mt-3">
                <WaitingSteps steps={waiting} agency={agency} shareHref={shareHref} summary={waitingLine(waiting.length, shown.length > 0)} />
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
