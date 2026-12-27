import { Fragment, type ReactNode } from "react";

import { ArticleFigure, TINT_ICON } from "@/components/content/ArticleFigure";
import { keepWhole } from "@/components/ui/keep-whole";
import { shortDay } from "@/lib/filingsByDay";
import { CASE_STATUS_MARK, type CaseStatusTint } from "@/lib/statusTone";
import { dayNumber } from "@/lib/time";
import { cn } from "@/lib/utils";

export interface DateRow {
  label: string;
  /** "YYYY-MM-DD". A step of one day has no `until`. */
  on: string;
  until?: string;
  note?: ReactNode;
  tint: CaseStatusTint;
}

/** Steps on their own dates, a row each on one scale, with the days the rule draws its lines at running through them all. */
export function DateRows({ from, to, lines, rows, title, note }: { /** The scale's first and last day. */ from: string; to: string; lines: readonly { on: string; label: string }[]; rows: readonly DateRow[]; title?: string; note?: ReactNode }) {
  const start = dayNumber(from);
  const span = dayNumber(to) - start;
  if (!(span > 0)) return null;
  const at = (day: string) => ((dayNumber(day) - start) / span) * 100;
  const oneYear = from.slice(0, 4) === to.slice(0, 4);
  const say = (day: string) => (oneYear ? shortDay(day) : `${shortDay(day)}, ${day.slice(0, 4)}`);
  const marks = lines.map((l) => <span key={l.on} className="absolute inset-y-0 w-0 -translate-x-1/2 border-l-2 border-dashed border-foreground" style={{ left: `${at(l.on)}%` }} />);
  return (
    <ArticleFigure title={title} note={note} boxed>
      <ul aria-label="The lines" className="mb-4 space-y-1 text-sm">
        {lines.map((l) => (
          <li key={l.on} className="flex items-start gap-2">
            <span aria-hidden="true" className="mt-0.5 h-4 w-0 shrink-0 border-l-2 border-dashed border-foreground" />{" "}
            <span>
              <b className="font-semibold">{say(l.on)}</b> {keepWhole(l.label)}
            </span>{" "}
          </li>
        ))}
      </ul>{" "}
      <ol className="divide-y divide-border border-t border-border">
        {rows.map((r) => {
          const left = at(r.on);
          const Mark = TINT_ICON[r.tint];
          return (
            <Fragment key={r.label}>
              <li className="py-3 last:pb-0">
                <p className="flex items-start gap-1.5 text-base font-bold leading-snug">
                  <Mark aria-hidden="true" weight="bold" className="mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0">{keepWhole(r.label)}</span>
                </p>{" "}
                <p className="text-sm tabular-nums text-soft">
                  {say(r.on)}
                  {r.until ? ` to ${say(r.until)}` : null}
                </p>{" "}
                <div aria-hidden="true" className="relative my-1.5 h-7">
                  <span className="absolute inset-x-0 top-1/2 border-t border-input" />
                  {/* One day is a square on its date, as the rule's lines are, and stays inside the scale at either end. */}
                  <span
                    className={cn("absolute top-1.5 h-4 min-w-4 border-2 border-foreground", !r.until && "-translate-x-1/2", CASE_STATUS_MARK[r.tint])}
                    style={r.until ? { left: `min(${left}%, calc(100% - 1rem))`, width: `${at(r.until) - left}%` } : { left: `clamp(0.5rem, ${left}%, calc(100% - 0.5rem))` }}
                  />
                  {marks}
                </div>{" "}
                {r.note ? <p className="text-sm leading-snug text-soft">{keepWhole(r.note)}</p> : null}
              </li>{" "}
            </Fragment>
          );
        })}
      </ol>
    </ArticleFigure>
  );
}
