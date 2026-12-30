import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { WarningIcon } from "@phosphor-icons/react/ssr";

import { ChartTips } from "@/components/data/ChartTips";
import { PagedTable } from "@/components/ui/paged-table";
import { formatMonth, formatMonthShort } from "@/lib/dolFormat";
import type { VolumeAnomaly } from "@/lib/queueAhead";
import { cn } from "@/lib/utils";
import type { BacklogMonth } from "@/lib/backlogMonths";
import { formatInt, formatShareOf } from "@/lib/format";

import { StageBar } from "./StageBar";
import { groupByStage } from "./stages";
import { shareMark } from "@/components/ui/share-mark";
import { keepWhole } from "@/components/ui/keep-whole";
import { FoldCaret } from "@/components/data/Fold";

/**
 * The wall: every filing month still carrying undecided cases.
 *
 * THE BAR IS CASE COUNT, NOT SHARE DECIDED. A share would draw a small month
 * that is mostly pending visually ahead of a large month that has barely
 * started. The bars are drawn against one shared maximum, so length is case
 * count and the eye reads the backlog's real shape: a thin tail, then the
 * cliff at the work front. The percentage is still on the row, as a figure
 * rather than the picture, because it answers a second question.
 *
 * DOL'S OWN POSITION IS DRAWN ON THE SAME LIST. A rule sits at the filing
 * month DOL publishes as its analyst-review priority date, carrying DOL's
 * wording and its as-of stamp. The rule and its label share one coordinate,
 * because a label placed anywhere other than the line it names ends up
 * describing a different row.
 *
 * THE PASSED MONTHS COLLAPSE into one line and a table. Twenty-odd months
 * behind the work front hold well under one percent of the backlog between
 * them, too little for a bar to show. They are inside a `<details>`,
 * which is keyboard operable, needs no JavaScript, and keeps every month link
 * in the document for anything that walks it.
 *
 * A FULLY DECIDED MONTH STAYS ON THE LIST. Nine of them hold nothing at all,
 * and dropping them would tidy the disclosure at the cost of leaving
 * `/perm-queue/2023-08` with no inbound link from anywhere: a page that
 * exists, returns 200, sits in no index and is reachable from nothing. The
 * summary states the month count and the case count as two separate figures
 * so it never implies every month in there is carrying something.
 */

export interface BacklogWallProps {
  /** Oldest first. */
  months: readonly BacklogMonth[];
  /**
   * Another day's pending cases by filing month, drawn as an outline on each
   * row (the day picker: a past day's bars filled, today's lengths outlined).
   * The scale covers both, so the two lengths compare.
   */
  outline?: { label: string; pending: ReadonlyMap<string, number> };
  /** The month DOL publishes as its analyst-review position, or null. */
  frontierMonth: string | null;
  /** DOL's as-of date for that position, already formatted for reading. */
  frontierAsOf: string | null;
  /** The oldest month that is not substantially decided, from `findFront`. */
  frontMonth: string | null;
  /**
   * Months whose filing volume collapsed, from `findVolumeAnomalies`.
   *
   * DETECTED, NEVER HARDCODED. An earlier version of this took a literal map
   * naming October 2025, which is a claim about the future as well as the
   * past: the next collapse would render as an ordinary short bar and read as
   * a bug in the scan. `@/lib/queueAhead` already owns this detection and the
   * chart on the timeline calculator already consumes it.
   */
  anomalies?: readonly VolumeAnomaly[];
  /**
   * Anchor ids for the anomalies that have a sourced explanation on the page.
   *
   * Deliberately separate from detection. A month can be a measured cliff
   * with nothing published about why, and in that case it is still marked, so
   * the reader knows the number is real, but the marker leads nowhere rather
   * than to somebody else's explanation.
   */
  noteAnchors?: Readonly<Record<string, string>>;
}

export function BacklogWall({
  months,
  outline,
  frontierMonth,
  frontierAsOf,
  frontMonth,
  anomalies = [],
  noteAnchors,
}: BacklogWallProps) {
  if (months.length === 0) return null;

  const anomalyByMonth = new Map(anomalies.map((a) => [a.filingMonth, a]));

  // One shared maximum for every bar on the board. Taken over the months that
  // are actually drawn at full size, so the collapsed tail cannot flatten the
  // whole scale by contributing a maximum nobody sees.
  const wall = frontMonth ? months.filter((m) => m.month >= frontMonth) : [...months];
  const passed = frontMonth ? months.filter((m) => m.month < frontMonth) : [];
  const scale = Math.max(1, ...wall.map((m) => Math.max(m.pending, outline?.pending.get(m.month) ?? 0)));
  const passedPending = passed.reduce((n, m) => n + m.pending, 0);
  const offLine = (m: BacklogMonth) =>
    groupByStage(m.statuses).stages.reduce((n, s) => (s.stage === "analyst" ? n : n + s.count), 0);
  const passedOffLine = passed.reduce((n, m) => n + offLine(m), 0);

  return (
    <div>
      <Header />
      {outline ? (
        <p className="mt-2 flex items-center gap-2 text-sm text-soft">
          <span aria-hidden="true" className="inline-block h-3 w-8 border-2 border-dashed border-foreground" /> {keepWhole(outline.label)}
        </p>
      ) : null}

      {passed.length > 0 ? (
        <details id="earlier-months" className="group/fold mt-4 scroll-mt-24 bg-sage">
          <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 px-4 py-3 text-base font-bold marker:text-primary hover:text-primary">
            {`${passed.length} older ${passed.length === 1 ? "month" : "months"}: ${formatInt(passedPending)} ${passedPending === 1 ? "case" : "cases"}${
              passedPending > 0 ? `, mostly ${passedOffLine * 2 > passedPending ? "on hold or on appeal" : "still in line for review"}` : ""
            }`}{" "}
            <FoldCaret />
          </summary>
          {/* A table, not bars: beside the months DOL is working, a few dozen cases draw as nothing. */}
          <PagedTable
            label="Older filing months and the cases still pending"
            boxClassName="border-t-2 border-border px-4"
            tableClassName="w-full text-left text-sm tabular-nums"
            headClassName="border-b-2 border-border"
            noun="months"
            perPage={12}
            phonePerPage={12}
            columns={[
              { label: "Filed", className: "py-2 pr-2 font-bold", keys: passed.map((m) => m.month), date: true },
              { label: "Still pending", className: "py-2 pr-2 text-right font-bold", keys: passed.map((m) => m.pending), descending: true },
              { label: "Held or appealed", className: "py-2 pr-2 text-right font-bold", keys: passed.map((m) => offLine(m)), descending: true },
              ...(outline
                ? [{ label: keepWhole(outline.label), sortLabel: outline.label, className: "py-2 pr-2 text-right font-bold", keys: passed.map((m) => outline.pending.get(m.month) ?? 0), descending: true }]
                : []),
              { label: "Decided", className: "py-2 text-right font-bold", keys: passed.map((m) => (m.total > 0 ? m.decided / m.total : 0)), descending: true },
            ]}
            rows={passed.map((m) => {
                  const label = formatMonth(m.month) ?? m.month;
                  const anomaly = anomalyByMonth.get(m.month);
                  return (
                    <tr key={m.month} className="border-b border-border/40">
                      <th scope="row" className="py-0 pr-2 font-normal">
                        <span className="flex min-h-11 items-center gap-1">
                          {anomaly ? (
                            <AnomalyMark label={label} anomaly={anomaly} noteId={noteAnchors?.[m.month]} />
                          ) : null}{" "}
                          <IntentLink href={`/perm-queue/${m.month}`} className="wall-month inline-flex min-h-11 items-center text-soft hover:text-primary">
                            {formatMonthShort(m.month) ?? m.month}
                          </IntentLink>
                        </span>{" "}
                      </th>
                      <td className="pr-2 text-right font-bold">{formatInt(m.pending)}{" "}</td>
                      <td className="pr-2 text-right">{formatInt(offLine(m))}{" "}</td>
                      {outline ? <td className="pr-2 text-right">{formatInt(outline.pending.get(m.month) ?? 0)}{" "}</td> : null}
                      <td className="text-right text-muted-foreground">
                        {/* The short mark is drawn; a screen reader gets the words. */}
                        <span aria-hidden="true">{m.total > 0 ? shareMark(m.decided, m.total) : "0%"}</span>{" "}
                        <span className="sr-only">{m.total > 0 ? formatShareOf(m.decided, m.total) : "0%"}</span>{" "}
                      </td>
                    </tr>
                  );
                })}
          />{" "}
        </details>
      ) : null}

      <ChartTips label="Pending cases by filing month and stage" className="mt-4">
      <ol className="space-y-1">
        {wall.map((m, i) => {
          const previous = i > 0 ? wall[i - 1] : undefined;
          const crossesFrontier =
            frontierMonth !== null &&
            m.month >= frontierMonth &&
            (previous === undefined || previous.month < frontierMonth);
          return (
            <Fragment key={m.month}>
              {" "}
              {crossesFrontier ? (
                <FrontierRule month={frontierMonth} asOf={frontierAsOf} />
              ) : null}{" "}
              <MonthRow
                month={m}
                scale={scale}
                outline={outline ? { n: outline.pending.get(m.month) ?? 0, label: outline.label } : undefined}
                isFront={m.month === frontMonth}
                anomaly={anomalyByMonth.get(m.month)}
                noteId={noteAnchors?.[m.month]}
              />
            </Fragment>
          );
        })}
        {/* DOL's position can sit past every month we hold, which would be a
            genuine and newsworthy state rather than a bug. Drawn at the end so
            the rule never silently disappears. */}
        {frontierMonth !== null &&
        wall.length > 0 &&
        wall[wall.length - 1]!.month < frontierMonth ? (
          <FrontierRule month={frontierMonth} asOf={frontierAsOf} />
        ) : null}
      </ol>
      </ChartTips>
    </div>
  );
}

function Header() {
  return (
    // On a phone the columns are sized from what they hold (measured Nov 12 2026): a month's name about 60px, the
    // largest count 49px, the heading "Decided" 56px. The bar takes the rest, and the month rows share these columns.
    <div
      className="grid grid-cols-[4.5rem_1fr_3.25rem_3.75rem] items-end gap-1.5 border-b-2 border-border pb-2 [&>*]:min-w-0 sm:grid-cols-[7rem_1fr_5rem_4rem] sm:gap-3"
      aria-hidden="true"
    >
      <span className="text-sm font-bold text-soft">
        Filed
      </span>{" "}
      {/* "Still pending" everywhere, not "Still waiting". One vocabulary for
          one state: the queue tape legend, the month page heading and this
          column header all describe the same cases, and three wordings for one
          idea is drift a reader has to translate. */}
      {/* Under 340px the bar's column is a sliver and these words stacked a letter a line: the cell keeps its place
          and one line's height, and the words aren't drawn. The key under the chart still names the colours. */}
      <span className="text-sm font-bold text-soft max-[339px]:h-5 max-[339px]:overflow-hidden max-[339px]:opacity-0">
        Still pending
      </span>{" "}
      <span className="text-right text-sm font-bold text-soft">
        Cases
      </span>{" "}
      <span className="text-right text-sm font-bold text-soft">
        Decided
      </span>
    </div>
  );
}

function MonthRow({
  month,
  scale,
  outline,
  isFront,
  anomaly,
  noteId,
}: {
  month: BacklogMonth;
  scale: number;
  /** The other day's pending count for this month, outlined behind the bar, and that day's name. */
  outline?: { n: number; label: string };
  isFront: boolean;
  anomaly?: VolumeAnomaly;
  noteId?: string;
}) {
  const { stages } = groupByStage(month.statuses);
  // The long form is the accessible name and the short form is the visible
  // one. Rendering BOTH behind responsive utilities was the first shape of
  // this and it was wrong twice over: every extractor reads a hidden element,
  // so the rendered page served "Jun 2023June 2023" on 39 rows, and even
  // spaced it would have been the same month printed twice.
  const label = formatMonth(month.month) ?? month.month;
  const short = formatMonthShort(month.month) ?? month.month;
  // Never a clean 100% with cases still waiting, or 0% with some decided.
  const decided = month.total > 0 ? formatShareOf(month.decided, month.total) : "0%";

  return (
    <li
      // 44px minimum row height. The row's only control is the month link, and
      // at `text-sm` its box is 20px tall: with `space-y-1` between rows that
      // put 39 targets on a 24px pitch, which is the floor of WCAG 2.5.8 and
      // well under this project's own. The bar stays 20px; the ROW grew.
      className="grid min-h-11 grid-cols-[4.5rem_1fr_3.25rem_3.75rem] items-center gap-1.5 [&>*]:min-w-0 sm:grid-cols-[7rem_1fr_5rem_4rem] sm:gap-3"
      aria-label={`${label}: ${formatInt(month.pending)} of ${formatInt(month.total)} still waiting, ${decided} decided${outline ? `; ${formatInt(outline.n)} ${outline.label.toLowerCase()}` : ""}`}
    >
      <span className="flex min-h-11 items-center gap-1 truncate">
        {anomaly ? (
          <AnomalyMark label={label} anomaly={anomaly} noteId={noteId} />
        ) : null}{" "}
        <IntentLink
          href={`/perm-queue/${month.month}`}
          className={cn(
            "wall-month hover:text-primary",
            isFront ? "font-bold" : "text-soft",
          )}
        >
          {short}
        </IntentLink>
      </span>{" "}
      {outline === undefined ? (
        <StageBar stages={stages} scale={scale} tipHeading={`${label}, ${decided} decided`} />
      ) : (
        <span className="relative block">
          <StageBar stages={stages} scale={scale} tipHeading={`${label}, ${decided} decided`} />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 border-2 border-dashed border-foreground"
            style={{ width: `${Math.min(100, (outline.n / scale) * 100)}%` }}
          />
        </span>
      )}{" "}
      <span
        className={cn(
          "text-right text-sm tabular-nums",
          isFront ? "font-bold" : "text-soft",
        )}
      >
        {formatInt(month.pending)}
      </span>{" "}
      <span className="text-right text-sm tabular-nums text-muted-foreground">
        {month.total > 0 ? shareMark(month.decided, month.total) : "0%"}
      </span>
    </li>
  );
}

/**
 * DOL's published position, drawn across the list it describes.
 *
 * The label and the rule are one flex row, so they resolve to the same
 * vertical coordinate by construction rather than by two numbers that have to
 * be kept in step.
 *
 * IT WRAPS. As three `shrink-0` pieces on one unbreakable line, the badge
 * plus "as of September 22" is wider than a 390px phone and the whole page
 * scrolls sideways. So the date drops under the rule on a narrow screen, the
 * badge may wrap its own words, and the rule keeps a 2rem floor so it never
 * collapses to nothing.
 */
function FrontierRule({ month, asOf }: { month: string; asOf: string | null }) {
  const label = formatMonth(month) ?? month;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-1 pt-4">
      <span className="min-w-0 max-w-full border-2 border-primary bg-primary px-2 py-1 text-sm font-bold text-primary-foreground">
        DOL is working {label}
      </span>{" "}
      <span className="h-0 min-w-8 flex-1 border-t-4 border-primary" aria-hidden="true" />{" "}
      {asOf ? (
        <span className="ml-auto whitespace-nowrap font-mono text-sm text-muted-foreground">
          as of {asOf}
        </span>
      ) : null}
    </li>
  );
}

/**
 * Marks a month whose filing volume collapsed against both its neighbours.
 *
 * A short bar between two tall ones reads as a bug in the scan, so it is
 * always marked. Whether the mark is a LINK depends on whether the page
 * actually has something sourced to say: October 2025 does, and anything the
 * detector finds later gets the mark and an honest accessible description of
 * the measurement, with nothing claimed about why.
 */
function AnomalyMark({
  label,
  anomaly,
  noteId,
}: {
  label: string;
  anomaly: VolumeAnomaly;
  noteId?: string;
}) {
  const measured = `${label} holds ${formatInt(anomaly.total)} filings against a neighbouring average of ${formatInt(Math.round(anomaly.neighbourMean))}`;
  const icon = <WarningIcon className="h-4 w-4" weight="fill" aria-hidden="true" />;
  if (noteId) {
    return (
      <IntentLink
        href={`#${noteId}`}
        className="flex min-h-11 w-5 shrink-0 items-center justify-center text-data-warn-ink hover:text-primary"
        aria-label={`${measured}. Read why.`}
      >
        {icon}
      </IntentLink>
    );
  }
  return (
    <span
      className="flex min-h-11 w-5 shrink-0 items-center justify-center text-data-warn-ink"
      title={measured}
    >
      <span className="sr-only">{measured}.</span>
      {icon}
    </span>
  );
}
