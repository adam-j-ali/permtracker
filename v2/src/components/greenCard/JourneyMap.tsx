"use client";

import type { ReactNode } from "react";
import { CheckIcon, XIcon } from "@phosphor-icons/react";

import { daysBetween } from "@convex/lib/time";
import { stepAt } from "@convex/lib/road/caseRoadView";
import { CaseActions } from "@/components/cases/CaseActions";
import { BoldPicture, pictureGround } from "@/components/ui/bold-picture";
import { IntentLink } from "@/components/ui/intent-link";
import { KeepWhole } from "@/components/ui/keep-whole";
import { caseStepHref } from "@/lib/cases/stepLink";
import { stepPicture } from "@/lib/dayPictures";
import { lowerFirst } from "@/lib/format";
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
  /** The case the page answers for: its card leads and holds this under its steps (LaneAnswer). */
  answer?: ReactNode;
  /** False for a spouse's or a child's road: their step is marked, never "You're here". */
  mine?: boolean;
  /** False where the case's page draws none of these steps, so no station is a link. */
  linked?: boolean;
}

const WORD: Record<LaneState, string> = { done: "done", now: "where you are", ahead: "ahead", stopped: "stopped here" };

/**
 * The top of the waiting side's home: every road the person is on (their green card, their H-1B, a spouse's), one card
 * each. Done stations are green, the person's own is lime, a stop is red. The case the page answers for (or the only
 * one) leads: a picture of the step it's at, its days there, its steps, and when it should end. The others are short:
 * the step, the line that says when, and the buttons that open the case and change its dates.
 */
export function JourneyMap({ lanes, today }: { lanes: JourneyLane[]; today: string }): ReactNode {
  if (lanes.length === 0) return null;
  return (
    // On a computer the short cards sit two to a row, under the one that leads; one left alone takes the row.
    <section aria-label="Where you are on each road" className={cn("grid grid-cols-1 gap-5 [&>*]:min-w-0", lanes.length > 2 && "lg:grid-cols-2 [&>[data-lead]]:col-span-full")}>
      {lanes.map((lane, i) => (
        <Lane key={lane.key} lane={lane} today={today} first={i === 0} lead={lane.answer !== undefined || lanes.length === 1} />
      ))}
    </section>
  );
}

/** The mark on the line under a station's picture: a tick once done, a cross where it stopped, a ring where it is. */
function StationMark({ state, mine }: { state: LaneState; mine: boolean }): ReactNode {
  if (state === "ahead") return <span className="block size-5 rounded-full border-2 border-dashed border-data-none bg-card" />;
  return (
    <span
      className={cn(
        "grid size-5 place-items-center rounded-full border-2 border-foreground",
        state === "done" && "bg-[var(--chart-green)] text-[#141414]",
        state === "stopped" && "bg-data-bad text-white",
        state === "now" && "bg-card",
      )}
    >
      {state === "done" ? <CheckIcon weight="bold" className="size-3" /> : state === "stopped" ? <XIcon weight="bold" className="size-3" /> : <span className={cn("size-2 rounded-full", mine ? "bg-primary" : "bg-[var(--chart-yellow)]")} />}
    </span>
  );
}

/**
 * A road as one line through flat pictures, the one drawing of where a person is wherever a road is read at a glance
 * (the journey map's lanes, the waiting side's cases, the case form): done stations in colour with a tick on the line,
 * the person's own edged in lime and flagged "You're here", a stop red, the rest grey on a dashed line. On a phone only
 * the flagged station keeps its name; `names={false}` leaves every name to the screen reader, for a smaller card.
 * Someone else's road (`mine={false}`, a spouse's or a child's) marks its station in the waiting yellow, unflagged: lime
 * and "You're here" are the reader's own.
 */
export function RoadStations({
  steps,
  label,
  className,
  names = true,
  mine = true,
  flag = mine,
  onPick,
  hrefFor,
}: {
  /** `day`: when the step ended, or began for the one it's at; printed under its name where there's room. */
  steps: readonly { key: string; name: string; state: LaneState; day?: string | null }[];
  label: string;
  className?: string;
  names?: boolean;
  mine?: boolean;
  /** "You're here" over the station: off in a short card, whose own line says where it is. */
  flag?: boolean;
  /** Makes each station a button that goes to its step: the case form's road. */
  onPick?: (key: string) => void;
  /** Makes each station a link to its step: the case's page, or the step further down this one. */
  hrefFor?: (key: string) => string;
}): ReactNode {
  const tappable = !!(onPick || hrefFor);
  return (
    <div className="@container">
      <ol aria-label={label} className={cn("flex items-start", flag ? "pt-9" : "pt-2", className)}>
        {steps.map((s, i) => {
          const before = i > 0 ? steps[i - 1]! : null;
          const next = steps[i + 1];
          // Several steps can be under way at once (an I-140 filed with the I-485): each is edged, the one the road is
          // at (stepAt) flagged.
          const here = s.state === "now" && i === atIndex(steps);
          const flagged = here && flag;
          const ahead = s.state === "ahead";
          return (
            <li
              key={s.key}
              aria-current={here ? "step" : undefined}
              className={cn("relative flex min-w-0 flex-1 flex-col items-center text-center", tappable && "group/stop min-h-11")}
            >
              {" "}
              {tappable ? <StationTap name={s.name} flagged={flagged} href={hrefFor?.(s.key)} onPick={onPick && (() => onPick(s.key))} /> : null}{" "}
              {flagged ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute -top-9 whitespace-nowrap border-2 border-foreground bg-primary px-2 py-0.5 text-sm font-bold text-primary-foreground",
                    // Over its picture. At either end it holds to the card's edge only where the station is narrower than it is.
                    i === 0 ? "left-[max(0px,calc(50%_-_3rem))]" : i === steps.length - 1 ? "right-[max(0px,calc(50%_-_3rem))]" : "left-1/2 -translate-x-1/2",
                  )}
                >
                  You&apos;re here
                </span>
              ) : null}{" "}
              <BoldPicture
                name={stepPicture(s)}
                flat
                eager
                className={cn(
                  "w-10 max-w-[calc(100%_-_4px)] border-2 p-0.5 @xl:w-16 @xl:p-1",
                  ahead ? "border-dashed border-data-none bg-card dark:bg-card [&>img]:opacity-60 [&>img]:grayscale" : "border-foreground",
                  s.state === "now" && "outline-4 outline-solid",
                  s.state === "now" && (mine ? "outline-primary" : "outline-[var(--chart-yellow)]"),
                  s.state === "stopped" && "outline-4 outline-solid outline-data-bad",
                  tappable && "transition-transform group-hover/stop:-translate-y-0.5 motion-reduce:transform-none",
                )}
              />{" "}
              {/* The line and its mark, under the pictures: solid up to where the road is, dashed after it. */}
              <span aria-hidden="true" className="relative mt-2.5 grid h-5 w-full place-items-center">
                {before ? <span className={cn("absolute left-0 right-1/2 top-1/2 -translate-y-1/2", ahead ? "border-t-4 border-dashed border-data-none" : "h-1 bg-[var(--chart-green)]")} /> : null}{" "}
                {next ? <span className={cn("absolute left-1/2 right-0 top-1/2 -translate-y-1/2", next.state === "ahead" ? "border-t-4 border-dashed border-data-none" : "h-1 bg-[var(--chart-green)]")} /> : null}{" "}
                <span className="relative z-[1]">
                  <StationMark state={s.state} mine={mine} />
                </span>
              </span>{" "}
              <span
                className={cn(
                  "mt-1.5 px-0.5 text-sm leading-tight",
                  !names
                    ? "sr-only"
                    : here || s.state === "stopped"
                      ? "font-bold text-foreground"
                      : s.state === "now"
                        ? "font-bold text-foreground max-sm:sr-only"
                        : "hidden text-muted-foreground sm:block",
                  tappable && "group-hover/stop:underline",
                )}
              >
                <KeepWhole>{s.name}</KeepWhole>
              </span>{" "}
              {s.day ? (
                <span className="mt-1 hidden text-sm leading-tight text-muted-foreground @3xl:block">
                  {s.state === "now" ? "Since " : null}
                  <span className="whitespace-nowrap">{s.day}</span>
                </span>
              ) : null}{" "}
              <span className="sr-only">{`, ${s.state === "now" && !mine ? "where the case is now" : WORD[s.state]}`}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** What's pressed on a station: the whole of it, its flag too. A step further down the same page is the browser's own jump. */
function StationTap({ name, flagged, href, onPick }: { name: string; flagged: boolean; href?: string; onPick?: () => void }): ReactNode {
  const className = cn("absolute inset-0 z-[2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2", flagged && "-top-9");
  const said = <span className="sr-only">{`Go to ${name}`}</span>;
  if (!href) {
    return (
      <button type="button" onClick={onPick} className={className}>
        {said}
      </button>
    );
  }
  if (!href.startsWith("#")) {
    return (
      <IntentLink href={href} className={className}>
        {said}
      </IntentLink>
    );
  }
  return (
    // Pressed again, the address doesn't change and nothing would say so: say it, so the step opens again.
    <a href={href} className={className} onClick={() => (window.location.hash === href ? window.dispatchEvent(new HashChangeEvent("hashchange")) : undefined)}>
      {said}
    </a>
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

function Lane({ lane, today, first, lead }: { lane: JourneyLane; today: string; first: boolean; lead: boolean }) {
  const mine = lane.mine !== false;
  const stepHref = lane.linked === false ? undefined : (key: string) => caseStepHref(lane.key, key);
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
      ? { n: days, words: `${days === 1 ? "day" : "days"} at the ${lowerFirst(here.name)} step` }
      : span !== null
        ? { n: span, words: "days, start to finish" }
        : null;
  const count = finished ? "Every step done" : at >= 0 ? `Step ${at + 1} of ${lane.steps.length}` : `${lane.steps.length} steps`;
  const title = (
    <p id={`lane-${lane.key}`} className="font-heading text-xl font-bold leading-tight sm:text-2xl" data-private={lane.named ? true : undefined}>
      <KeepWhole>{lane.title}</KeepWhole>
    </p>
  );
  const foot = (
    <>
      {here?.state === "stopped" ? (
        <span className="inline-flex w-fit items-center border-2 border-foreground bg-data-bad px-2 py-0.5 text-sm font-semibold text-black">
          <KeepWhole>{`Stopped at ${here.name}`}</KeepWhole>
        </span>
      ) : nextName ? (
        <p className="min-w-24 flex-1 text-base leading-snug lg:flex-none">
          <span className="text-muted-foreground">Next:</span>{" "}
          <span className="font-semibold">
            <KeepWhole>{nextName}</KeepWhole>
          </span>
        </p>
      ) : null}{" "}
      <CaseActions id={lane.key} name={lane.title} className={cn("flex-nowrap", !lead && "ml-auto")} />
    </>
  );
  const frame = cn("object", mine && "object-mine");
  const tour = first ? { "data-tour": "gc-road" } : {};

  if (!lead) {
    return (
      <article aria-labelledby={`lane-${lane.key}`} className={cn(frame, "flex flex-col")} {...tour}>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 px-4 pt-4 sm:px-6 sm:pt-5">
          {title}{" "}
          <p className="text-base">
            <span className="font-mono text-sm font-bold text-muted-foreground">{count}</span>
            {figure ? (
              <>
                {", "}
                <span className="font-semibold tabular-nums">{figure.n.toLocaleString("en-US")}</span>{" "}
                <KeepWhole>{figure.words}</KeepWhole>
              </>
            ) : here ? (
              <KeepWhole>{`, ${here.name}`}</KeepWhole>
            ) : null}
          </p>
        </div>{" "}
        <RoadStations hrefFor={stepHref} steps={lane.steps} label={`${lane.title}, step by step`} mine={mine} flag={false} names={false} className="mt-2 px-4 pb-4 sm:px-6 lg:max-w-3xl" />{" "}
        <div className="[&_p]:text-base [&_p]:font-normal">{lane.when}</div>{" "}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t-2 border-border px-4 py-3 sm:px-6">{foot}</div>
      </article>
    );
  }

  // Someone's only road, or the one the page answers for, carries the picture of the step it's at.
  const picture = finished ? "certificate" : here ? stepPicture(here) : "signpost";
  return (
    <article
      aria-labelledby={`lane-${lane.key}`}
      className={cn(
        frame,
        "grid grid-cols-[6.5rem_minmax(0,1fr)] [grid-template-areas:'pic_head'_'road_road'_'answer_answer'_'side_side'] max-[359px]:grid-cols-[4.5rem_minmax(0,1fr)] sm:grid-cols-[10rem_minmax(0,1fr)] sm:[grid-template-areas:'pic_head'_'pic_road'_'answer_answer'_'side_side'] lg:grid-cols-[11rem_minmax(0,1fr)_auto] lg:grid-rows-[auto_1fr_auto] lg:[grid-template-areas:'pic_head_side'_'pic_road_side'_'answer_answer_answer']",
      )}
      {...tour}
      data-lead=""
    >
      <span className="flex items-center border-b-2 border-r-2 border-foreground bg-(--ground) p-2 [grid-area:pic] dark:bg-(--ground-dark) sm:border-b-0 sm:p-4" style={pictureGround(picture)}>
        <BoldPicture name={picture} eager={first} className="w-full" />
      </span>{" "}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-b-2 border-foreground px-4 py-3 [grid-area:head] sm:border-b-0 sm:px-6 sm:pt-6 sm:pb-0">
        <div className="min-w-0">
          {title} <p className="mt-1 font-mono text-sm font-bold text-muted-foreground">{count}</p>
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
        <RoadStations hrefFor={stepHref} steps={lane.steps} label={`${lane.title}, step by step`} mine={mine} className="mt-4 px-4 pb-5 sm:px-6" /> {lane.when}
      </div>{" "}
      {lane.answer ? <div className="min-w-0 [grid-area:answer]">{lane.answer}</div> : null}{" "}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t-2 border-foreground bg-tint px-4 py-3 [grid-area:side] sm:px-6 lg:w-64 lg:flex-col lg:flex-nowrap lg:items-start lg:justify-center lg:border-l-2 lg:border-t-0 lg:py-6">
        {foot}
      </div>
    </article>
  );
}
