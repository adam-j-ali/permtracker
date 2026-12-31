import { IntentLink } from "@/components/ui/intent-link";
import {
  CalendarCheckIcon,
  CalendarPlusIcon,
  CheckCircleIcon,
  FileTextIcon,
  HourglassMediumIcon,
  ListChecksIcon,
  TimerIcon,
} from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";

import { Figure, FigureRow, type FigureTrend } from "@/components/data/FigureRow";
import { Spark, SplitBar, type SplitPart } from "@/components/data/FigureVisual";
import { sparkInk } from "@/lib/figureTrend";
import { formatInt } from "@/lib/format";
import { seasonalReadingText, type SeasonalReading } from "@/lib/seasonalBoard";
import { monthDay } from "@convex/lib/months";

/**
 * The seasonal and CNMI work board's strip of figures (/seasonal-cases), for the program picked: where DOL is in the
 * wage request line (H-2B and CW-1 have one), what it decided on its newest working day with the time of the read and
 * the working day before it, what's still waiting, how long the newest decisions waited, last month's filings against
 * the same month a year earlier, and what DOL's published files hold. The other boards' strip in shape
 * (src/components/board/lca/BoardParts.tsx). Server component.
 */

export interface SeasonalNowStripProps {
  /** Where DOL is in a wage request line: the label names the line, the value the filing day. */
  working: { label: string; value: string; note: ReactNode; split?: { parts: readonly SplitPart[]; label: string } } | null;
  /** The newest working day's reading (src/lib/seasonalBoard.ts). */
  reading: SeasonalReading | null;
  /** Filings still waiting, and their picture. */
  waiting: { n: number; note: string; split?: { parts: readonly SplitPart[]; label: string } } | null;
  /** Everything our check holds that DOL has decided, and since when. */
  decided: { n: number; note: string } | null;
  /** How long the newest day's decisions of one kind waited: calendar days, the day, and what they were. */
  wait: { days: number; on: string; what: string } | null;
  /** The last whole month's filings against the same month a year earlier (filedLastMonth). */
  filed: { label: string; value: string; spark: readonly number[]; sparkTips: readonly string[]; trend?: FigureTrend; note: string } | null;
  /** DOL's published files: the decided applications they hold and the day they run through. */
  file: { rows: number; through: string | null } | null;
  /** The working days up to the reading's, oldest first: the reading's figure drawn against them. */
  run?: readonly { date: string; total: number }[];
}

const ICON = "text-primary-text";

export function SeasonalNowStrip({ working, reading, waiting, decided, wait, filed, file, run = [] }: SeasonalNowStripProps) {
  const read = reading ? seasonalReadingText(reading) : null;
  return (
    <FigureRow id="now" className="scroll-mt-24">
      {working ? (
        <Figure
          kind="measured"
          tone="lime"
          label={working.label}
          // Ink on the lime card: the green icon the paper cards carry vanishes on lime in the dark theme.
          icon={<CalendarCheckIcon weight="bold" className="text-primary-foreground" />}
          value={working.value}
          visual={working.split ? <SplitBar parts={working.split.parts} label={working.split.label} /> : undefined}
          note={working.note}
        />
      ) : null}{" "}
      {read ? (
        <Figure
          kind="measured"
          label={read.label}
          icon={<CheckCircleIcon weight="bold" className={ICON} />}
          value={read.value}
          visual={
            run.length > 1 ? (
              <Spark
                values={run.map((d) => d.total)}
                label="Decided on each of the last working days"
                className={sparkInk()}
                tips={run.map((d) => `${monthDay(d.date) ?? d.date}\n${formatInt(d.total)} decided`)}
              />
            ) : undefined
          }
          note={
            <>
              {read.note}
              {read.before ? (
                <>
                  {" "}
                  <IntentLink href="#days" className="link -my-3 inline-flex min-h-11 items-center">
                    {read.before}
                  </IntentLink>
                </>
              ) : null}
            </>
          }
        />
      ) : null}{" "}
      {waiting ? (
        <Figure
          kind="measured"
          label="Waiting at DOL now"
          icon={<HourglassMediumIcon weight="bold" className={ICON} />}
          value={formatInt(waiting.n)}
          visual={waiting.split ? <SplitBar parts={waiting.split.parts} label={waiting.split.label} /> : undefined}
          note={waiting.note}
        />
      ) : null}{" "}
      {decided ? (
        <Figure
          kind="measured"
          label="Decided"
          icon={<ListChecksIcon weight="bold" className={ICON} />}
          value={formatInt(decided.n)}
          note={decided.note}
        />
      ) : null}{" "}
      {wait ? (
        <Figure
          kind="measured"
          label={wait.what}
          icon={<TimerIcon weight="bold" className={ICON} />}
          value={`${formatInt(wait.days)} ${wait.days === 1 ? "day" : "days"}`}
          note={
            <IntentLink href="#wait" className="link -my-3 inline-flex min-h-11 items-center">
              How long these take
            </IntentLink>
          }
        />
      ) : null}{" "}
      {filed ? (
        <Figure
          kind="measured"
          label={filed.label}
          icon={<CalendarPlusIcon weight="bold" className={ICON} />}
          value={filed.value}
          trend={filed.trend}
          visual={filed.spark.length > 1 ? <Spark values={filed.spark} label="Filed each month" tips={filed.sparkTips} className={sparkInk(filed.trend?.tone)} /> : undefined}
          note={filed.note}
        />
      ) : null}{" "}
      {file ? (
        <Figure
          kind="measured"
          label="Decided, in DOL's files"
          icon={<FileTextIcon weight="bold" className={ICON} />}
          value={formatInt(file.rows)}
          note={file.through ? `With the wage and the workers, through ${file.through}` : "With the wage and the workers"}
        />
      ) : null}
    </FigureRow>
  );
}
