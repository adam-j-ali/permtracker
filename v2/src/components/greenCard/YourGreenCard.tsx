"use client";

import { Fragment, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowDownIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  BellIcon,
  CaretRightIcon,
  CheckIcon,
  DeviceMobileIcon,
  EnvelopeSimpleIcon,
  PlusIcon,
  SignpostIcon,
  TelegramLogoIcon,
  XIcon,
} from "@phosphor-icons/react";

import { QueueBar } from "@/components/cases/detail/QueueBar";
import { StepInquiryLines } from "@/components/cases/detail/StepInquiryLines";
import { ROAD_VIEW_STEP, type StepInquiry } from "@/lib/caseInquiry";
import { Badge } from "@/components/ui/badge";
import { ReceiptStatusBadge } from "@/components/receipts/ReceiptParts";
import { BlockMixBar } from "@/components/uscis/BlockMixBar";
import { ReceiptRoad } from "@/components/uscis/ReceiptRoad";
import { KeepWhole } from "@/components/ui/keep-whole";
import { longDate } from "@convex/lib/months";
import { formatAsOf } from "@/lib/dolFormat";
import { formatShareOf } from "@/lib/format";
import { channelWords, nextLine, openingLine, type GreenCardHomeData, type HomeAlert, type HomeNumber, type HomePlace } from "@/lib/greenCard/home";
import { KIND_LABELS } from "@/lib/caseStepEstimates";
import { stepAt, type RoadViewStep } from "@/lib/caseRoadView";
import { receiptRoad, type StepTimesDoc } from "@/lib/uscisSteps";
import { SAMPLE_GROUP_WORD } from "@/lib/uscisSample";
import { cn } from "@/lib/utils";
import { readFigure } from "@/lib/greenCard/sinceLastLook";
import { useSinceLastLook } from "@/components/greenCard/useSinceLastLook";
import { MilestoneCard, useMilestone } from "@/components/greenCard/MilestoneCard";
import { forCase, onCase, type CaseName } from "@/lib/myCase/whose";

/**
 * "Your case": the home for a person waiting on their own case. One answer first, in a card of its own: which
 * step they're at, when it's likely decided and what comes next, with the two figures that place them (days in, cases
 * ahead). Then the road as a row of steps to tap through, each opening its dates; their place in each line, as large
 * figures; their numbers, each a tile with its status; and beside them what's next, people like them and their alerts.
 * It draws only what it's given (src/lib/greenCard/home.ts), so sample people and real accounts look the same; the
 * parts the waiting side's tour points at carry `data-tour` (src/lib/onboarding/constants.ts).
 */
export function YourGreenCard({
  data,
  steps = null,
  headingAs = "h1",
  onTour,
  mapAbove = false,
  roadKey = null,
}: {
  data: GreenCardHomeData;
  /** The journey map stands above (WaitingHome): the hero leaves out the steps the map already shows. */
  mapAbove?: boolean;
  steps?: StepTimesDoc | null;
  /** "h2" inside a page that has its own h1 (the dashboard): every heading below it steps down one. */
  headingAs?: "h1" | "h2";
  /** Starts the waiting side's tour of this home: offered on a sample home, where the person is new. */
  onTour?: () => void;
  /** The id of the case the road is drawn from: a step that clears on it is said once (MilestoneCard). */
  roadKey?: string | null;
}) {
  const Top = headingAs;
  const Sub = headingAs === "h1" ? "h2" : "h3";
  const Inner = Sub === "h2" ? "h3" : "h4";
  const sample = data.sample === true;
  // A step on the person's own road that cleared since they last looked: never on a sample road.
  const { milestone, close } = useMilestone(sample ? null : roadKey, data.road);
  const next = nextLine(data.next[0]);
  const places = data.places ?? [];
  // The same note under every next step ("Add your preference category ...") is said once, under the list.
  const notes = data.next.map((s) => s.note).filter((n): n is string => !!n);
  const sharedNote =
    data.next.length > 1 && notes.length === data.next.length && new Set(notes).size === 1 ? notes[0]!.replace(/\bthis step\b/, "these steps") : null;
  // A road through DOL can add a PERM case; a family or asylum road only USCIS receipts.
  const dolRoad = data.road.some((s) => s.id === "pwd" || s.id === "perm");
  // A finished road asks for nothing: no number to add, no alert to start.
  const finished = data.road.length > 0 && data.road.every((s) => s.state === "done");
  const showNumbers = data.numbers.length > 0 || !finished;
  const showAlerts = data.alerts.length > 0 || !finished;
  // Under the journey map, which says the road is done, a finished road with nothing of its own to show adds nothing.
  const rest = showNumbers || showAlerts || !!data.doNow || !!data.peers || !!data.employer || data.next.length > 0 || places.length > 0;
  if (mapAbove && finished && !rest && !milestone) return null;
  return (
    <div className="space-y-12">
      {/* The heading sits with its answer card, closer than the blocks after it. */}
      <div className="space-y-5">
      <header>
        <div className="flex flex-wrap items-center gap-3">
          <Top className="font-heading text-3xl font-bold leading-tight sm:text-4xl">Your case</Top>{" "}
          {sample ? (
            <Badge variant="outline" className="border-dashed font-normal">
              Sample
            </Badge>
          ) : null}
        </div>{" "}
        {sample ? (
          <p className="mt-2 flex max-w-2xl flex-wrap items-center gap-x-4 text-base text-muted-foreground">
            <span>Add a USCIS receipt or your PERM case below, and this becomes your own road.</span>{" "}
            {onTour ? (
              <button type="button" onClick={onTour} className="link inline-flex min-h-11 items-center gap-1.5 font-semibold">
                <SignpostIcon aria-hidden="true" weight="bold" className="size-4" /> Take a short tour
              </button>
            ) : null}
          </p>
        ) : null}
      </header>{" "}

      {milestone ? <MilestoneCard m={milestone} showNext={false} onClose={close} headingAs={Sub} /> : null}{" "}

      <Hero data={data} next={next} sample={sample} withRoad mapAbove={mapAbove} />
      </div>{" "}

      {/* The one thing to do now comes straight after the answer, before any figure. */}
      {data.doNow ? (
        <section aria-labelledby="do-now" className="object object-todo p-5 sm:p-6">
          <Sub id="do-now" className="font-heading text-lg font-bold">
            To do now
          </Sub>{" "}
          <ForCase whose={data.whose} />{" "}
          <p className="mt-2 text-base font-semibold">
            <Link href={data.doNow.href} className="link inline-flex min-h-11 items-center">
              <KeepWhole>{data.doNow.label}</KeepWhole>
            </Link>
          </p>
        </section>
      ) : null}{" "}

      {places.length > 0 ? (
        <section aria-labelledby="your-place">
          <Sub id="your-place" className="font-heading text-2xl font-bold">
            Your place in line
          </Sub>{" "}
          <ForCase whose={data.whose} />{" "}
          <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2 [&>*]:min-w-0">
            {places.map((p) => (
              <PlaceCard key={p.key} p={p} headingAs={Inner} said={data.nowLine ?? null} aheadShown={p.key === "perm" || p.key === "pwd"} />
            ))}
          </div>
        </section>
      ) : null}{" "}

      {/* On a phone, what's next and people like you come before the alerts; on a computer the alerts sit under the numbers. */}
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr] [&>*]:min-w-0">
        {showNumbers ? (
          <section aria-labelledby="your-numbers" data-tour="gc-numbers" className="lg:col-start-1 lg:row-start-1">
            <Sub id="your-numbers" className="font-heading text-2xl font-bold">
              Your numbers
            </Sub>{" "}
            {data.numbers.length > 0 ? (
              <ul className="mt-5 space-y-4">
                {data.numbers.map((n) => (
                  <NumberTile key={n.key} n={n} steps={steps} roadHeading={Inner} />
                ))}
              </ul>
            ) : (
              <p className="mt-5 bg-tint p-5 text-base leading-relaxed">
                <KeepWhole>
                  {dolRoad
                    ? "Nothing of yours here yet. Add the receipt number on a USCIS notice, or your PERM case, and each one " +
                      "shows here with its status and the day it was filed."
                    : "Nothing of yours here yet. Add the receipt number on a USCIS notice, and it shows here with its status " +
                      "and the day it was filed."}
                </KeepWhole>
              </p>
            )}{" "}
            <p className="mt-4">
              <Link href="/dashboard#add-receipt" className="inline-flex min-h-11 items-center gap-2 font-semibold link">
                <PlusIcon aria-hidden="true" weight="bold" className="size-4" /> Add a case number
              </Link>
            </p>
          </section>
        ) : null}{" "}

        {data.next.length > 0 || data.peers || data.employer ? (
        <div className="space-y-12 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {data.next.length > 0 ? (
            <section aria-labelledby="whats-next" data-shared-note={sharedNote ?? undefined}>
              <Sub id="whats-next" className="font-heading text-xl font-bold">
                What&apos;s next
              </Sub>{" "}
              <ForCase whose={data.whose} />{" "}
              <ol className="mt-4">
                {data.next.map((s, i) => (
                  <li key={s.label} className="relative grid grid-cols-[2rem_1fr] gap-3 pb-6 last:pb-0 [&>*]:min-w-0">
                    {i < data.next.length - 1 ? (
                      <span aria-hidden="true" className="absolute bottom-0 left-[15px] top-8 w-0.5 bg-border" />
                    ) : null}{" "}
                    <span
                      aria-hidden="true"
                      className="relative flex size-8 items-center justify-center border-2 border-foreground bg-card font-mono text-sm font-bold"
                    >
                      {i + 1}
                    </span>{" "}
                    <span className="pt-0.5">
                      <span className="block font-semibold">
                        {s.href ? (
                          // The tap target keeps its 44px; the negative margin keeps the step's lines as close as the others.
                          <Link href={s.href} className="link -my-2.5 inline-flex min-h-11 items-center">
                            <KeepWhole>{s.label}</KeepWhole>
                          </Link>
                        ) : (
                          <KeepWhole>{s.label}</KeepWhole>
                        )}
                      </span>{" "}
                      {s.window ? <span className="mt-0.5 block font-heading text-lg font-bold leading-snug">{`Likely ${s.window}`}</span> : null}{" "}
                      {s.note && !sharedNote ? (
                        <span className="mt-0.5 block text-sm text-muted-foreground">
                          <KeepWhole>{s.note}</KeepWhole>
                        </span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ol>{" "}
              {sharedNote ? (
                <p className="mt-4 text-sm text-muted-foreground">
                  <KeepWhole>{sharedNote}</KeepWhole>
                </p>
              ) : null}
            </section>
          ) : null}{" "}

          {/* People like you shows only with its figures: an empty card asking for a receipt was noise. */}
          {data.peers ? <Peers peers={data.peers} headingAs={Sub} whose={data.whose} /> : null}{" "}

          {/* The employer on the road, only in a week DOL moved its cases: the Monday email's own lines. */}
          {data.employer ? <EmployerWeek employer={data.employer} headingAs={Sub} whose={data.whose} /> : null}
        </div>
        ) : null}{" "}

        {showAlerts ? (
          <section aria-labelledby="your-alerts" data-tour="gc-alerts" className="lg:col-start-1 lg:row-start-2">
            <Sub id="your-alerts" className="font-heading text-xl font-bold">
              Your alerts
            </Sub>{" "}
            {data.alerts.length > 0 ? (
              <ul className="mt-4 space-y-2">
                {data.alerts.map((a) => (
                  <AlertChip key={a.label} a={a} />
                ))}
              </ul>
            ) : (
              <div className="mt-4 bg-tint p-5">
                <p className="flex gap-3 text-base leading-relaxed">
                  <BellIcon aria-hidden="true" weight="bold" className="mt-1 size-5 shrink-0" />{" "}
                  <KeepWhole>
                    {dolRoad
                      ? "Nothing yet. A USCIS receipt you add can email you each time its status changes, and a PERM " +
                        "case you save with its number is watched at DOL."
                      : "Nothing yet. A USCIS receipt you add can email you each time its status changes."}
                  </KeepWhole>
                </p>{" "}
                <p className="mt-1 pl-8 text-sm">
                  <Link href="/settings#notifications" className="link inline-flex min-h-11 items-center">
                    Your alert settings
                  </Link>
                </p>
              </div>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The answer, first and largest: the person's step, when it's likely to end and what comes after, with the figures
 * that place them beside it. A lime edge marks it as theirs.
 */
/** The home's top card: the step, when it's likely done, what comes next and the figures that place the person. */
export function Hero({
  data,
  next,
  sample,
  withRoad = false,
  mapAbove = false,
}: {
  data: GreenCardHomeData;
  next: string | null;
  sample: boolean;
  withRoad?: boolean;
  mapAbove?: boolean;
}) {
  // The step the road is at: the furthest of several under way (stepAt).
  const atStep = stepAt(data.road);
  const at = atStep ? data.road.indexOf(atStep) : -1;
  const perm = (data.places ?? []).find((p) => p.key === "perm" || p.key === "pwd");
  const decided = data.peers ? /^(\d{1,3})%/.exec(data.peers.line)?.[1] ?? null : null;
  // What the line and the month did since the person last looked, kept in this browser (never on a sample road).
  const moves = useSinceLastLook(sample ? null : data.numbers.map((n) => n.number), {
    ahead: perm?.ahead ? readFigure(perm.ahead.figure) : null,
    decided: decided ? Number(decided) : null,
  });
  const figures = [
    data.now.days !== null && !mapAbove ? { figure: data.now.days.toLocaleString("en-US"), words: data.now.days === 1 ? "day in" : "days in" } : null,
    perm?.ahead ? { figure: perm.ahead.figure, words: perm.ahead.words, moved: moves.ahead } : null,
    decided ? { figure: `${decided}%`, words: "of your filing month decided", moved: moves.decided } : null,
  ].filter((f): f is { figure: string; words: string; moved?: (typeof moves)[string] } => f !== null);
  // Under the journey map, which names the next step: the hero's next line only when it carries a date window (a
  // form's digits, "I-140", aren't a window).
  const nextShown = next && (!mapAbove || !!data.next[0]?.window) ? next : null;
  // Under the map the hero has no opening line, so its answer is labelled with the step it's about.
  const nowStep = at >= 0 ? data.road[at]! : null;
  // Whether each pending USCIS step can be asked about yet: in the step's own panel under the road when the road is
  // drawn here, and in this card when the journey map stands above it.
  const stepper = withRoad && !mapAbove;
  const inquiries = data.inquiries ?? [];
  const heroInquiries = stepper ? [] : inquiries;
  if (mapAbove && !data.nowLine && figures.length === 0 && !nextShown && !(perm && perm.lines.length > 0) && heroInquiries.length === 0) return null;
  return (
    <section
      aria-label={sample ? "Where the sample case is" : "Where you are"}
      className="object object-mine @container p-5 sm:p-7"
      {...(withRoad ? { "data-answer": "", ...(mapAbove ? {} : { "data-tour": "gc-road" }) } : {})}
    >
      {/* The step, its estimate and the figures beside it are one case's: said first when the account holds more. */}
      <ForCase whose={data.whose} className="mt-0 mb-2" />{" "}
      {at >= 0 && !mapAbove ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm font-semibold text-muted-foreground">{`Step ${at + 1} of ${data.road.length}`}</p>{" "}
          <span aria-hidden="true" className="flex h-2 w-40 max-w-full gap-0.5">
            {data.road.map((r) => (
              <span
                key={r.id}
                className={cn("h-full flex-1", r.state === "done" ? "bg-[var(--chart-green)]" : r.state === "now" ? "bg-primary" : "bg-foreground/15")}
              />
            ))}
          </span>
        </div>
      ) : null}{" "}
      {mapAbove ? null : (
        <p className="mt-1 text-lg font-semibold leading-snug">
          <KeepWhole>{openingLine(data.now, { sample })}</KeepWhole>
        </p>
      )}{" "}
      {mapAbove && nowStep && data.nowLine ? (
        <p className="text-sm font-semibold text-muted-foreground">
          <KeepWhole>{nowStep.name}</KeepWhole>
        </p>
      ) : null}{" "}
      {data.nowLine ? (
        <p className={cn("max-w-3xl font-heading text-2xl font-bold leading-tight sm:text-3xl", mapAbove ? "mt-1" : "mt-3")}>
          <KeepWhole>{data.nowLine}</KeepWhole>
        </p>
      ) : null}{" "}
      {nextShown ? (
        <p className="mt-4 flex items-start gap-2 text-base font-semibold">
          <ArrowRightIcon aria-hidden="true" weight="bold" className="mt-1 size-4 shrink-0 text-primary-text" />{" "}
          <span>
            <KeepWhole>{nextShown}</KeepWhole>
          </span>
        </p>
      ) : null}{" "}
      {figures.length > 0 ? (
        <dl className={cn("mt-6 grid gap-2 sm:gap-3", figures.length === 1 ? "grid-cols-1 sm:max-w-xs" : figures.length === 2 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3")}>
          {figures.map((f, i) => (
            <div key={f.words} className={cn("flex flex-col-reverse bg-tint p-3 sm:p-4", figures.length === 3 && i === 2 && "col-span-2 sm:col-span-1")}>
              {f.moved ? (
                <dd
                  className={cn(
                    "mt-1 flex items-center gap-1 text-sm font-semibold",
                    f.moved.good === true ? "text-data-good-ink" : f.moved.good === false ? "text-data-bad-ink" : "text-muted-foreground",
                  )}
                >
                  {f.moved.up === true ? <ArrowUpIcon aria-hidden="true" weight="bold" className="size-3.5 shrink-0" /> : null}
                  {f.moved.up === false ? <ArrowDownIcon aria-hidden="true" weight="bold" className="size-3.5 shrink-0" /> : null}
                  {f.moved.words}
                </dd>
              ) : null}{" "}
              <dt className="mt-2 text-sm leading-snug text-muted-foreground">{f.words}</dt>{" "}
              {/* Sized by the card's own width, so a figure never breaks inside a narrow card (the sign-up page's). */}
              <dd className="whitespace-nowrap font-heading text-2xl font-bold leading-none tabular-nums @md:text-3xl @2xl:text-4xl">{f.figure}</dd>
            </div>
          ))}
        </dl>
      ) : null}{" "}
      {withRoad && perm && !perm.ahead && perm.lines[0] ? (
        // DOL's line couldn't place the case: why is said here, never folded away.
        <p className="mt-4 text-base text-muted-foreground">
          <KeepWhole>{perm.lines[0]}</KeepWhole>
        </p>
      ) : null}{" "}
      <StepInquiryLines inquiries={heroInquiries} className="mt-6" />{" "}
      {stepper ? (
        <div className="mt-8 border-t-2 border-border pt-6">
          <RoadStepper road={data.road} sample={sample} next={data.next} inquiries={inquiries} />
        </div>
      ) : null}{" "}
      {withRoad && perm && perm.lines.length > 0 ? (
        <div className="mt-4">
          <Fold name="how" summary="How we worked this out">
            <div className="mt-1 max-w-3xl space-y-2 text-sm leading-relaxed text-muted-foreground">
              {perm.lines.map((l) => (
                <p key={l}>
                  <KeepWhole>{l}</KeepWhole>
                </p>
              ))}{" "}
              <p>
                <Link href={perm.href} className="link inline-flex min-h-11 items-center font-semibold">
                  {perm.href.startsWith("/cases/") ? "Your case's estimate, in full" : "How the estimate works"}
                </Link>
              </p>
            </div>
          </Fold>
        </div>
      ) : null}
    </section>
  );
}

const STATE_WORD: Record<RoadViewStep["state"], string> = {
  done: "Done",
  now: "Where your case is",
  stopped: "Stopped here",
  ahead: "Ahead",
};

/**
 * The road as a row of steps (a column on a phone): done steps in green with a tick, the person's own in lime, the
 * rest open. Each step is a button that opens its dates and window in the panel under the road; the person's own step
 * is open to start.
 */
function RoadStepper({
  road,
  sample,
  next,
  inquiries = [],
}: {
  road: RoadViewStep[];
  sample: boolean;
  next: GreenCardHomeData["next"];
  inquiries?: readonly StepInquiry[];
}) {
  const at = stepAt(road);
  const nowId = at?.id ?? road[0]?.id ?? null;
  const [open, setOpen] = useState<string | null>(nowId);
  const picked = road.find((s) => s.id === open) ?? null;
  // Several steps can be under way at once (an I-140 filed with the I-485): the one the road is at (stepAt) is where
  // the case is, the others are in progress.
  const word = (s: RoadViewStep) =>
    s.state === "now" && s !== at ? "In progress" : sample && s.state === "now" ? "Where the sample case is" : STATE_WORD[s.state];
  const windowOf = (s: RoadViewStep) => next.find((n) => n.label.toLowerCase() === s.name.toLowerCase())?.window ?? null;
  return (
    <div className="mt-5">
      <ol
        aria-label={sample ? "The sample case, step by step" : "Your case, step by step"}
        className="flex flex-col md:grid md:gap-0"
        style={{ gridTemplateColumns: `repeat(${road.length}, minmax(0, 1fr))` }}
      >
        {road.map((s, i) => {
          const isOpen = s.id === open;
          return (
            <li key={s.id} aria-current={s === at ? "step" : undefined} className="relative flex md:block">
              {i > 0 ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute",
                    "left-[21px] -top-1/2 h-full w-[3px] md:left-[-50%] md:top-[21px] md:h-[3px] md:w-full",
                    s.state === "ahead" ? "bg-foreground/20" : "bg-foreground",
                  )}
                />
              ) : null}{" "}
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls="road-step-panel"
                onClick={() => setOpen(isOpen ? null : s.id)}
                className={cn(
                  "relative flex w-full min-h-11 items-start gap-3 p-0 py-2 text-left md:flex-col md:items-center md:gap-2 md:py-0 md:text-center",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "relative z-[1] flex size-11 shrink-0 items-center justify-center border-2 border-foreground transition-shadow",
                    s.state === "done" && "bg-[var(--chart-green)] text-[#141414]",
                    s.state === "now" && "bg-primary text-primary-foreground shadow-hard-sm",
                    s.state === "stopped" && "bg-data-bad text-black",
                    s.state === "ahead" && "bg-card",
                    isOpen && "ring-2 ring-foreground ring-offset-2 ring-offset-background",
                  )}
                >
                  {s.state === "done" ? <CheckIcon className="size-5" weight="bold" /> : null}
                  {s.state === "stopped" ? <XIcon className="size-5" weight="bold" /> : null}
                  {s.state === "now" ? <span className="size-3 bg-foreground" /> : null}
                </span>{" "}
                <span className="min-w-0 md:px-1">
                  <span className={cn("block leading-snug", s.state === "now" ? "font-bold" : "font-semibold")}>
                    <KeepWhole>{s.name}</KeepWhole>
                  </span>{" "}
                  <span className={cn("block text-sm", s.state === "now" ? "font-semibold" : "text-muted-foreground")}>
                    {s.state === "ahead" && windowOf(s) ? windowOf(s) : word(s)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>{" "}
      {picked ? (
        <StepPanel step={picked} word={word(picked)} window={windowOf(picked)} inquiries={inquiries.filter((q) => ROAD_VIEW_STEP[q.step] === picked.id)} />
      ) : null}
    </div>
  );
}

/**
 * One step, opened: what state it's in, each of its dates, its window when it's ahead, and whether its USCIS forms can
 * be asked about yet.
 */
function StepPanel({ step, word, window, inquiries }: { step: RoadViewStep; word: string; window: string | null; inquiries: readonly StepInquiry[] }) {
  return (
    <div id="road-step-panel" className="mt-4 bg-tint p-5">
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-heading text-lg font-bold">
          <KeepWhole>{step.name}</KeepWhole>
        </span>{" "}
        <span className="text-sm text-muted-foreground">{word}</span>
      </p>{" "}
      {step.events.length > 0 ? (
        <dl className="mt-3 grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
          {step.events.map((e) => (
            <div key={`${e.label}-${e.date}`} className="flex items-baseline justify-between gap-3 border-b-2 border-border pb-2">
              <dt className="text-base">
                <KeepWhole>{e.label}</KeepWhole>
              </dt>{" "}
              <dd className="shrink-0 font-mono text-sm">{longDate(e.date) ?? e.date}</dd>
            </div>
          ))}
        </dl>
      ) : step.note || window || step.id !== "visa" ? (
        // The visa step has no dates of its own: it says what it needs, or its window, or nothing.
        <p className="mt-2 text-base text-muted-foreground">
          <KeepWhole>{step.note ?? (window ? `Likely ${window}.` : step.state === "ahead" ? "Not started yet." : "No dates saved for this step yet.")}</KeepWhole>
        </p>
      ) : null}{" "}
      <StepInquiryLines inquiries={inquiries} className="mt-4" />
    </div>
  );
}

/** One number as a tile: its form and number, its status and since when, the line that places it, the rest folded. */
function NumberTile({ n, steps, roadHeading }: { n: HomeNumber; steps: StepTimesDoc | null; roadHeading: "h3" | "h4" }) {
  const since = n.since ? formatAsOf(n.since) ?? n.since : null;
  const visits = n.road?.visits ?? [];
  const approved = n.block?.mix.groups.find((g) => g.key === "approved")?.n ?? 0;
  return (
    <li className="bg-tint p-5">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="border-2 border-foreground bg-card px-2 py-0.5 font-mono text-sm font-bold">
          <KeepWhole>{n.form}</KeepWhole>
        </span>{" "}
        <Link href={n.href} className="link inline-flex min-h-11 items-center font-mono text-base" data-private>
          {n.number}
        </Link>
      </p>{" "}
      {/* With more than one case on the account, the case this number and its line are on. */}
      {n.whose ? (
        <p className="mt-1 text-base text-muted-foreground" data-private={n.whose.named ? true : undefined}>
          <KeepWhole>{onCase(n.whose)}</KeepWhole>
        </p>
      ) : null}{" "}
      <p className="mt-3 flex flex-wrap items-center gap-2 text-lg font-semibold leading-snug">
        {n.grp ? <ReceiptStatusBadge grp={n.grp} /> : null}{" "}
        {/* A status the badge already says in the same word ("Denied") is said once. */}
        {n.grp && n.status && sentenceCase(n.status).toLowerCase() === (SAMPLE_GROUP_WORD[n.grp] ?? n.grp).toLowerCase() ? (
          since ? <span className="text-base font-normal text-muted-foreground">{`since ${since}`}</span> : null
        ) : (
          <span>
            {n.status ? sentenceCase(n.status) : n.kind === "case" ? "Checking with DOL" : "Checking with USCIS"}
            {since ? <span className="text-base font-normal text-muted-foreground">{`, since ${since}`}</span> : null}
          </span>
        )}
      </p>{" "}
      {n.compare ? (
        <p className="mt-2 text-base leading-relaxed">
          <KeepWhole>{n.compare}</KeepWhole>
        </p>
      ) : null}{" "}
      {n.insight ? (
        <p className="mt-2 text-base leading-relaxed text-muted-foreground">
          <KeepWhole>{n.insight}</KeepWhole>
        </p>
      ) : null}{" "}
      <div className="mt-1">
        {visits.length > 1 ? (
          <Fold name="road" summary={`Its road so far: ${visits.length} statuses`}>
            <ReceiptRoad road={receiptRoad(visits)} form={n.form} source={n.road!.source} steps={steps} title="Its road so far" headingAs={roadHeading} />
          </Fold>
        ) : null}{" "}
        {n.block ? (
          <Fold name="block" summary={`Its block, ${n.block.id}: ${formatShareOf(approved, n.block.mix.total)} approved`}>
            <div className="mt-2 max-w-md">
              <BlockMixBar mix={n.block.mix} size="sm" label={`The cases in ${n.block.id} by status`} />{" "}
              <Link href={`/uscis-receipt-blocks/${n.block.id}`} className="mt-2 inline-flex min-h-11 items-center text-sm link">
                Every case around it
              </Link>
            </div>
          </Fold>
        ) : null}
      </div>{" "}
      {/* Silent updates come before a decision; a decided receipt has none left to read. */}
      {n.kind === "receipt" && !["approved", "denied", "withdrawn", "closed", "revoked", "rejected"].includes(n.grp ?? "") ? (
        <Link href="/uscis-account-reader" className="link inline-flex min-h-11 items-center text-sm font-semibold">
          Read its silent updates from your USCIS account
        </Link>
      ) : null}{" "}
      <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
        <BellIcon aria-hidden="true" weight={n.alert === "on" ? "fill" : "regular"} className={cn("size-4 shrink-0", n.alert === "on" && "text-primary-text")} />{" "}
        {n.alert === "on" ? "You get an email when it changes." : n.alert === "pending" ? "Confirm the email we sent to start its alerts." : "No alert on it yet."}
      </p>
    </li>
  );
}

/**
 * One line the person stands in, as a large figure: how many are ahead, DOL's queue month by month where it has one,
 * then the estimate and what it rests on, dated; or, with nothing to place them by, what to add.
 */
function PlaceCard({ p, headingAs: H, said, aheadShown = false }: { p: HomePlace; headingAs: "h3" | "h4"; said: string | null; aheadShown?: boolean }) {
  // The card's first line is its answer and leads; once the card above has said it, what's left is how it was counted,
  // and none of that is set in bold.
  const kept = p.lines.filter((l) => l !== said);
  const lead = kept[0] !== undefined && kept[0] === p.lines[0] ? kept[0] : undefined;
  const rest = lead === undefined ? kept : kept.slice(1);
  const queue = !!p.months && p.months.length > 0;
  return (
    <article className="object flex flex-col p-5 sm:p-6" data-place={p.key}>
      <H className="font-heading text-lg font-bold">
        <KeepWhole>{p.title}</KeepWhole>
      </H>{" "}
      {/* The answer card above already says how many are ahead: said once. */}
      {p.ahead && !queue && !aheadShown ? (
        <p className="mt-3">
          <span className="block font-heading text-4xl font-bold leading-none tabular-nums">{p.ahead.figure}</span>{" "}
          <span className="mt-2 block text-base">{p.ahead.words}</span>
        </p>
      ) : null}{" "}
      {queue ? <QueueBar rows={p.months!} perDay={p.perDay ?? null} className="mt-4" /> : null}{" "}
      {lead ? (
        <p className={p.ahead || p.months ? "mt-4 text-base font-semibold leading-relaxed" : "mt-3 text-base leading-relaxed"}>
          <KeepWhole>{lead}</KeepWhole>
        </p>
      ) : null}{" "}
      {rest.map((l) => (
        <Fragment key={l}>
          {" "}
          <p className="mt-2 text-sm text-muted-foreground">
            <KeepWhole>{l}</KeepWhole>
          </p>
        </Fragment>
      ))}{" "}
      <p className="mt-auto pt-3 text-sm">
        <Link href={p.href} className="link inline-flex min-h-11 items-center font-semibold">
          {p.href.startsWith("/cases/") ? "Your case's estimate, in full" : p.href === "/visa-bulletin" ? "The visa bulletin" : "The green card line, in full"}
        </Link>
      </p>
    </article>
  );
}

/** People like you: the share of their month decided, drawn as a bar with them in it, then every source named. */
function Peers({ peers, headingAs: Sub, whose = null }: { peers: NonNullable<GreenCardHomeData["peers"]>; headingAs: "h2" | "h3"; whose?: CaseName | null }) {
  const decided = peers.share === null ? null : Math.round(Math.min(1, Math.max(0, peers.share)) * 100);
  const yoursDecided = peers.standing === "ahead" || peers.standing === "decided";
  // The person's own side of the bar, in lime: the house colour for "you". The sentence under it says the same in words.
  const you = (
    <>
      {" "}
      <span className="border-2 border-foreground bg-primary px-1.5 text-primary-foreground">You</span>
    </>
  );
  return (
    <section aria-labelledby="people-like-you" data-tour="gc-peers">
      <Sub id="people-like-you" className="font-heading text-xl font-bold">
        People like you
      </Sub>{" "}
      <ForCase whose={whose} />{" "}
      {decided === null ? null : (
        <div aria-hidden="true" className="mt-4">
          <div className="flex h-5 border-2 border-foreground">
            <span className="bg-[var(--chart-green)]" style={{ width: `${decided}%` }} />{" "}
            <span className="flex-1 bg-[var(--chart-yellow)]" />
          </div>{" "}
          <div className="mt-1.5 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm font-semibold">
            <span data-peer-side="decided">
              Decided
              {yoursDecided ? you : null}
            </span>{" "}
            <span data-peer-side="waiting">
              Still waiting
              {peers.standing === "waiting" ? you : null}
            </span>
          </div>
        </div>
      )}{" "}
      <p className="mt-3 text-base leading-relaxed">
        <KeepWhole>{peers.line}</KeepWhole>
      </p>{" "}
      {peers.rows.length > 0 ? (
        <dl className="mt-4 space-y-3">
          {peers.rows.map((r) => (
            <div key={r.kind} data-source-kind={r.kind} className="border-l-2 border-border pl-3">
              <dt className="text-sm font-bold">{KIND_LABELS[r.kind]}</dt>{" "}
              <dd className="text-sm leading-relaxed text-muted-foreground">
                <KeepWhole>{r.text}</KeepWhole>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}{" "}
      <p className="mt-3 text-sm">
        <Link href={peers.href} className="link inline-flex min-h-11 items-center font-semibold">
          All the figures
        </Link>
      </p>
    </section>
  );
}

/** What DOL did this week with the cases of the employer on the road (GreenCardHomeData.employer). */
function EmployerWeek({ employer, headingAs: Sub, whose = null }: { employer: NonNullable<GreenCardHomeData["employer"]>; headingAs: "h2" | "h3"; whose?: CaseName | null }) {
  return (
    <section aria-labelledby="your-employer">
      <Sub id="your-employer" className="font-heading text-xl font-bold">
        Your employer this week
      </Sub>{" "}
      <ForCase whose={whose} />{" "}
      <ul className="mt-3 space-y-2 text-base leading-relaxed" data-private>
        {employer.lines.map((line) => (
          <li key={line}>
            <KeepWhole>{line}</KeepWhole>{" "}
          </li>
        ))}
      </ul>{" "}
      {employer.href ? (
        <p className="mt-2 text-sm">
          <Link href={employer.href} className="link inline-flex min-h-11 items-center font-semibold">
            Every PERM decision for <span data-private>{employer.name}</span>
          </Link>
        </p>
      ) : null}
    </section>
  );
}

/** One alert as a chip: what it follows, and each channel that reaches the person, lit when on. */
function AlertChip({ a }: { a: HomeAlert }) {
  const channels = [
    { on: a.email, Icon: EnvelopeSimpleIcon, name: "Email" },
    { on: a.phone, Icon: DeviceMobileIcon, name: "Phone" },
    { on: a.telegram, Icon: TelegramLogoIcon, name: "Telegram" },
  ];
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-tint px-4 py-3 [&>*]:min-w-0">
      {/* An alert is named by what it follows: a receipt or case number, an employer. */}
      <Link href={a.href} className="link inline-flex min-h-11 items-center font-semibold" data-private>
        <KeepWhole>{a.label}</KeepWhole>
      </Link>{" "}
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        <span aria-hidden="true" className="flex items-center gap-1">
          {channels.map(({ on, Icon, name }) => (
            <Icon key={name} weight={on ? "fill" : "regular"} className={cn("size-4", on ? "text-foreground" : "opacity-40")} />
          ))}
        </span>{" "}
        <span>{channelWords(a)}</span>
      </span>
    </li>
  );
}

/** Which case a section's lines are for, under its heading, when the account holds more than one. */
function ForCase({ whose, className }: { whose: CaseName | null | undefined; className?: string }) {
  if (!whose) return null;
  return (
    <p className={cn("mt-1 text-base text-muted-foreground", className)} data-private={whose.named ? true : undefined} data-for-case="">
      <KeepWhole>{forCase(whose)}</KeepWhole>
    </p>
  );
}

/** A fold that looks like one: a caret that turns when it opens, the whole line a 44px target. */
function Fold({ summary, name, children }: { summary: string; name: string; children: ReactNode }) {
  return (
    <details className="group" data-fold={name}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        <CaretRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 group-open:rotate-90" />
        <KeepWhole>{summary}</KeepWhole>
      </summary>
      {children}
    </details>
  );
}

/** DOL prints its statuses in capitals ("ANALYST REVIEW"): read as a sentence. USCIS's own words keep their case. */
function sentenceCase(status: string): string {
  return status === status.toUpperCase() ? status.charAt(0) + status.slice(1).toLowerCase() : status;
}
