import { IntentLink } from "@/components/ui/intent-link";
import { CalendarCheckIcon, CheckCircleIcon, FileTextIcon, HourglassMediumIcon, TimerIcon } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";

import { Figure, FigureRow, type FigureTrend } from "@/components/data/FigureRow";
import { Spark, SplitBar, type SplitPart } from "@/components/data/FigureVisual";
import { lastFigure } from "@/components/board/perm/BoardParts";
import { sparkInk } from "@/lib/figureTrend";
import { formatInt } from "@/lib/format";
import { pwdTodayText, type PwdDayTally, type PwdTodaySoFar } from "@/lib/pwdToday";
import { closedLine, dayName } from "@/lib/todaySoFar";
import { monthDay } from "@convex/lib/months";

/**
 * The wage request board's strip of figures (/pwd-cases): where DOL is in the line, what it decided today so far with
 * the time of the read and the last whole day, what's still waiting, how long the requests it just decided waited,
 * and what DOL's published files hold. The PERM board's strip in shape (src/components/board/perm/BoardParts.tsx).
 * Server component.
 */

export interface PwdNowStripProps {
  /** Where DOL is: the filing day (our check) or month (DOL's table), with its picture and the words under it. */
  working: { value: string; note: ReactNode; split?: { parts: readonly SplitPart[]; label: string }; kind: "measured" | "official" } | null;
  /** Today's reading (src/lib/db/pwdToday.ts). */
  reading: PwdTodaySoFar | null;
  now: number;
  /** PERM wage requests still waiting, and their picture. */
  waiting: { n: number; note: string; trend?: FigureTrend; split?: { parts: readonly SplitPart[]; label: string } } | null;
  /** How long the requests DOL decided on its last working day waited: "about 4 months" and that day. */
  wait: { headline: string; on: string } | null;
  /** DOL's published files: the determinations they hold and the day they run through. */
  file: { rows: number; through: string | null } | null;
  /**
   * The step page's strip: the last whole day gets its own figure, set beside the same weekday a week before. Null
   * when that day isn't on record; left out, the last whole day stays a line under today's figure.
   */
  weekBefore?: PwdDayTally | null;
  /** The newest working days' decisions, oldest first, ending on the last whole day: its small line. */
  recent?: readonly { date: string; n: number }[];
}

const ICON = "text-primary-text";

export function PwdNowStrip({ working, reading, now, waiting, wait, file, weekBefore, recent }: PwdNowStripProps) {
  const ownLast = weekBefore !== undefined;
  const closed = reading ? closedLine(reading.day, reading.today?.counts.decided ?? 0, now) : null;
  const last =
    ownLast && reading?.last
      ? lastFigure(
          reading.last,
          weekBefore ?? null,
          { href: "#days", text: `${dayName(reading.last.day)}: ${formatInt(reading.last.counts.issued)} with a wage set` },
          closed,
        )
      : null;
  // On a day DOL is closed the last full day is the figure, and today gets none beside it.
  const text = reading && !(closed && last) ? pwdTodayText(reading, now) : null;
  const today = text && ownLast ? { ...text, last: null } : text;
  return (
    <FigureRow id="now" className="scroll-mt-24">
      {working ? (
        <Figure
          kind={working.kind}
          tone="lime"
          label="DOL is deciding requests filed on"
          // Ink on the lime card: the green icon the paper cards carry vanishes on lime in the dark theme.
          icon={<CalendarCheckIcon weight="bold" className="text-primary-foreground" />}
          value={working.value}
          visual={working.split ? <SplitBar parts={working.split.parts} label={working.split.label} /> : undefined}
          note={working.note}
        />
      ) : null}{" "}
      {today ? (
        <Figure
          kind="measured"
          label={today.label}
          icon={<CheckCircleIcon weight="bold" className={ICON} />}
          value={today.value}
          note={
            <>
              {today.note}
              {today.last ? (
                <>
                  {" "}
                  <IntentLink href="#days" className="link -my-3 inline-flex min-h-11 items-center">
                    {today.last}
                  </IntentLink>
                </>
              ) : null}
            </>
          }
        />
      ) : null}{" "}
      {last ? (
        <Figure
          kind="measured"
          label={last.label}
          icon={<CalendarCheckIcon weight="bold" className={ICON} />}
          value={last.value}
          visual={recent && recent.length > 1 ? <Spark values={recent.map((d) => d.n)} label="Decided each working day" tips={recent.map((d) => `${monthDay(d.date)}\n${formatInt(d.n)} decided`)} className={sparkInk(last.trend?.tone)} /> : undefined}
          trend={last.trend}
          note={last.note}
        />
      ) : null}{" "}
      {waiting ? (
        <Figure
          kind="measured"
          label="Still waiting"
          icon={<HourglassMediumIcon weight="bold" className={ICON} />}
          trend={waiting.trend}
          value={formatInt(waiting.n)}
          visual={waiting.split ? <SplitBar parts={waiting.split.parts} label={waiting.split.label} /> : undefined}
          note={waiting.note}
        />
      ) : null}{" "}
      {wait ? (
        <Figure
          kind="measured"
          label={`Requests decided ${monthDay(wait.on) ?? wait.on} waited`}
          icon={<TimerIcon weight="bold" className={ICON} />}
          value={wait.headline.replace(/^about /, "")}
          note={
            <IntentLink href="#wait" className="link -my-3 inline-flex min-h-11 items-center">
              How long wage requests take
            </IntentLink>
          }
        />
      ) : null}{" "}
      {file ? (
        <Figure
          kind="measured"
          label="Decided, with the wage set"
          icon={<FileTextIcon weight="bold" className={ICON} />}
          value={formatInt(file.rows)}
          note={file.through ? `In DOL's published files, through ${file.through}` : "In DOL's published files"}
        />
      ) : null}
    </FigureRow>
  );
}
