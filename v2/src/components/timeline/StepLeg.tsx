"use client";

import { useEffect, useEffectEvent, useRef, type CSSProperties, type ReactNode } from "react";
import { CheckIcon, PencilSimpleIcon, XIcon } from "@phosphor-icons/react";

import { StageTag, stageFill } from "@/components/data/ExpectedSign";
import { BoldPicture } from "@/components/ui/bold-picture";
import { KeepWhole } from "@/components/ui/keep-whole";
import { expectedStage, STAGE_WORDS } from "@convex/lib/expectedStage";
import { lowerFirst } from "@convex/lib/format";
import { shortDate } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";
import type { BoldPictureName } from "@/lib/boldPictures";
import { roadWindowWords, windowSourceWords, type RoadWindow } from "@/lib/caseRoadView";
import { dayPicture, stepPicture } from "@/lib/dayPictures";
import { tileId } from "@/lib/myCase/fields";
import { roadStepId } from "@/lib/myCase/road";
import { dayCount } from "@/lib/myCase/roadGlance";
import type { PathEvent, PathStep } from "@/lib/myCase/timeline";
import { whenWords } from "@/lib/greenCard/whenWords";
import { likelyWords, type Leg, type LegDay, type LegStop } from "@/lib/myCase/timelineLegs";
import { cn } from "@/lib/utils";

/**
 * One step of a person's road, drawn the same on their timeline and on their case: a panel in the step's own colour with
 * its picture, and the step as a leg, its first day on the left, its last on the right and the days between on the line.
 */

export const day = (iso: string) => shortDate(iso) ?? iso;
/** A likely window in its own words, the first year left out when the two days are less than a year apart: "Dec 28 to Jan 25, 2027". */
export const windowSpan = (w: RoadWindow, today: string): string => {
  const words = roadWindowWords(w, day, today);
  return daysBetween(w.from, w.to) < 365 ? words.replace(/^(\w{3} \d{1,2}), \d{4} to /, "$1 to ") : words;
};

/** A step's picture, by the one road's name for it: a family's petition is its I-130, a worker's the I-140. */
export const pictureOf = (s: Pick<PathStep, "key" | "title">) => stepPicture({ key: roadStepId(s.key, s.title === "I-130") ?? s.key, name: s.title });

export interface StepChip {
  word: string;
  className: string;
}
export const STEP_CHIP: Record<PathStep["state"], StepChip> = {
  done: { word: "Done", className: "bg-[var(--chart-green)] text-black" },
  now: { word: "Under way", className: "bg-chart-waiting text-foreground" },
  stopped: { word: "Denied", className: "bg-data-bad text-black" },
  ahead: { word: "Ahead", className: "border-dashed bg-card text-soft" },
};

/** Where a step stands in a word: one that stopped was denied, or its approval was revoked. */
export const stepChip = (state: PathStep["state"], fields: readonly { field?: string; value?: string | null }[]): StepChip =>
  state === "stopped" && fields.some((f) => f.field === "petitionRevokedDate" && f.value !== null) ? { ...STEP_CHIP.stopped, word: "Approval revoked" } : STEP_CHIP[state];

/** The step the road is at: the reader's own, and a case they keep for someone else. */
export const HERE_CHIP: StepChip = { word: "You're here", className: "bg-primary text-primary-foreground" };
export const NOW_CHIP: StepChip = { ...HERE_CHIP, word: "Now" };

/**
 * A step's box: its picture on its colour, its name and where it stands, then what's known about it. A step still ahead is
 * dashed and grey, and the one they're at is lifted. The dotted line down to the next step runs under it.
 */
export function StepFrame({ id, onArrive, picture, color, title, Heading, chip, ahead, here, current, last, gap = null, children }: {
  /** The panel's anchor: a link to it opens whatever holds it, scrolls to it and puts the focus there. */
  id?: string;
  /** A link brought the reader here: a panel that folds part of itself opens it. */
  onArrive?: () => void;
  picture: BoldPictureName;
  color: string;
  title: string;
  Heading: "h2" | "h3" | "h4";
  chip: StepChip & { state: PathStep["state"] };
  ahead: boolean;
  here: boolean;
  /** Announced as the step the road is at. */
  current: boolean;
  last: boolean;
  /** Days between the step before and this one. */
  gap?: number | null;
  children?: ReactNode;
}) {
  const panel = useRef<HTMLLIElement>(null);
  const arrive = useEffectEvent(() => {
    const el = panel.current;
    if (!el || window.location.hash !== `#${id}`) return;
    onArrive?.();
    for (let fold = el.closest("details"); fold; fold = fold.parentElement?.closest("details") ?? null) fold.open = true;
    // At once, never a glide.
    el.scrollIntoView?.({ block: "start", behavior: "instant" });
    el.focus({ preventScroll: true });
  });
  useEffect(() => {
    if (!id) return;
    const onHash = () => arrive();
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [id]);
  return (
    <li ref={panel} id={id} tabIndex={id ? -1 : undefined} className="scroll-mt-20 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background" aria-current={current ? "step" : undefined}>
      {" "}
      {gap ? (
        <p className="ml-9 border-l-4 border-dotted border-foreground/45 py-3 pl-5 text-base text-soft sm:ml-12">
          <span className="font-bold text-foreground">{dayCount(gap)}</span>
          {" later"}
        </p>
      ) : null}
      <div
        className={cn(
          "grid grid-cols-[4.5rem_minmax(0,1fr)] border-2 bg-card sm:grid-cols-[6rem_minmax(0,1fr)]",
          ahead ? "border-dashed border-data-none" : "border-foreground",
          here && "shadow-hard",
        )}
      >
        <div
          className={cn("flex items-center justify-center border-r-2 p-2.5 sm:row-span-2 sm:p-3.5", ahead ? "border-dashed border-data-none bg-muted" : "border-foreground bg-(--leg)")}
          style={{ "--leg": color } as CSSProperties}
        >
          <BoldPicture name={picture} flat className={cn("w-full bg-transparent! dark:bg-transparent!", ahead && "[&>img]:opacity-60 [&>img]:grayscale")} />
        </div>{" "}
        <div className={"flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-6 sm:pb-4 sm:pt-5"}>
          <Heading className={cn("font-heading text-xl font-bold leading-tight sm:text-2xl", ahead && "text-soft")}>
            <KeepWhole>{title}</KeepWhole>
          </Heading>{" "}
          <span className={cn("inline-flex items-center gap-1.5 border-2 border-foreground px-2 py-0.5 text-sm font-bold", ahead && "border-data-none", chip.className)}>
            {chip.state === "done" ? <CheckIcon className="size-4" weight="bold" aria-hidden="true" /> : chip.state === "stopped" ? <XIcon className="size-4" weight="bold" aria-hidden="true" /> : null}
            {chip.word}
          </span>
        </div>{" "}
        {/* A step with nothing to say yet is its name alone: an empty body takes no room. */}
        <div className="step-body col-span-2 min-w-0 border-t-2 border-foreground/15 px-4 py-4 not-has-[*]:hidden sm:col-span-1 sm:border-t-0 sm:px-6 sm:pb-6 sm:pt-0">{children}</div>
      </div>
      {last ? null : <span aria-hidden="true" className="ml-9 block h-5 border-l-4 border-dotted border-foreground/45 sm:ml-12" />}
    </li>
  );
}

/** How a day on the way compares, in a few words. */
export interface StopPace {
  text: string;
  tone: string;
}
/** One thing that happened on the way, or is still to come, with its own picture. */
function Stop({ e, note, coming = false, pace = null }: { e: PathEvent | LegStop; note: string | null; coming?: boolean; /** The day beside everyone else's same day. */ pace?: StopPace | null }) {
  return (
    <>
      {" "}
      <li className={cn("flex items-center gap-3", coming && "border-2 border-foreground bg-chart-waiting p-2.5")}>
        <BoldPicture name={dayPicture(e.label)} flat className="w-11 shrink-0 border-2 border-foreground p-0.5" />{" "}
        <span className="min-w-0 leading-snug">
          <span className="block font-semibold">
            <KeepWhole>{e.label}</KeepWhole>
          </span>{" "}
          <span className={cn("block", !coming && "text-soft")}>
            <span className="whitespace-nowrap">{day(e.date)}</span>
            {note ? <>
              {", "}
              <span className="whitespace-nowrap">{note}</span>
            </> : null}
          </span>{" "}
          {pace ? (
            <span className={cn("block text-sm font-semibold", pace.tone)}>
              <KeepWhole>{pace.text}</KeepWhole>
            </span>
          ) : null}
        </span>
      </li>
    </>
  );
}

/** What happened on the way and what's dated next, each with its picture. */
export function StepStops({ leg, today, paceOf, className }: { leg: Leg; today: string; /** How a day on the way compares with other people's. */ paceOf?: (e: LegStop) => StopPace | null; className?: string }) {
  if (leg.stops.length === 0 && leg.ahead.length === 0) return null;
  return (
    <ul className={cn("grid grid-cols-1 gap-x-6 gap-y-3 [&>*]:min-w-0 sm:grid-cols-2", className)}>
      {leg.stops.map((e) => (
        <Stop key={`${e.label}-${e.date}`} e={e} note={e.day !== null ? `day ${e.day.toLocaleString("en-US")}` : null} pace={paceOf?.(e) ?? null} />
      ))}
      {leg.ahead.map((e) => (
        <Stop key={`${e.label}-${e.date}`} e={e} note={`in ${dayCount(daysBetween(today, e.date))}`} coming />
      ))}
    </ul>
  );
}

/** How long a step usually takes, where nothing closer to this case is known, with who says so and when. */
export function StepUsualLine({ figure, source, className }: { figure: string; source: string | null; className?: string }) {
  return (
    <p className={cn("text-base", className)}>
      <span className="font-bold">
        <KeepWhole>{figure}</KeepWhole>
      </span>{" "}
      {source ? (
        <span className="block text-sm leading-snug text-soft">
          <KeepWhole>{source}</KeepWhole>
        </span>
      ) : null}
    </p>
  );
}

/** Where a page can change a leg's days: which of the step's fields it edits, and how one is opened. */
export interface LegEdit {
  fields: ReadonlySet<string>;
  onOpen: (field: string) => void;
}

/** A leg's end: the day, and what it was; pressed to change it where the page can. */
function End({ date, label, field, right = false, strong = false, edit }: { date: string; label: string; field?: string; right?: boolean; /** The label is how near the day is. */ strong?: boolean; edit?: LegEdit }) {
  // A likely stretch is two days, so on a phone it's set a size down to stay on one line beside the first.
  const long = date.length > 14;
  // Neither end is squeezed under its own date: a long name under it wraps instead.
  const place = right ? "text-right" : "text-left";
  const figure = cn("block font-heading font-bold sm:text-xl sm:leading-tight", long ? "text-base leading-[1.4]" : "whitespace-nowrap text-lg leading-tight");
  if (field && edit?.fields.has(field))
    return (
      <button type="button" id={tileId(field)} onClick={() => edit.onOpen(field)} className={cn("group/end min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2", place)}>
        <span className="sr-only">Change</span>{" "}
        <span className={cn(figure, "underline-offset-4 group-hover/end:underline")}>{date}</span>{" "}
        <span className={cn("flex items-center gap-1.5 text-base leading-snug text-soft", right && "justify-end")}>
          <KeepWhole>{label}</KeepWhole>
          <PencilSimpleIcon className="size-4 shrink-0 transition-colors group-hover/end:text-foreground motion-reduce:transition-none" weight="bold" aria-hidden="true" />
        </span>
      </button>
    );
  return (
    <div className={place}>
      <p className={figure}>
        <KeepWhole>{date}</KeepWhole>
      </p>{" "}
      <p className={cn("text-base leading-snug", strong ? "font-semibold" : "text-soft")}>
        <KeepWhole>{label}</KeepWhole>
      </p>
    </div>
  );
}

/** What the likely day is called: how near it is, else where it's from, after the decision it dates on a step it doesn't end. */
const endLabel = (w: RoadWindow, stage: ReturnType<typeof expectedStage>, today: string): string => {
  const words = stage ? STAGE_WORDS[stage] : (windowSourceWords(w, day) ?? likelyWords(w, today));
  return w.dates ? `${w.dates}, ${lowerFirst(words)}` : words;
};

/**
 * The leg itself: its two days, and the line between them with the days on it. An open one ends in a point, at today, and
 * its likely days take the colour and the words of how near they are.
 */
export function LegLine({ leg, window, color, today, stopped, edit }: { leg: Leg; window: RoadWindow | null; color: string; today: string; stopped: boolean; edit?: LegEdit }) {
  const stage = leg.open ? expectedStage(window, today) : null;
  const likely = leg.likely !== null && window !== null;
  const said = (d: LegDay) => ({ ...d, date: day(d.date) });
  const right: { date: string; label: string; field?: string } | null = leg.end
    ? said(leg.end)
    : leg.open
      ? likely
        ? { date: windowSpan(window, today), label: endLabel(window, stage, today) }
        : { date: "Today", label: day(today) }
      : null;
  if (leg.days === null) return <End {...said(leg.start!)} edit={edit} />;
  const words = `${dayCount(leg.days)}${leg.open ? " so far" : ""}`;
  // The days are written on the line when the filled part has room for them, and under it on a phone when it's short.
  const roomy = leg.filled >= 0.45;
  const fill = stopped ? "var(--data-bad)" : color;
  const ink = color === "var(--primary)" ? "text-primary-foreground" : "text-black";
  return (
    <>
      <div className="flex items-start justify-between gap-3 sm:gap-4">
        <End {...said(leg.start!)} edit={edit} />{" "}
        {right ? <End {...right} right strong={likely && stage !== null} edit={edit} /> : null}
      </div>{" "}
      <div className="relative mt-3 flex h-11">
        <div className={cn("relative flex min-w-0 items-center justify-center border-2 border-foreground", leg.open && "border-r-0")} style={{ width: likely ? `calc(${leg.filled * 100}% - 0.75rem)` : leg.open ? "calc(100% - 0.75rem)" : "100%", background: fill }}>
          <span className={cn("whitespace-nowrap px-2 font-heading text-base font-bold tabular-nums sm:text-lg", ink, !roomy && "max-sm:hidden")}>{words}</span>
        </div>
        {leg.open ? (
          <svg aria-hidden="true" viewBox="0 0 12 44" preserveAspectRatio="none" className="relative z-10 block h-full w-3 shrink-0 overflow-visible">
            <path d="M0 1 L11 22 L0 43" style={{ fill, stroke: "var(--foreground)" }} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
        ) : null}
        {likely ? (
          <>
            <span aria-hidden="true" className="absolute top-1/2 border-t-2 border-dashed border-foreground/60" style={{ left: `${leg.filled * 100}%`, right: `${(1 - leg.likely!.from) * 100}%` }} />
            <span aria-hidden="true" className="absolute inset-y-0 border-2 border-dashed border-foreground" style={{ background: stageFill(stage), left: `calc(${leg.likely!.from * 100}% + 0.25rem)`, right: 0 }} />
          </>
        ) : null}
        {leg.stops.map((e) =>
          e.at === null ? null : (
            <span key={`${e.label}-${e.date}`} aria-hidden="true" className="absolute top-full z-10 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground bg-card" style={{ left: `${e.at * 100}%` }} />
          ),
        )}
      </div>{" "}
      {likely ? (
        <div className="relative mt-1.5 h-6 text-base font-bold leading-6">
          <span className="absolute whitespace-nowrap" style={{ left: `${leg.filled * 100}%`, transform: `translateX(-${Math.round(leg.filled * 100)}%)` }}>
            Today
            <span className="sm:hidden">{roomy ? "" : `, ${words}`}</span>
          </span>
        </div>
      ) : null}{" "}
      {stage && window && !likely ? (
        <p className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-soft">
          <StageTag stage={stage} />{" "}
          <KeepWhole>{`${window.to < today ? "Was likely" : "Likely"} ${window.openEnd ? "around" : "by"} ${whenWords(window, window.to, day)}.`}</KeepWhole>
        </p>
      ) : null}
    </>
  );
}
