"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { useId, useState } from "react";
import { CaretDownIcon, CheckIcon, MinusIcon, XIcon } from "@phosphor-icons/react";

import { StopArt } from "@/components/uscis/StopArt";
import { keepWhole } from "@/components/ui/keep-whole";
import type { RoadStop } from "@/lib/receiptStages";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { cn } from "@/lib/utils";

/** Past this many stops the names no longer fit side by side, so the line runs down at every width. */
const ACROSS_MAX = 7;
/** The longest wait's stretch of line against the shortest's. */
const STRETCH_MAX = 6;
const stretch = (days: number) => Math.min(STRETCH_MAX, Math.max(1, Math.sqrt(days / 4)));

/** A stop's mark on the line: a tick once passed, a ring where it is, the outcome where it ended, hollow ahead. */
function Mark({ stop }: { stop: RoadStop }) {
  if (stop.quiet) return <span className="mx-1.5 block size-3 rounded-full border-2 border-foreground bg-data-good" />;
  if (stop.state === "ahead") return <span className="block size-6 rounded-full border-2 border-dashed border-data-none bg-card" />;
  const bad = stop.ended && stop.tint === "bad";
  const flat = stop.ended && !bad && stop.tint !== "good";
  const here = stop.state === "now" && !stop.ended;
  const Icon = bad ? XIcon : flat ? MinusIcon : CheckIcon;
  return (
    <span
      className={cn(
        "grid size-6 place-items-center rounded-full border-2 border-foreground text-primary-foreground",
        bad ? "bg-data-bad" : flat ? (stop.tint === "withdrawn" ? "bg-chart-purple" : "bg-chart-sage") : here ? "bg-card" : "bg-data-good",
      )}
    >
      {here ? <span className="size-2.5 rounded-full bg-data-good" /> : <Icon className="size-3.5" weight="bold" />}
    </span>
  );
}

const GROUND: Partial<Record<RoadStop["art"], string>> = { received: "bg-soft-info", biometrics: "bg-soft-info", interview: "bg-soft-info", answered: "bg-soft-info", transfer: "bg-soft-info" };

/**
 * A case's timeline: one line through every stop, its length following the days between them. What's done is in colour
 * and ticked, where it is now carries a ring and "Now", and what's ahead is grey on a dashed line. It runs across where
 * there's room and down on a phone; a stop opens to USCIS's words and what they mean.
 */
export function RoadTimeline({ stops }: { stops: readonly RoadStop[] }) {
  const id = useId();
  const [open, setOpen] = useState<number | null>(null);
  const across = stops.length <= ACROSS_MAX;
  const cols = stops.map((s, i) => (i === stops.length - 1 ? "6.5rem" : `minmax(${s.state === "now" ? "9.5rem" : "6.5rem"}, ${stretch(s.gapDays)}fr)`)).join(" ");
  return (
    <div className="@container mt-5">
      <ol className={cn(across && "@3xl:grid @3xl:[grid-template-columns:var(--stops)]")} style={{ "--stops": cols } as React.CSSProperties}>
        {stops.map((s, i) => {
          const next = stops[i + 1];
          const here = s.state === "now";
          const Row = s.detail ? "button" : "div";
          return (
            <li key={`${s.name}-${i}`} className={cn("relative", across && "@3xl:contents")}>
              <Row
                {...(s.detail ? { type: "button" as const, onClick: () => setOpen(open === i ? null : i), "aria-expanded": open === i, "aria-controls": `${id}-${i}` } : {})}
                className={cn(
                  "group/stop relative flex w-full items-center gap-3 pl-9 text-left",
                  s.quiet ? "min-h-11" : "min-h-16",
                  s.detail && "cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  across && "@3xl:row-start-1 @3xl:flex-col @3xl:items-start @3xl:justify-start @3xl:gap-0 @3xl:pl-0",
                )}
              >
                {s.quiet ? (
                  across && <span aria-hidden="true" className="hidden h-[5.25rem] @3xl:block" />
                ) : (
                  <span
                    className={cn(
                      "relative block shrink-0",
                      across && "@3xl:mb-3",
                      s.state !== "ahead" && "transition-transform group-hover/stop:-translate-y-0.5 motion-reduce:transform-none",
                    )}
                  >
                    <StopArt
                      name={s.art}
                      idle={s.state === "ahead"}
                      className={cn(
                        "block size-16 border-2 p-1.5",
                        across && "@3xl:size-[4.5rem]",
                        s.state === "ahead" ? "border-dashed border-data-none" : cn("border-foreground", GROUND[s.art] ?? CASE_STATUS_FILL[s.tint]),
                        here && "outline-4 outline-solid",
                        here && (s.ended && s.tint === "bad" ? "outline-data-bad" : "outline-data-good"),
                      )}
                    />
                  </span>
                )}{" "}
                {/* The line and its mark: down the left on a phone, under the pictures where it runs across. */}
                <span aria-hidden="true" className={cn("absolute left-0 grid h-6 place-items-center", across && "@3xl:static @3xl:flex @3xl:w-full @3xl:items-center")}>
                  <span className="relative z-10"><Mark stop={s} /></span>
                  {across && next ? (
                    <span className="hidden min-w-0 flex-1 items-center @3xl:flex">
                      <span className={cn("min-w-1 flex-1", next.state === "ahead" && !here ? "border-t-4 border-dashed border-data-none" : "h-1 bg-data-good")} />
                      {s.gap ? <span className="shrink-0 px-1.5 text-sm tabular-nums text-muted-foreground">{s.gap}</span> : null}
                      <span className={cn("min-w-1 flex-1", next.state === "ahead" ? "border-t-4 border-dashed border-data-none" : "h-1 bg-data-good")} />
                    </span>
                  ) : null}
                </span>{" "}
                <span className={cn("min-w-0 flex-1", across && "@3xl:mt-2 @3xl:flex-none @3xl:pr-3")}>
                  {here && !s.ended ? <span className="mr-2 inline-block bg-data-good px-1.5 text-sm font-bold text-primary-foreground">Now</span> : null}{" "}
                  <span className={cn("inline-block leading-snug", s.quiet || s.state === "ahead" ? "text-sm" : "text-base font-bold", s.state === "ahead" && "font-semibold text-muted-foreground")}>
                    {s.name}
                  </span>{" "}
                  <span className="block text-sm leading-snug tabular-nums text-muted-foreground">
                    {s.when}
                    {s.detail ? <CaretDownIcon className={"fold-caret ml-1.5 inline size-3.5 group-hover/stop:text-foreground"} weight="bold" aria-hidden="true" /> : null}
                  </span>{" "}
                  <span className="sr-only">{s.state === "done" ? ", done" : s.state === "ahead" ? ", not reached" : s.ended ? ", where it ended" : ", where it is now"}</span>
                </span>
              </Row>{" "}
              {s.detail ? (
                <div
                  id={`${id}-${i}`}
                  hidden={open !== i}
                  className={cn("mb-1 ml-9 mt-2 max-w-2xl bg-sage p-4 text-base leading-relaxed", across && "@3xl:col-span-full @3xl:row-start-2 @3xl:ml-0 @3xl:max-w-none")}
                >
                  <p className="font-bold">{keepWhole(s.detail.status)}</p> <p className="text-muted-foreground">{keepWhole(`${s.detail.when}.`)}</p>{" "}
                  {s.detail.means ? <p className="mt-1">{keepWhole(s.detail.means)}</p> : null}{" "}
                  {s.detail.href ? (
                    <IntentLink href={s.detail.href} className="link mt-1 inline-flex min-h-11 items-center font-semibold">
                      More on this status
                    </IntentLink>
                  ) : null}
                </div>
              ) : null}{" "}
              {next ? (
                <>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute left-2.5 -bottom-8",
                      s.quiet ? "top-[1.4rem]" : "top-8",
                      next.quiet && "-bottom-[1.4rem]",
                      next.state === "ahead" ? "border-l-4 border-dashed border-data-none" : "w-1 bg-data-good",
                      across && "@3xl:hidden",
                    )}
                  />{" "}
                  <p className={cn("flex items-center pl-9 text-sm tabular-nums text-muted-foreground", across && "@3xl:sr-only")} style={{ minHeight: `${1.75 + stretch(s.gapDays) * 0.5}rem` }}>
                    {s.gap}
                    {s.gap && !here ? <span className="sr-only"> to the next step</span> : null}
                  </p>
                </>
              ) : null}{" "}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
