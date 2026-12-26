"use client";

import type { ReactNode } from "react";
import { CheckIcon, XIcon } from "@phosphor-icons/react";

import { daysBetween } from "@convex/lib/time";
import { stepAt } from "@convex/lib/road/caseRoadView";
import { CaseActions } from "@/components/cases/CaseActions";
import { BoldPicture, pictureGround } from "@/components/ui/bold-picture";
import { KeepWhole } from "@/components/ui/keep-whole";
import { stepPicture } from "@/lib/dayPictures";
import { cn } from "@/lib/utils";

export type LaneState = "done" | "now" | "ahead" | "stopped";
export interface JourneyLane {
  key: string;
  title: string;
  /** The title is the name the person gave the road: theirs, so it's masked when the screen-sharing mask is on. */
  named?: boolean;
  /** `ended`: the step's last date once it's done or stopped (caseRoadView), so a stopped step's days stop with it. */
  steps: { key: string; name: string; state: LaneState; started: string | null; ended?: string | null }[];
  /** What comes next inside the step the road is at, when that's sooner than the step after it (an asylum interview). */
  next?: string | null;
  /** When: the day to act by, or when the step is likely decided (LaneWhen). Nothing where the page says it elsewhere. */
  when?: ReactNode;
}

const WORD: Record<LaneState, string> = { done: "done", now: "where you are", ahead: "ahead", stopped: "stopped here" };

/**
 * The top of the waiting side's home: every road the person is on (their green card, their H-1B, a green card case of
 * its own), one lane each, read at a glance. Done stations are green, the person's own is lime and marked, a stop is
 * red. Each lane opens on a picture of the step it's at with the days there beside it, then the road, then what's next
 * and the buttons that open the case and change its dates. The details sit in each road's section below.
 */
export function JourneyMap({ lanes, today }: { lanes: JourneyLane[]; today: string }): ReactNode {
  if (lanes.length === 0) return null;
  return (
    <section aria-label="Where you are on each road" className="grid grid-cols-1 gap-5 [&>*]:min-w-0">
      {lanes.map((lane, i) => (
        <Lane key={lane.key} lane={lane} today={today} first={i === 0} alone={lanes.length === 1} />
      ))}
    </section>
  );
}

/**
 * A road as a row of stations, the one drawing of where a person is wherever a road is read at a glance (the journey
 * map's lanes, the waiting side's cases): done stations green with a tick, the person's own lime and flagged "You're
 * here", a stop red, the rest open and numbered. On a phone only the flagged station keeps its name; `names={false}`
 * leaves every name to the screen reader, for a smaller card. Someone else's road (`mine={false}`, a spouse's or a
 * child's) marks its station in the waiting yellow, unflagged: lime and "You're here" are the reader's own.
 */
export function RoadStations({
  steps,
  label,
  className,
  names = true,
  mine = true,
}: {
  steps: readonly { key: string; name: string; state: LaneState }[];
  label: string;
  className?: string;
  names?: boolean;
  mine?: boolean;
}): ReactNode {
  return (
    <ol aria-label={label} className={cn("flex items-start", mine ? "pt-9" : "pt-2", className)}>
      {steps.map((s, i) => {
        const before = i > 0 ? steps[i - 1]! : null;
        // Several steps can be under way at once (an I-140 filed with the I-485): each is lime, the one the road is at
        // (stepAt) flagged.
        const here = s.state === "now" && i === atIndex(steps);
        const flagged = here && mine;
        return (
          <li
            key={s.key}
            aria-current={here ? "step" : undefined}
            className="relative flex min-w-0 flex-1 flex-col items-center text-center"
          >
            {" "}
            {flagged ? (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute -top-9 whitespace-nowrap border-2 border-foreground bg-primary px-2 py-0.5 text-sm font-bold text-primary-foreground",
                  // Over its square. At either end it holds to the card's edge only where the station is narrower than it is.
                  i === 0 ? "left-[max(0px,calc(50%_-_3rem))]" : i === steps.length - 1 ? "right-[max(0px,calc(50%_-_3rem))]" : "left-1/2 -translate-x-1/2",
                )}
              >
                You&apos;re here
              </span>
            ) : null}{" "}
            {before ? (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute right-1/2 top-[17px] h-1 w-full",
                  before.state === "done" ? "bg-[var(--chart-green)]" : "bg-foreground/15",
                )}
              />
            ) : null}{" "}
            <span
              aria-hidden="true"
              className={cn(
                "relative z-[1] flex size-9 items-center justify-center border-2 border-foreground font-mono text-sm font-bold",
                s.state === "done" && "bg-[var(--chart-green)] text-[#141414]",
                s.state === "now" && (mine ? "bg-primary text-primary-foreground" : "bg-[var(--chart-yellow)] text-[#141414]"),
                s.state === "now" && "shadow-[3px_3px_0_var(--foreground)]",
                s.state === "stopped" && "bg-data-bad text-white",
                s.state === "ahead" && "bg-card text-muted-foreground",
              )}
            >
              {s.state === "done" ? <CheckIcon weight="bold" className="size-4" /> : s.state === "stopped" ? <XIcon weight="bold" className="size-4" /> : i + 1}
            </span>{" "}
            <span
              className={cn(
                "mt-2 px-0.5 text-sm leading-tight",
                !names
                  ? "sr-only"
                  : here || s.state === "stopped"
                    ? "font-bold text-foreground"
                    : s.state === "now"
                      ? "font-bold text-foreground max-sm:sr-only"
                      : "hidden text-muted-foreground sm:block",
              )}
            >
              <KeepWhole>{s.name}</KeepWhole>
            </span>{" "}
            <span className="sr-only">{`, ${s.state === "now" && !mine ? "where it is now" : WORD[s.state]}`}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Where a road is: the step a denial stopped it at, else the step it's at (stepAt: the furthest of several under way). */
function atIndex(steps: readonly { key: string; state: LaneState }[]): number {
  const stopped = steps.findIndex((s) => s.state === "stopped");
  if (stopped >= 0) return stopped;
  const keyed = steps.map((s) => ({ id: s.key, state: s.state }));
  const at = stepAt(keyed);
  return at ? keyed.indexOf(at) : -1;
}

function Lane({ lane, today, first, alone }: { lane: JourneyLane; today: string; first: boolean; alone: boolean }) {
  const at = atIndex(lane.steps);
  const here = at >= 0 ? lane.steps[at]! : null;
  const done = lane.steps.filter((s) => s.state === "done").length;
  const nextName = here?.state === "now" ? (lane.next ?? lane.steps.slice(at + 1).find((s) => s.state === "ahead")?.name ?? null) : null;
  // A stopped step's days stop on its last date (the denial); a step under way counts to today.
  const until = here?.state === "stopped" && here.ended ? here.ended : today;
  const days = here?.started && here.started <= until ? daysBetween(here.started, until) : null;
  const finished = done === lane.steps.length;
  // A finished road's figure: its days from the first step's start to the last step's end.
  const firstDay = lane.steps.find((s) => s.started)?.started ?? null;
  const lastStep = lane.steps.at(-1);
  const lastDay = lastStep ? (lastStep.ended ?? lastStep.started) : null;
  const span = finished && firstDay && lastDay && lastDay > firstDay ? daysBetween(firstDay, lastDay) : null;
  const figure =
    days !== null && here
      ? { n: days, words: `${days === 1 ? "day" : "days"} at ${here.name}` }
      : span !== null
        ? { n: span, words: "days, start to finish" }
        : null;
  // A person's only road opens the page, so it carries the picture of the step it's at. Several roads are a list: none do.
  const picture = !alone ? null : finished ? "certificate" : here ? stepPicture(here) : "signpost";
  return (
    <article
      aria-labelledby={`lane-${lane.key}`}
      className={cn(
        "object object-mine grid lg:grid-rows-[auto_1fr]",
        picture
          ? "grid-cols-[6.5rem_minmax(0,1fr)] [grid-template-areas:'pic_head'_'road_road'_'side_side'] max-[359px]:grid-cols-[4.5rem_minmax(0,1fr)] sm:grid-cols-[10rem_minmax(0,1fr)] sm:[grid-template-areas:'pic_head'_'pic_road'_'side_side'] lg:grid-cols-[11rem_minmax(0,1fr)_auto] lg:[grid-template-areas:'pic_head_side'_'pic_road_side']"
          : "grid-cols-[minmax(0,1fr)] [grid-template-areas:'head'_'road'_'side'] lg:grid-cols-[minmax(0,1fr)_auto] lg:[grid-template-areas:'head_side'_'road_side']",
      )}
      {...(first ? { "data-tour": "gc-road" } : {})}
    >
      {picture ? (
        <span className="flex items-center border-b-2 border-r-2 border-foreground bg-(--ground) p-2 [grid-area:pic] dark:bg-(--ground-dark) sm:p-4 lg:border-b-0" style={pictureGround(picture)}>
          <BoldPicture name={picture} eager={first} className="w-full" />
        </span>
      ) : null}{" "}
      <div className={cn("flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-4 [grid-area:head] sm:px-6", picture ? "border-b-2 border-foreground py-3 sm:border-b-0 sm:pt-6 sm:pb-0" : "pt-4 sm:pt-6")}>
        <div className="min-w-0">
          <p id={`lane-${lane.key}`} className="font-heading text-xl font-bold leading-tight sm:text-2xl" data-private={lane.named ? true : undefined}>
            <KeepWhole>{lane.title}</KeepWhole>
          </p>{" "}
          <p className="mt-1 font-mono text-sm font-bold text-muted-foreground">
            {finished ? "Every step done" : at >= 0 ? `Step ${at + 1} of ${lane.steps.length}` : `${lane.steps.length} steps`}
          </p>
        </div>{" "}
        {figure ? (
          <p className="flex flex-col sm:text-right">
            <span className="font-heading text-3xl font-bold leading-none tabular-nums sm:text-4xl">{figure.n.toLocaleString("en-US")}</span>{" "}
            <span className="mt-1 text-sm text-muted-foreground">
              <KeepWhole>{figure.words}</KeepWhole>
            </span>
          </p>
        ) : null}
      </div>{" "}
      <div className="[grid-area:road]">
        <RoadStations steps={lane.steps} label={`${lane.title}, step by step`} className="mt-4 px-4 pb-5 sm:px-6" /> {lane.when}
      </div>{" "}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t-2 border-foreground bg-tint px-4 py-3 [grid-area:side] sm:px-6 lg:w-64 lg:flex-col lg:items-start lg:justify-center lg:border-l-2 lg:border-t-0 lg:py-6">
        {here?.state === "stopped" ? (
          <span className="inline-flex w-fit items-center border-2 border-foreground bg-data-bad px-2 py-0.5 text-sm font-semibold text-black">
            <KeepWhole>{`Stopped at ${here.name}`}</KeepWhole>
          </span>
        ) : nextName ? (
          <span className="inline-flex w-fit items-center gap-1.5 border-2 border-foreground bg-card px-2 py-0.5 text-sm font-semibold">
            <KeepWhole>{`Next: ${nextName}`}</KeepWhole>
          </span>
        ) : null}{" "}
        <CaseActions id={lane.key} name={lane.title} />
      </div>
    </article>
  );
}
