"use client";

import type { CSSProperties, ReactNode } from "react";
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, XIcon } from "@phosphor-icons/react";

import { StageTag } from "@/components/data/ExpectedSign";
import { BoldPicture } from "@/components/ui/bold-picture";
import { KeepWhole } from "@/components/ui/keep-whole";
import { STAGE_WORDS, type ExpectedStage } from "@convex/lib/expectedStage";
import type { BoldPictureName } from "@/lib/boldPictures";
import { cn } from "@/lib/utils";

/** How a step's days compare, in the few words a summary has room for. */
export interface SummaryPace {
  text: string;
  tone: "good" | "bad" | "level";
}

export interface SummaryStep {
  key: string;
  title: string;
  state: "done" | "now" | "stopped" | "ahead";
  /** The step the person is at. */
  here: boolean;
  picture: BoldPictureName;
  color: string;
  /** "190 days"; null when it hasn't two days to count between. */
  days: string | null;
  /** Still counting: "5 days so far". */
  running: boolean;
  /** Its first day and its last: `brief` for a phone, `full` where there's room for the days, when they differ. */
  dates: { brief: string; full?: string } | null;
  /** What's known of a step ahead: its date, or how long it usually takes. */
  note: string | null;
  pace: SummaryPace | null;
}

/** A part of the road's one line: a step's days, the days between two steps, or what's likely still ahead. */
export interface SummaryPart {
  key: string;
  days: number;
  /** None between two steps. */
  color: string | null;
}

/** One day or two, breaking only around them: after "Since", or at the "to" between the two. */
function Days({ words }: { words: string }): ReactNode {
  const [from, to] = words.replace(/^Since /, "").split(" to ");
  return (
    <>
      {words.startsWith("Since ") ? "Since " : null}
      <span className="whitespace-nowrap">{from}</span>
      {to ? (
        <>
          {" to "}
          <span className="whitespace-nowrap">{to}</span>
        </>
      ) : null}
    </>
  );
}

const STATE_WORD: Record<SummaryStep["state"], string> = { done: "Done", now: "Under way", stopped: "Denied", ahead: "Ahead" };
const TONE: Record<SummaryPace["tone"], string> = { good: "text-data-good-ink", bad: "text-data-bad-ink", level: "text-soft" };

/**
 * The whole road on one screen: what's next, one line of where the days went, and every step with its days, its dates
 * and whether it was fast. The steps go down the page on a phone held upright and across it on anything wide, a phone on
 * its side included. Pressing a step opens it in the step by step view, which holds everything this leaves out.
 */
export function TimelineSummary({
  label,
  first,
  heading,
  under = null,
  total,
  since,
  next,
  parts,
  steps,
  onOpen,
}: {
  label: string;
  /** The page's own road, whose next date moves beside the switch on a phone held sideways. */
  first: boolean;
  /** The title, drawn by the page it stands on. */
  heading: ReactNode;
  /** Which case this is, under the title. */
  under?: ReactNode;
  /** "1,146 days so far". */
  total: string | null;
  /** The road's first day. */
  since: string | null;
  /** What's next, or how long the step they're at has run when nothing ahead has a day. Two at most. */
  next: readonly { key: string; term: string; value: string; note: string | null; picture: BoldPictureName; likely: boolean; stage: ExpectedStage | null }[];
  parts: readonly SummaryPart[];
  steps: readonly SummaryStep[];
  onOpen: (key: string) => void;
}): ReactNode {
  return (
    <div data-timeline-summary className={cn(first && "short:relative")}>
      <div className={cn(first && "short:sr-only")}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        {heading}{" "}
        {total ? (
          <p className="text-base font-bold tabular-nums">
            {total}
            {since ? <span className="hidden font-normal text-soft sm:inline">{` since ${since}`}</span> : null}
          </p>
        ) : null}
        </div>{" "}
        {under}
      </div>{" "}
      {next.length > 0 ? (
        <ul className={cn(
            "mt-2.5 grid grid-cols-1 gap-2 [&>*]:min-w-0 sm:mt-4 sm:gap-3 short:mt-2",
            next.length > 1 ? "sm:grid-cols-2" : "sm:w-fit sm:min-w-96 short:min-w-0",
            // The switch above is 21rem wide; under 800 pixels only the nearest date fits beside it.
            first && "short:absolute short:-top-[3.625rem] short:right-0 short:mt-0 short:w-[calc(100%-22rem)] short:max-[800px]:grid-cols-1 short:max-[800px]:[&>li+li]:hidden",
          )}>
          {next.map((n) => (
            <li key={n.key} className={cn("flex items-center gap-3 border-2 border-foreground px-3 py-2 text-foreground sm:gap-4 sm:px-4 short:h-[2.875rem] short:gap-2 short:px-2 short:py-0", n.likely ? "bg-chart-waiting" : "bg-card")}>
              {" "}
              <BoldPicture name={n.picture} flat eager className="w-11 shrink-0 border-2 border-foreground p-0.5 sm:w-14 short:w-8" />{" "}
              <p className="min-w-0 leading-tight">
                <span className="block text-base leading-tight short:text-sm short:leading-tight">
                  <KeepWhole>{n.term}</KeepWhole>
                  {n.stage ? <span className="hidden short:inline">{`: ${STAGE_WORDS[n.stage].toLowerCase()}`}</span> : null}
                </span>{" "}
                <span className="font-heading text-lg font-bold leading-tight sm:text-xl short:text-base short:leading-tight">
                  <KeepWhole>{n.value}</KeepWhole>
                </span>
                {n.stage ? (
                  <span className="mt-1 block short:hidden">
                    <StageTag stage={n.stage} />
                  </span>
                ) : n.note ? (
                  <span className="text-base short:hidden">{`, ${n.note}`}</span>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      ) : null}{" "}
      {parts.length > 1 ? (
        <div className="mt-2.5 sm:mt-4 short:mt-0 short:flex short:items-center short:gap-3" aria-hidden="true">
          <div className="flex h-3.5 border-2 border-foreground bg-card sm:h-6 short:h-3.5 short:grow">
            {parts.map((p) => (
              <span
                key={p.key}
                className={cn("min-w-1 border-r-2 border-foreground last:border-r-0", !p.color && "bg-card")}
                style={{ flex: `${p.days} 1 0`, ...(p.color ? { background: p.color } : {}) }}
              />
            ))}
          </div>{" "}
          {total ? <p className={cn("hidden whitespace-nowrap text-sm font-bold leading-tight tabular-nums", first && "short:block")}>{total}</p> : null}
        </div>
      ) : null}{" "}
      <ol
        aria-label={`${label}, every step`}
        className={cn(
          "mt-2.5 grid grid-cols-1 gap-1.5 [&>*]:min-w-0 sm:mt-4 across:grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] across:gap-3 short:mt-1.5 short:gap-1.5 short:md:grid-cols-[repeat(auto-fit,minmax(6rem,1fr))]",
          // The narrowest phones on their side take two columns of rows, read down and then across.
          "short:max-md:grid-flow-col short:max-md:grid-cols-2 short:max-md:grid-rows-[repeat(var(--rows),auto)]",
        )}
        style={{ "--rows": Math.ceil(steps.length / 2) } as CSSProperties}
      >
        {steps.map((s) => (
          // Across the page, each part of a step lines up with the same part of the others.
          <li key={s.key} aria-current={s.state === "now" ? "step" : undefined} className="flex across:row-span-3 across:grid across:grid-rows-subgrid across:gap-y-0">
            {" "}
            <button
              type="button"
              onClick={() => onOpen(s.key)}
              className={cn(
                "group grid min-h-13 w-full grid-cols-[3.25rem_minmax(0,1fr)_auto] items-stretch border-2 bg-card text-left hover:bg-tint focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring",
                "short:max-md:grid-cols-[2.25rem_minmax(0,1fr)_auto] across:row-span-3 across:grid-cols-1 across:grid-rows-subgrid across:gap-y-0",
                s.state === "ahead" ? "border-dashed border-data-none" : "border-foreground",
                s.here && "shadow-hard-sm",
              )}
            >
              <span
                className={cn(
                  "relative flex items-center justify-center border-r-2 p-1.5 across:border-b-2 across:border-r-0 across:p-3 short:p-1",
                  s.state === "ahead" ? "border-dashed border-data-none bg-muted" : "border-foreground bg-(--leg)",
                )}
                style={{ "--leg": s.color } as CSSProperties}
              >
                <BoldPicture name={s.picture} flat eager className={cn("w-full max-w-9 bg-transparent! dark:bg-transparent! across:max-w-20 short:max-w-7", s.state === "ahead" && "[&>img]:opacity-60 [&>img]:grayscale")} />
                {s.state === "done" || s.state === "stopped" ? (
                  <span className={cn("absolute right-0 top-0 border-b-2 border-l-2 border-foreground text-black", s.state === "done" ? "bg-[var(--chart-green)]" : "bg-data-bad")} aria-hidden="true">
                    {s.state === "done" ? <CheckIcon className="size-3.5 lg:size-4.5" weight="bold" /> : <XIcon className="size-3.5 lg:size-4.5" weight="bold" />}
                  </span>
                ) : null}
              </span>{" "}
              <span className="min-w-0 self-center px-2.5 py-1 leading-tight across:self-start across:px-3.5 across:pb-0 across:pt-3 short:px-2 short:pb-0.5 short:pt-1">
                <span className={cn("block text-base font-bold leading-tight group-hover:underline lg:text-lg lg:leading-tight short:text-base short:leading-tight short:md:text-sm", s.state === "ahead" && "text-soft")}>
                  <KeepWhole>{s.title}</KeepWhole>
                </span>{" "}
                <span className="sr-only">{`${s.here && s.state === "now" ? "You're here" : STATE_WORD[s.state]}.`}</span>{" "}
                {s.dates ? (
                  <span className="mt-0.5 block text-sm leading-tight text-soft">
                    <span className={cn(s.dates.full && "lg:hidden short:inline")}>
                      <Days words={s.dates.brief} />
                    </span>
                    {s.dates.full ? (
                      <span className="hidden lg:inline short:hidden">
                        <Days words={s.dates.full} />
                      </span>
                    ) : null}
                  </span>
                ) : null}{" "}
                {s.note ? (
                  <span className="mt-0.5 block text-sm leading-tight text-soft">
                    <KeepWhole>{s.note}</KeepWhole>
                  </span>
                ) : null}
              </span>{" "}
              <span className="self-center py-1 pr-2.5 text-right leading-tight across:self-start across:px-3.5 across:pb-3.5 across:pt-3 across:text-left short:px-2 short:pb-1 short:pt-0.5">
                {s.days ? <span className="block text-base font-bold leading-tight tabular-nums lg:text-lg lg:leading-tight short:text-base short:leading-tight">
                    {s.days}
                    {s.running ? <span className="short:hidden"> so far</span> : null}
                  </span> : null}{" "}
                {s.here && s.state === "now" ? (
                  <span className="mt-0.5 inline-block whitespace-nowrap border-2 border-foreground bg-primary px-1.5 text-sm font-bold leading-snug text-primary-foreground" aria-hidden="true">
                    You&apos;re here
                  </span>
                ) : s.pace ? (
                  <span className={cn("mt-0.5 inline-flex items-center gap-1 text-sm font-semibold leading-tight", TONE[s.pace.tone])}>
                    {s.pace.tone === "good" ? <ArrowDownIcon className="size-3.5 shrink-0 short:hidden" weight="bold" aria-hidden="true" /> : s.pace.tone === "bad" ? <ArrowUpIcon className="size-3.5 shrink-0 short:hidden" weight="bold" aria-hidden="true" /> : null}
                    {s.pace.text}
                  </span>
                ) : null}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
