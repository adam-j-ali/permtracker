import { ArrowRightIcon } from "@phosphor-icons/react/ssr";
import { Fragment, type ReactNode } from "react";

import { ArticleFigure } from "@/components/content/ArticleFigure";
import { keepWhole } from "@/components/ui/keep-whole";
import { CASE_STATUS_MARK, type CaseStatusTint } from "@/lib/statusTone";
import { cn } from "@/lib/utils";

export interface DaySpan {
  /** Where the span ends, counted from the start in the line's own unit. The next one begins there. */
  to: number;
  /** What's printed under its end: "Day 180", "Oct 12". */
  tick?: string;
  /** Which days it is, in words: "The first 180 days". */
  when: string;
  /** What's true in it. */
  what: ReactNode;
  tint: CaseStatusTint;
}

/** A label near an end of the line hangs inward, so it never runs off a phone. */
const EDGE = 12;
const anchor = (at: number) => (at < EDGE ? "translate-x-0" : at > 100 - EDGE ? "-translate-x-full" : "-translate-x-1/2");

/** Narrower than this share of the line, a span has no room for its number; its colour and its row still say which it is. */
const NUMBER_ROOM = 7;

/** An open end narrower than this share keeps its number and leaves the arrow out. */
const ARROW_ROOM = 25;

/**
 * Days counted from one event, drawn to scale: a bar cut where the rule changes, the days under each cut, and what's
 * true in each stretch beside its number. `open` runs the last stretch on with no end.
 */
export function DayLine({ start, spans, open = false, title, note }: { /** The event the days count from, printed over the line's start. */ start: string; spans: readonly DaySpan[]; open?: boolean; title?: string; note?: ReactNode }) {
  const end = spans.at(-1)?.to ?? 0;
  if (end <= 0) return null;
  const share = (n: number) => (n / end) * 100;
  const from = (i: number) => (i === 0 ? 0 : spans[i - 1]!.to);
  return (
    <ArticleFigure title={title} note={note} boxed>
      <p className="mb-1.5 text-sm font-semibold">{keepWhole(start)}</p>{" "}
      <div aria-hidden="true">
        <div className={cn("flex h-12 border-2 border-foreground", open && "border-r-0")}>
          {spans.map((s, i) => {
            const width = share(s.to) - share(from(i));
            const runsOn = open && i === spans.length - 1;
            return (
              <span
                key={s.when}
                className={cn(
                  "relative grid h-full place-items-center border-foreground font-heading text-base font-bold",
                  s.tint === "flat" ? "text-foreground" : "text-black",
                  CASE_STATUS_MARK[s.tint],
                  i > 0 && "border-l-2",
                )}
                style={{ width: `${width}%` }}
              >
                {width >= NUMBER_ROOM ? i + 1 : null}
                {runsOn && width >= ARROW_ROOM ? <ArrowRightIcon weight="bold" className="absolute right-1.5 size-5" /> : null}
              </span>
            );
          })}
        </div>
        <div className="relative mt-1 h-6 text-sm tabular-nums text-soft">
          {spans.map((s, i) =>
            s.tick && !(open && i === spans.length - 1) ? (
              <Fragment key={s.when}>
                <span className={cn("absolute whitespace-nowrap font-semibold text-foreground", anchor(share(s.to)))} style={{ left: `${share(s.to)}%` }}>
                  {s.tick}
                </span>{" "}
              </Fragment>
            ) : null,
          )}
        </div>
      </div>{" "}
      <ol className="mt-4 space-y-3">
        {spans.map((s, i) => (
          <li key={s.when} className="flex items-start gap-3">
            <span aria-hidden="true" className={cn("grid size-7 shrink-0 place-items-center border-2 border-foreground font-heading text-sm font-bold", s.tint === "flat" ? "text-foreground" : "text-black", CASE_STATUS_MARK[s.tint])}>
              {i + 1}
            </span>{" "}
            <span className="min-w-0 text-base leading-snug">
              <b className="font-bold">{keepWhole(s.when)}</b> <span className="block text-soft">{keepWhole(s.what)}</span>
            </span>{" "}
          </li>
        ))}
      </ol>
    </ArticleFigure>
  );
}
