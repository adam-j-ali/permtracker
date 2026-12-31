"use client";

/**
 * The admin page's Monitor tab: the newest daily operator report (convex/dailyReport.ts), the same one the morning
 * email carries, and two weeks of verdicts. What needs a person is open; a part that's fine is one line that opens.
 */

import { useState, type ReactNode } from "react";
import { useQuery } from "convex/react";
import { CheckIcon, CircleDashedIcon, WarningIcon, XIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import {
  type DailyReport,
  type ReportSection,
  type SectionStatus,
  STATUS_RANK,
  dayLabel,
  readReport,
} from "@convex/lib/dailyReportCompose";
import { FoldCaret } from "@/components/data/Fold";
import { Skeleton } from "@/components/ui/skeleton";
import { CARD_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";
import { ShortList } from "./ShortList";

const LOOK: Record<SectionStatus, { word: string; chip: string; Icon: typeof CheckIcon }> = {
  fail: { word: "Failing", chip: "bg-destructive text-destructive-foreground", Icon: XIcon },
  warn: { word: "Watch", chip: "bg-data-warn-ink text-background", Icon: WarningIcon },
  unknown: { word: "Unread", chip: "bg-muted text-foreground", Icon: CircleDashedIcon },
  off: { word: "Off", chip: "bg-muted text-foreground", Icon: CircleDashedIcon },
  ok: { word: "Fine", chip: "bg-data-good text-foreground dark:text-background", Icon: CheckIcon },
};

const asStatus = (s: string): SectionStatus => (s in STATUS_RANK ? (s as SectionStatus) : "unknown");

/** Lines of a part's detail shown before "N more". */
const SHOWN_LINES = 3;

/** How many times each value comes up, in the order they first do. */
function tally<T>(values: readonly T[]): [T, number][] {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts];
}

/** A part's detail, one fact a line, past `shown` one tap away. */
function Detail({ lines, shown = lines.length }: { lines: string[]; shown?: number }) {
  return lines.length > 0 ? <ShortList className="mt-2 space-y-1 text-sm [&>li]:[overflow-wrap:anywhere]" lines={lines} shown={shown} /> : null;
}

function Chip({ status, children }: { status: SectionStatus; children: ReactNode }) {
  const { chip, Icon } = LOOK[status];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 border-2 border-border px-2 py-0.5 text-sm font-bold", chip)}>
      <Icon aria-hidden="true" weight="bold" className="size-4" />
      {children}
    </span>
  );
}

type Day = {
  day: string;
  overall: string;
  failing: string[];
  red: { title: string; status: string; summary: string; lines: string[] }[];
};

/** Two weeks, oldest first, a square a day; a tapped one shows each part that was red and why. */
function Fortnight({ days }: { days: readonly Day[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const day = days.find((d) => d.day === picked);
  const often = tally(days.flatMap((d) => d.failing)).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return (
    <div className="mt-4">
      <ul aria-label="Each day's verdict, oldest first" className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1 sm:max-w-3xl">
        {[...days].reverse().map((d) => {
          const { word, chip, Icon } = LOOK[asStatus(d.overall)];
          const [weekday, , date] = dayLabel(d.day).split(" ");
          return (
            <li key={d.day}>
              <button
                type="button"
                aria-pressed={picked === d.day}
                aria-label={`${dayLabel(d.day)}: ${word}`}
                onClick={() => setPicked(picked === d.day ? null : d.day)}
                className={cn(
                  "flex w-full flex-col items-center gap-0.5 border-2 border-border py-1 text-sm leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  chip,
                  picked === d.day && "ring-2 ring-foreground ring-offset-2 ring-offset-card",
                )}
              >
                <span>{weekday}</span> <span className="font-bold tabular-nums">{date}</span> <Icon aria-hidden="true" weight="bold" className="size-4" />
              </button>
            </li>
          );
        })}
      </ul>{" "}
      <p aria-live="polite" className="mt-3 text-base">
        {day ? (
          <>
            <span className="font-bold">{`${dayLabel(day.day)}: `}</span>
            {day.red.map((s) => s.title).join(", ") || LOOK[asStatus(day.overall)].word}
          </>
        ) : often.length > 0 ? (
          <>
            <span className="font-bold">Failed most often: </span>
            {often.map(([name, n]) => `${name}, ${n} of ${days.length} days`).join("; ")}
          </>
        ) : null}
      </p>{" "}
      {day && day.red.length > 0 ? (
        <ul className="mt-3 grid grid-cols-1 gap-3 [&>*]:min-w-0">
          {day.red.map((s) => (
            <NeedsALook key={`${day.day} ${s.title}`} s={{ ...s, key: s.title, status: asStatus(s.status) }} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function NeedsALook({ s }: { s: ReportSection }) {
  return (
    <li className="border-2 border-border bg-card p-4 sm:p-5 shadow-hard-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Chip status={s.status}>{LOOK[s.status].word}</Chip> <h3 className="font-heading text-lg font-bold">{s.title}</h3>
      </div>{" "}
      <p className="mt-2 text-base [overflow-wrap:anywhere]">{s.summary}</p>{" "}
      <Detail lines={s.lines} shown={SHOWN_LINES} />
    </li>
  );
}

function FinePart({ s }: { s: ReportSection }) {
  return (
    <li>
      <details className="group/fold">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="block font-bold">{s.title}</span>{" "}
            <span className="block truncate text-sm text-muted-foreground group-open/fold:hidden">{s.summary}</span>
          </span>{" "}
          {s.status === "ok" ? null : <Chip status={s.status}>{LOOK[s.status].word}</Chip>} <FoldCaret />
        </summary>{" "}
        <div className="px-4 pb-4">
          <p className="text-base [overflow-wrap:anywhere]">{s.summary}</p>{" "}
          <Detail lines={s.lines} />
        </div>
      </details>
    </li>
  );
}

export function MonitorPanel() {
  const data = useQuery(api.dailyReport.latest);
  if (data === undefined) return <Skeleton className="h-96" />;
  const report: DailyReport | null = readReport(data.report);
  if (!report) {
    return (
      <section className="border-2 border-border bg-card p-5 sm:p-6 shadow-hard">
        <h2 className={CARD_TITLE}>Daily monitor</h2>{" "}
        <p className="mt-2 text-base text-muted-foreground">
          No report yet. The first one arrives the morning after the daily-monitor workflow is live, around 7:30 AM
          Eastern.
        </p>
      </section>
    );
  }
  const sections = [...report.sections].sort((a, b) => STATUS_RANK[b.status] - STATUS_RANK[a.status]);
  const look = sections.filter((s) => STATUS_RANK[s.status] > STATUS_RANK.off);
  const fine = sections.filter((s) => STATUS_RANK[s.status] <= STATUS_RANK.off);

  return (
    <div className="space-y-6">
      <section aria-labelledby="monitor-h" className="border-2 border-border bg-card p-5 sm:p-6 shadow-hard">
        <h2 id="monitor-h" className={CARD_TITLE}>
          {`Daily report, ${dayLabel(report.day)}`}
        </h2>{" "}
        <p className="mt-3 flex flex-wrap gap-2">
          {tally(sections.map((s) => s.status)).map(([status, n]) => (
            <Chip key={status} status={status}>
              {`${n} ${LOOK[status].word.toLowerCase()}`}
            </Chip>
          ))}
        </p>{" "}
        <Fortnight days={data.history} />
      </section>{" "}
      {look.length > 0 ? (
        <ul className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          {look.map((s) => (
            <NeedsALook key={s.key} s={s} />
          ))}
        </ul>
      ) : null}{" "}
      {fine.length > 0 ? (
        <section aria-labelledby="monitor-fine-h" className="border-2 border-border bg-card shadow-hard-sm">
          <h2 id="monitor-fine-h" className={cn(CARD_TITLE, "border-b-2 border-border p-4")}>
            Everything else
          </h2>{" "}
          <ul className="divide-y divide-border">
            {fine.map((s) => (
              <FinePart key={s.key} s={s} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
