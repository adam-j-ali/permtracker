import type { CSSProperties } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { stageFill } from "@/components/data/ExpectedSign";
import { roadStepLook } from "@/components/status/stage-visuals";
import { cn } from "@/lib/utils";
import { likelyLabel, spanLabel, waitedInBar, windowPicture, windowWords, type StepWindow } from "@/lib/greenCard/window";
import { whenWords } from "@/lib/greenCard/whenWords";
import { expectedStage } from "@convex/lib/expectedStage";
import { shortDate } from "@convex/lib/months";

/** The narrowest a likely window is drawn, in percent of the bar: one day still shows, inside the bar's end. */
const LEAST_BAND = 1;

/**
 * The step a case is at, against today (src/lib/greenCard/window.ts): the days waited in the step's own colour, the
 * likely window shaded by how near it is (stageFill), its likeliest day as an ink tick, and today as the lime line with a
 * black edge, so it reads on any of them (lime marks now). A window that's over keeps its own shade, and the days since are the warning colour.
 * The whole bar is one image to a screen reader, read as a sentence; the dates under it are the bar's two ends.
 * Others' days (`othersDid`) have no late colour: being past them is no fault.
 * The time gone says how long it's been wherever it has the room; on a squeezed bar it isn't to scale.
 */
export function WindowBar({ w, today, className }: { w: StepWindow; today: string; className?: string }) {
  const pic = windowPicture(w, today);
  if (!pic) return null;
  const day = (d: string) => shortDate(d) ?? d;
  // The window's own ends are months where the window is by month; the bar's other ends are days.
  const end = (d: string) => (d === w.from || d === w.to ? whenWords(w, d, day) : day(d));
  // "Today" near an end of the bar hangs inward, so it never runs off the card on a phone. A longer label is moved left
  // by its own share of the bar's width that it stands at, which keeps it inside wherever its day is.
  const anchor = (at: number) => (at < 18 ? "translate-x-0" : at > 82 ? "-translate-x-full" : "-translate-x-1/2");
  const words = windowWords(w, pic, today);
  const over = pic.where === "past";
  // With no likeliest day the shaded span is named itself.
  const mid = (pic.from + pic.to) / 2;
  // The bar's ends, each only when the line above hasn't just printed that day.
  const said = pic.likely !== null ? [w.likely] : [w.from, w.to];
  const started = w.started && w.started === pic.first;
  const first = started ? `${w.startedAs ?? "Filed"} ${day(pic.first)}` : said.includes(pic.first) ? "" : end(pic.first);
  const last = said.includes(pic.last) ? "" : w.othersDid && pic.last === w.to ? `3 in 4 by ${day(pic.last)}` : end(pic.last);
  const waited = waitedInBar(w, pic, today);
  const { fill, onFill } = roadStepLook(w.step);
  return (
    <ChartTips label={w.othersDid ? "How soon others were done" : "When this step is likely to end"} className={cn("@container", className)}>
    <div role="img" aria-label={words} data-tip={words.replace(/\. /g, ".\n")}>
      <div aria-hidden="true">
        <div className="relative h-6 text-sm font-semibold">
          <span className={cn("absolute bottom-0 whitespace-nowrap", anchor(pic.today))} style={{ left: `${pic.today}%` }}>
            {w.markedAs ?? "Today"}
          </span>
        </div>{" "}
        <div className={cn("relative mt-1 border-2 border-foreground bg-background", waited ? "h-6" : "h-4")}>
          {/* Since the step started: the time already waited, in the step's own colour. */}
          <span className={cn("absolute inset-y-0", fill)} style={{ left: `${pic.start}%`, width: `${Math.max(0, pic.today - pic.start)}%` }} />
          {over && !w.othersDid ? <span className="absolute inset-y-0" style={{ background: stageFill("late"), left: `${pic.to}%`, width: `${Math.max(0, pic.today - pic.to)}%` }} /> : null}
          {/* The likely window, its edges near-black in both themes: 3:1 against any step's colour and its own shade. */}
          <span
            className="absolute inset-y-0 border-x-2 border-primary-foreground"
            style={{ background: stageFill(over ? null : expectedStage(w, today)), left: `${Math.min(pic.from, 100 - LEAST_BAND)}%`, width: `${Math.max(LEAST_BAND, pic.to - pic.from)}%` }}
          />
          {waited ? (
            <span
              className={cn("absolute inset-y-0 left-0 hidden items-center justify-center overflow-hidden whitespace-nowrap text-sm font-semibold @md:flex", onFill)}
              style={{ width: `${pic.today}%` }}
            >
              {waited}
            </span>
          ) : null}
          {pic.likely !== null ? (
            <span className="absolute -inset-y-1 w-[3px] -translate-x-1/2 bg-foreground" style={{ left: `${pic.likely}%` }} />
          ) : null}
          <span className="absolute -inset-y-2 w-1 -translate-x-1/2 bg-primary ring-2 ring-primary-foreground" style={{ left: `${pic.today}%` }} />
        </div>{" "}
        <div className="relative mt-1 min-h-6 text-sm text-muted-foreground">
          {pic.likely !== null ? (
            <span
              className="absolute top-0 whitespace-nowrap font-mono text-foreground"
              style={{ left: `${pic.likely}%`, transform: `translateX(-${pic.likely}%)` }}
            >
              {likelyLabel(w.likely!, today, w.othersDid, w.byMonth)}
            </span>
          ) : (
            // Two days with two years are the longest label: on a phone's card it wraps under the bar's start instead.
            <span
              className="block font-mono text-foreground @[21rem]:absolute @[21rem]:left-(--mid) @[21rem]:top-0 @[21rem]:-translate-x-(--mid) @[21rem]:whitespace-nowrap"
              style={{ "--mid": `${mid}%` } as CSSProperties}
            >
              {spanLabel(w, today)}
            </span>
          )}
        </div>{" "}
        {first || last ? (
          <div className="flex justify-between gap-x-3 font-mono text-sm text-muted-foreground">
            <span>{first}</span> <span className="text-right">{last}</span>
          </div>
        ) : null}
      </div>
    </div>
    </ChartTips>
  );
}
