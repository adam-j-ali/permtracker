"use client";

import { Fragment, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowDownIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  BellIcon,
  CheckIcon,
  PlusIcon,
  SignpostIcon,
  XIcon,
  CaretDownIcon,
} from "@phosphor-icons/react";

import { ChartTips } from "@/components/data/ChartTips";
import { QueueBar } from "@/components/cases/detail/QueueBar";
import { StepInquiryLines } from "@/components/cases/detail/StepInquiryLines";
import { ROAD_VIEW_STEP, type StepInquiry } from "@/lib/caseInquiry";
import { Badge } from "@/components/ui/badge";
import { ReceiptCadenceLine } from "@/components/uscis/ReceiptCadenceLine";
import { ReceiptStatusBadge } from "@/components/receipts/ReceiptParts";
import { ApprovedBar } from "@/components/uscis/BlockMixBar";
import { StepDaysTable } from "@/components/data/StepDaysTable";
import { ReceiptRoad } from "@/components/uscis/ReceiptRoad";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox } from "@/components/ui/time-frame";
import { longDate, monthTick, monthYear, shortDate } from "@convex/lib/months";
import { MiddleHalfBar } from "@/components/community/MiddleHalfBar";
import { NvcOwnMore } from "@/components/consular/NvcOwnMore";
import { WindowBar } from "@/components/data/WindowBar";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { LineChart } from "@/components/numbers/LineChart";
import {
  cutoffLine,
  gapHistory,
  linePicture,
  lineWords,
  peerHistogram,
  spreadPicture,
  spreadWords,
  type Anchor,
  type FinalActionReading,
  type PeerBar,
  type PeerHistogram,
  type PeerSpread,
} from "@/lib/greenCard/pictures";
import type { Moved } from "@/lib/greenCard/sinceLastLook";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatShareOf } from "@/lib/format";
import { nextLine, openingLine, type GreenCardHomeData, type HomeNumber, type HomePlace } from "@/lib/greenCard/home";
import { KIND_LABELS } from "@/lib/caseStepEstimates";
import { stepAt, type RoadViewStep } from "@/lib/caseRoadView";
import { receiptRoad, type StepTimesDoc } from "@/lib/uscisSteps";
import { SAMPLE_GROUP_WORD } from "@/lib/uscisSample";
import { cn } from "@/lib/utils";
import { readFigure } from "@/lib/greenCard/sinceLastLook";
import { useSinceLastLook } from "@/components/greenCard/useSinceLastLook";
import { AlertList, alertsLine } from "@/components/greenCard/YourAlerts";
import { MilestoneCard, useMilestone } from "@/components/greenCard/MilestoneCard";
import { stepPicture } from "@/lib/dayPictures";
import { forCase, onCase, type CaseName } from "@/lib/myCase/whose";
import { CardPicture } from "@/components/ui/page-picture";
import { APP_PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";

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
  const sample = data.sample === true;
  // A step on the person's own road that cleared since they last looked: never on a sample road.
  const { milestone, close } = useMilestone(sample ? null : roadKey, data.road);
  const next = nextLine(data.next[0]);
  const places = data.places ?? [];
  // What the line and the month did since the person last looked, kept in this browser (never on a sample road). Read
  // once here: the hero shows the line's move, and the month's goes with whichever part shows the month's share.
  const permPlace = dolPlace(data);
  const moves = useSinceLastLook(sample ? null : data.numbers.map((n) => n.number), {
    ahead: permPlace?.ahead ? readFigure(permPlace.ahead.figure) : null,
    decided: decidedOf(data.peers),
  });
  // The same note under every next step ("Add your preference category ...") is said once, under the list.
  const notes = data.next.map((s) => s.note).filter((n): n is string => !!n);
  const sharedNote =
    data.next.length > 1 && notes.length === data.next.length && new Set(notes).size === 1 ? notes[0]!.replace(/\bthis step\b/, "these steps") : null;
  // A road through DOL can add a PERM case; a family or asylum road only USCIS receipts.
  const dolRoad = data.road.some((s) => s.id === "pwd" || s.id === "perm");
  // A finished road asks for nothing: no number to add, no alert to start.
  const finished = data.road.length > 0 && data.road.every((s) => s.state === "done");
  const showNumbers = data.numbers.length > 0 || !finished;
  // What holds for every number is said once for the list, never on each of them.
  const allFollowed = data.numbers.length > 1 && data.numbers.every((n) => n.alert === "on");
  const undecided = data.numbers.filter(isUndecided).length;
  const showAlerts = data.alerts.length > 0 || !finished;
  // Under the journey map, which says the road is done, a finished road with nothing of its own to show adds nothing.
  const rest = showNumbers || showAlerts || !!data.doNow || !!data.peers || !!data.employer || data.next.length > 0 || places.length > 0;
  if (mapAbove && finished && !rest && !milestone) return null;
  // With no answer to head, the parts below stand on their own headings.
  const headed = !!milestone || !heroIsEmpty(data, mapAbove);
  const Sub = headingAs === "h1" || !headed ? "h2" : "h3";
  const Inner = Sub === "h2" ? "h3" : "h4";
  return (
    <div className="space-y-12">
      {/* The heading sits with its answer card, closer than the blocks after it. */}
      {headed ? (
      <div className="space-y-5">
      <header>
        <div className="flex flex-wrap items-center gap-3">
          {/* The page's own title only when it is one: under the journey it's a section among sections. */}
          <Top className={Top === "h1" ? APP_PAGE_TITLE : SECTION_TITLE}>Your case</Top>{" "}
          {sample ? (
            <Badge variant="outline" className="border-dashed font-normal">
              Sample
            </Badge>
          ) : null}
        </div>{" "}
        {sample ? (
          <p className="mt-2 flex max-w-2xl flex-wrap items-center gap-x-4 text-base text-muted-foreground">
            <span>{dolRoad ? "Add a USCIS receipt or your PERM case below, and this becomes your own road." : "Add a USCIS receipt below, and this becomes your own road."}</span>{" "}
            {onTour ? (
              <button type="button" onClick={onTour} className="link inline-flex min-h-11 items-center gap-1.5 font-semibold">
                <SignpostIcon aria-hidden="true" weight="bold" className="size-4" /> Take a short tour
              </button>
            ) : null}
          </p>
        ) : null}
      </header>{" "}

      {milestone ? <MilestoneCard m={milestone} showNext={false} onClose={close} headingAs={Sub} /> : null}{" "}

      <Hero data={data} next={next} sample={sample} withRoad mapAbove={mapAbove} moves={moves} />
      </div>
      ) : null}{" "}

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
          <Sub id="your-place" className={SECTION_TITLE}>
            Your place in line
          </Sub>{" "}
          <ForCase whose={data.whose} />{" "}
          <div className={cn("mt-5 grid grid-cols-1 gap-5 [&>*]:min-w-0", places.length > 1 && "md:grid-cols-2")}>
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
            {allFollowed ? (
              <p className="mt-2 flex items-center gap-2 text-base text-muted-foreground">
                <BellIcon aria-hidden="true" weight="fill" className="size-4 shrink-0 text-primary-text" /> You get an email when any of them changes.
              </p>
            ) : null}{" "}
            {data.numbers.length > 0 ? (
              <ul className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 [&>*]:min-w-0 [&>li:only-child]:col-span-full">
                {data.numbers.map((n) => (
                  <NumberTile key={n.key} n={n} steps={steps} roadHeading={Inner} followSaid={allFollowed} readerSaid={undecided > 1} />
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
            {undecided > 1 ? (
              <p className="mt-3">
                <Link href="/uscis-account-reader" className="link inline-flex min-h-11 items-center text-base font-semibold">
                  Read their silent updates from your USCIS account
                </Link>
              </p>
            ) : null}{" "}
            {data.numbers.some((n) => n.kind !== "case") ? <ReceiptCadenceLine className="mt-3 text-base leading-relaxed" /> : null}{" "}
            <p className="mt-4">
              <Link href="/cases/new" className="inline-flex min-h-11 items-center gap-2 font-semibold link">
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
          {data.peers ? (
            <Peers peers={data.peers} headingAs={Sub} whose={data.whose} moved={mapAbove ? moves.decided : undefined} step={data.now.stepName} />
          ) : null}{" "}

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
              // The numbers above already say which of them are followed, so the list waits behind its count.
              <Fold name="alerts" summary={<span data-private>{keepWhole(alertsLine(data.alerts, data.numbers))}</span>}>
                <AlertList alerts={data.alerts} dolRoad={dolRoad} />
              </Fold>
            ) : (
              <AlertList alerts={data.alerts} dolRoad={dolRoad} />
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}

/** The person's place in DOL's line, for the step they're at. */
const dolPlace = (data: GreenCardHomeData) => (data.places ?? []).find((p) => p.key === "perm" || p.key === "pwd");

/** Under the journey map, which has the step and its days, the answer card may have nothing left to say. */
function heroIsEmpty(data: GreenCardHomeData, mapAbove: boolean): boolean {
  const place = dolPlace(data);
  return mapAbove && !data.nowLine && !place?.ahead && !place?.behind && !place?.lines.length && !data.inquiries?.length;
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
  moves = {},
}: {
  data: GreenCardHomeData;
  next: string | null;
  sample: boolean;
  withRoad?: boolean;
  mapAbove?: boolean;
  /** What the figures did since the person last looked (useSinceLastLook, read once by the home). */
  moves?: Record<string, Moved | undefined>;
}) {
  // The step the road is at: the furthest of several under way (stepAt).
  const atStep = stepAt(data.road);
  const at = atStep ? data.road.indexOf(atStep) : -1;
  const perm = dolPlace(data);
  const decided = decidedOf(data.peers);
  // Under the journey map each part is said once: the map has the days, "People like you" the month's share and its
  // move, and "What's next" the next step with its window.
  const figures = [
    data.now.days !== null && !mapAbove ? { figure: data.now.days.toLocaleString("en-US"), words: data.now.days === 1 ? "day in" : "days in" } : null,
    perm?.ahead ? { figure: perm.ahead.figure, words: perm.ahead.words, moved: moves.ahead } : null,
    perm?.behind ? { figure: perm.behind.figure, words: perm.behind.words } : null,
    decided !== null && !mapAbove ? { figure: `${decided}%`, words: "of your filing month decided", moved: moves.decided } : null,
  ].filter((f): f is { figure: string; words: string; moved?: Moved } => f !== null);
  const nextShown = mapAbove ? null : next;
  // Under the map the hero has no opening line, so its answer is labelled with the step it's about.
  const nowStep = at >= 0 ? data.road[at]! : null;
  // Whether each pending USCIS step can be asked about yet: in the step's own panel under the road when the road is
  // drawn here, and in this card when the journey map stands above it.
  const stepper = withRoad && !mapAbove;
  const inquiries = data.inquiries ?? [];
  const heroInquiries = stepper ? [] : inquiries;
  if (heroIsEmpty(data, mapAbove)) return null;
  return (
    <section
      aria-label={sample ? "Where the sample case is" : "Where you are"}
      className="object object-mine @container p-5 sm:p-7"
      {...(withRoad ? { "data-answer": "", ...(mapAbove ? {} : { "data-tour": "gc-road" }) } : {})}
    >
      {nowStep ? <CardPicture name={stepPicture({ key: nowStep.id, name: nowStep.name })} /> : null}{" "}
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
      {data.nowLine && data.nowWindow ? <WindowBar w={data.nowWindow} today={data.nowWindow.today} className="mt-4 max-w-3xl" /> : null}{" "}
      {data.nowLine && data.nvc ? (
        <div className="mt-3">
          <NvcOwnMore own={data.nvc} />
        </div>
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
        <dl className={cn("mt-6 grid gap-2 sm:gap-3", figures.length === 1 ? "grid-cols-1 sm:max-w-xs" : figures.length === 2 ? "grid-cols-2" : figures.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-3")}>
          {figures.map((f, i) => (
            <div key={f.words} className={cn("flex flex-col-reverse bg-tint p-3 sm:p-4", figures.length === 3 && i === 2 && "col-span-2 sm:col-span-1")}>
              {f.moved ? (
                <dd className={cn("mt-1 flex items-center gap-1 text-sm font-semibold", movedTone(f.moved))}>
                  <MovedWords moved={f.moved} />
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
                    {s.state === "ahead" && windowOf(s)
                      ? windowOf(s)
                      : s.state === "done" && s.ended
                        ? `Done ${shortDate(s.ended) ?? s.ended}`
                        : word(s)}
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

/** A receipt USCIS hasn't decided: silent updates come before a decision, and a decided one has none left to read. */
function isUndecided(n: HomeNumber): boolean {
  return n.kind === "receipt" && !["approved", "denied", "withdrawn", "closed", "revoked", "rejected"].includes(n.grp ?? "");
}

/** One number as a tile: its form and number, its status and since when, the line that places it, the rest folded. */
function NumberTile({
  n,
  steps,
  roadHeading,
  followSaid,
  readerSaid,
}: {
  n: HomeNumber;
  steps: StepTimesDoc | null;
  roadHeading: "h3" | "h4";
  /** The list already says every number is followed. */
  followSaid: boolean;
  /** The list already offers the silent updates. */
  readerSaid: boolean;
}) {
  const since = n.since ? formatAsOf(n.since) ?? n.since : null;
  const visits = n.road?.visits ?? [];
  const approved = n.block?.mix.groups.find((g) => g.key === "approved")?.n ?? 0;
  return (
    <li className="bg-tint p-4 sm:p-5">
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
          <Fold name="road" summary={`Its timeline: ${visits.length} statuses`}>
            <ReceiptRoad road={receiptRoad(visits)} form={n.form} source={n.road!.source} steps={steps} title="Its timeline" headingAs={roadHeading} />
          </Fold>
        ) : null}{" "}
        {n.block ? (
          <Fold name="block" summary={`Its block, ${n.block.id}: ${formatShareOf(approved, n.block.mix.total)} approved`}>
            <div className="mt-2 max-w-md">
              <ApprovedBar mix={n.block.mix} label={`The cases in ${n.block.id}`} />{" "}
              <Link href={`/uscis-receipt-blocks/${n.block.id}`} className="mt-2 inline-flex min-h-11 items-center text-sm link">
                Every case around it
              </Link>
            </div>
          </Fold>
        ) : null}
      </div>{" "}
      {isUndecided(n) && !readerSaid ? (
        <Link href="/uscis-account-reader" className="link inline-flex min-h-11 items-center text-sm font-semibold">
          Read its silent updates from your USCIS account
        </Link>
      ) : null}{" "}
      {followSaid ? null : (
        <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
          <BellIcon aria-hidden="true" weight={n.alert === "on" ? "fill" : "regular"} className={cn("size-4 shrink-0", n.alert === "on" && "text-primary-text")} />{" "}
          {n.alert === "on" ? "You get an email when it changes." : n.alert === "pending" ? "Confirm the email we sent to start its alerts." : "No alert on it yet."}
        </p>
      )}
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
      {p.key === "line" && p.bulletin ? <LineBar r={p.bulletin} /> : null}{" "}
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
          {p.href.startsWith("/cases/")
            ? "Your case's estimate, in full"
            : p.href === "/visa-bulletin"
              ? "The visa bulletin"
              : p.href.startsWith("/visa-bulletin/")
                ? "This line in the visa bulletin"
                : "Visa availability, in full"}
        </Link>
      </p>
    </article>
  );
}

/**
 * People like you: the share of their month decided, drawn as a bar with them in it, or, for a step people reported,
 * their days among everyone's; then every source named.
 */
function Peers({
  peers,
  headingAs: Sub,
  whose = null,
  moved,
  step = null,
}: {
  peers: NonNullable<GreenCardHomeData["peers"]>;
  /** The step the group is at ("the I-140"), for the table's row. */
  step?: string | null;
  headingAs: "h2" | "h3";
  whose?: CaseName | null;
  /** The month's share since the person last looked, where this part is the one showing it (under the journey map). */
  moved?: Moved;
}) {
  const decided = peers.share === null ? null : Math.round(Math.min(1, Math.max(0, peers.share)) * 100);
  const yoursDecided = peers.standing === "ahead" || peers.standing === "decided";
  // Where the person is, in the house colour for "you", beside the bar.
  const yours = peers.standing === "waiting" ? "You're still waiting" : yoursDecided ? "Yours is decided" : null;
  return (
    <section aria-labelledby="people-like-you" data-tour="gc-peers">
      <Sub id="people-like-you" className="font-heading text-xl font-bold">
        People like you
      </Sub>{" "}
      <ForCase whose={whose} />{" "}
      {peers.spread ? <PeerSpreadChart s={peers.spread} step={step} /> : null}{" "}
      {decided === null || peers.spread ? null : (
        <div className="mt-4">
          <ChartTips label="How much of your filing month is decided">
            <div role="img" aria-label={`${decided}% decided, ${100 - decided}% still waiting`} data-tip={`${decided}% decided\n${100 - decided}% still waiting`} className="relative flex h-9 border-2 border-foreground">
              <span className="bg-[var(--chart-green)]" style={{ width: `${decided}%` }} />{" "}
              <span className="flex-1 bg-[var(--chart-yellow)]" />{" "}
              <span aria-hidden="true" className="absolute inset-y-0 left-2 flex items-center text-base font-bold text-black">{`${decided}% decided`}</span>
            </div>
          </ChartTips>{" "}
          {yours ? (
            <p className="mt-2 text-sm font-semibold" data-peer-side={peers.standing === "waiting" ? "waiting" : "decided"}>
              <span className="border-2 border-foreground bg-primary px-1.5 text-primary-foreground">{yours}</span>
            </p>
          ) : null}
        </div>
      )}{" "}
      <p className="mt-3 text-base leading-relaxed">
        <KeepWhole>{peers.line}</KeepWhole>
      </p>{" "}
      {moved ? (
        <p className={cn("mt-1 flex items-center gap-1 text-sm font-semibold", movedTone(moved))}>
          <MovedWords moved={moved} />
        </p>
      ) : null}{" "}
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

/** The month's decided share as a whole percent, read off the sentence that says it ("62% of ..."); null without one. */
function decidedOf(peers: GreenCardHomeData["peers"]): number | null {
  const m = peers ? /^(\d{1,3})%/.exec(peers.line) : null;
  return m ? Number(m[1]) : null;
}

/** A figure's move coloured by whether it's good for the person; grey when it's neither. */
const movedTone = (m: Moved) => (m.good === true ? "text-data-good-ink" : m.good === false ? "text-data-bad-ink" : "text-muted-foreground");

function MovedWords({ moved }: { moved: Moved }) {
  return (
    <>
      {moved.up === true ? <ArrowUpIcon aria-hidden="true" weight="bold" className="size-3.5 shrink-0" /> : null}
      {moved.up === false ? <ArrowDownIcon aria-hidden="true" weight="bold" className="size-3.5 shrink-0" /> : null}
      {moved.words}
    </>
  );
}

/** A label pinned to its mark on a bar: from the mark rightward, centred on it, or up to it, so it stays on the bar. */
const ANCHOR: Record<Anchor, string> = { start: "", middle: "-translate-x-1/2", end: "-translate-x-full" };

/** The person's own mark on a bar: a lime post with an ink edge, taller than the bar so it reads above any band or tick. */
function YouPost({ at }: { at: number }) {
  return <span className="absolute -inset-y-2 w-1.5 -translate-x-1/2 border-2 border-foreground bg-primary" style={{ left: `${at}%` }} />;
}

/** The "You" chip, on its mark's spot above or below a bar. */
function YouChip({ at, anchor, children }: { at: number; anchor: Anchor; children?: ReactNode }) {
  return (
    <span className={cn("absolute flex items-center gap-1.5 whitespace-nowrap", ANCHOR[anchor])} style={{ left: `${at}%` }}>
      <span className="border-2 border-foreground bg-primary px-1.5 text-sm font-bold text-primary-foreground">You</span>{" "}
      {children}
    </span>
  );
}

/**
 * The person's days among the people who reported the same step: the middle half of everyone's as a band, the median
 * as a tick (the timelines page's own bar, MiddleHalfBar) and their own day as a lime "You", on one scale of days.
 */
function PeerSpreadChart({ s, step = null }: { s: PeerSpread; step?: string | null }) {
  const h = peerHistogram(s.bins, s.days);
  if (h) return <PeerHistogramChart h={h} days={s.days} step={step} />;
  const p = spreadPicture(s);
  const pct = (d: number) => `${p.at(d)}%`;
  return (
    <div className="mt-4">
      <p className="sr-only">{spreadWords(s)}</p>{" "}
      <div aria-hidden="true">
        <div className="relative h-8">
          <YouChip at={p.you} anchor={p.youAnchor} />
        </div>{" "}
        <MiddleHalfBar s={s} pct={pct}>
          <YouPost at={p.you} />
        </MiddleHalfBar>{" "}
        <div className="mt-2 flex justify-between font-mono text-sm text-muted-foreground">
          <span>0</span>{" "}
          <span>{`${p.top.toLocaleString("en-US")} days`}</span>
        </div>{" "}
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-5 border-x-2 border-data-info-ink bg-chart-blue" /> Middle half
          </span>{" "}
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-4 w-[3px] bg-foreground" />{" "}
            <span>
              {"Half by day "}
              <span className="font-mono">{s.median.toLocaleString("en-US")}</span>
            </span>
          </span>
        </div>
      </div>{" "}
      {/* The same figures to read at a glance: the person's days so far against people's usual and slower days. */}
      <StepDaysTable
        caption={`Days from filing${step ? `, ${step}` : ""}`}
        rows={[{ name: step ? step.replace(/^the /i, "").replace(/^./, (c) => c.toUpperCase()) : "This step", days: s.days, median: s.median, p75: s.p75 }]}
      />
    </div>
  );
}

/**
 * How long people's same step took, as bars a reader already knows: one bar per span of days, its height the people who
 * took that long, the person's own bar in lime (lime marks you). The answer comes first in one sentence; each bar's tip
 * and the table under it carry the exact counts.
 */
function PeerHistogramChart({ h, days, step }: { h: PeerHistogram; days: number; step: string | null }) {
  const span = (b: PeerBar) => (b.to === null ? `${formatInt(b.from)} days or more` : `${formatInt(b.from)} to ${formatInt(b.to)} days`);
  const columns: Column[] = h.bars.map((b) => ({
    key: String(b.from),
    label: span(b),
    value: b.n,
    now: b.you,
    tip: [span(b), `${formatInt(b.n)} ${b.n === 1 ? "person" : "people"}`, ...(b.you ? [`You're here, at day ${formatInt(days)}`] : [])].join("\n"),
  }));
  const last = h.bars[h.bars.length - 1]!;
  return (
    <div className="mt-4">
      <p className="text-base font-semibold" data-answer="">
        {h.words}
      </p>{" "}
      <ColumnChart
        className="mt-3"
        columns={columns}
        label={`How long ${step ?? "this step"} took for ${formatInt(h.total)} people, in days from filing`}
        first="Day 0"
        last={`${formatInt(last.from)}+ days`}
        unit="people"
        showMax={false}
      />{" "}
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-3 w-4 border-2 border-foreground bg-primary" /> You
        </span>{" "}
        <span>Each bar: people who took that many days</span>
      </p>
    </div>
  );
}

/**
 * The priority date against this month's Final Action cutoff: dates the cutoff has reached in green, dates still
 * waiting in yellow (the status colours), the cutoff as an ink tick and the person's date as a lime "You". The verdict
 * is said first, in words: current, or how far behind.
 */
function LineBar({ r }: { r: FinalActionReading }) {
  const pic = linePicture(r);
  if (!pic) return null;
  const reached = pic.kind === "open" ? 100 : pic.cutoff;
  return (
    <div className="mt-3">
      <p className={cn("font-heading text-lg font-bold", pic.current ? "text-data-good-ink" : "text-data-warn-ink")}>{pic.words}</p>{" "}
      <p className="sr-only">{lineWords(r, pic)}</p>{" "}
      <div aria-hidden="true" className="mt-1">
        <div className="relative h-7 text-sm">
          {pic.kind === "date" ? (
            <span className={cn("absolute bottom-1 whitespace-nowrap", ANCHOR[pic.cutoffAnchor])} style={{ left: `${pic.cutoff}%` }}>
              {"Cutoff "}
              <span className="font-mono">{pic.cutoffDay}</span>
            </span>
          ) : (
            <span className="absolute bottom-1 left-0">Every date is current</span>
          )}
        </div>{" "}
        <div className="relative h-5 border border-input">
          <span className="absolute inset-y-0 left-0 bg-[var(--chart-green)]" style={{ width: `${reached}%` }} />{" "}
          <span className="absolute inset-y-0 right-0 bg-[var(--chart-yellow)]" style={{ width: `${100 - reached}%` }} />{" "}
          {pic.kind === "date" ? (
            <span className="absolute -inset-y-1 w-[3px] -translate-x-1/2 bg-foreground ring-2 ring-card" style={{ left: `${pic.cutoff}%` }} />
          ) : null}{" "}
          <YouPost at={pic.you} />
        </div>{" "}
        {pic.kind === "date" ? (
          <div className="mt-1 flex justify-between gap-4 text-sm font-semibold">
            <span>Reached by the cutoff</span>{" "}
            <span>Still waiting</span>
          </div>
        ) : null}{" "}
        <div className="relative mt-3 h-7">
          <YouChip at={pic.you} anchor={pic.youAnchor}>
            <span className="font-mono text-sm">{shortDate(r.priorityDate) ?? r.priorityDate}</span>
          </YouChip>
        </div>{" "}
        <p className="mt-1 text-sm text-muted-foreground">{`Final Action chart, ${monthYear(r.bulletinMonth) ?? "newest"} bulletin`}</p>
      </div>{" "}
      <GapColumns r={r} />
    </div>
  );
}

/** The bulletins the gap's chart shows until the reader picks another span. */
const GAP_SPAN = 24;

/**
 * The gap between the priority date and the cutoff over the line's last bulletins (gapHistory): a column a bulletin,
 * its height the months still behind, so a closing gap reads as falling columns. Unavailable and missing months are
 * outlines, never zero. Said first in one sentence; the chart's own table reads every month.
 */
function GapColumns({ r }: { r: FinalActionReading }) {
  const [span, setSpan] = useState(String(GAP_SPAN));
  const all = r.history ?? [];
  // Six dated bulletins in the usual two years, or nothing to show and nothing to pick.
  if (gapHistory({ ...r, history: all.slice(-GAP_SPAN) }).filter((p) => p.behind !== null).length < 6) return null;
  const shown = span === "all" ? r : { ...r, history: all.slice(-Number(span)) };
  const points = gapHistory(shown);
  const read = points.filter((p) => p.behind !== null);
  const picker =
    all.length > 12 ? (
      <div className="flex">
        <ChoiceBox label="Time shown" value={span} onChange={setSpan}>
          <option value="12">{"Last 12 months "}</option>
          <option value={String(GAP_SPAN)}>{"Last 2 years "}</option>
          {all.length > 60 ? <option value="60">{"Last 5 years "}</option> : null}
          {all.length > GAP_SPAN ? <option value="all">{"Every bulletin we hold "}</option> : null}
        </ChoiceBox>
      </div>
    ) : null;
  if (read.length === 0) {
    return (
      <div className="mt-5 space-y-3 border-t border-border pt-4">
        {picker}{" "}
        <p className="text-base">No bulletin in that time prints a cutoff to compare.</p>
      </div>
    );
  }
  const first = read[0]!;
  const last = read[read.length - 1]!;
  const months = (n: number) => `${formatInt(Math.round(n))} ${Math.round(n) === 1 ? "month" : "months"}`;
  const change = last.behind! - first.behind!;
  const said =
    last.behind === 0
      ? `Your date is reached in the ${monthYear(last.month) ?? last.month} bulletin.`
      : Math.abs(change) < 1
        ? `The gap has held at about ${months(last.behind!)} since ${monthYear(first.month) ?? first.month}.`
        : `The gap ${change < 0 ? "closed" : "grew"} by ${months(Math.abs(change))} since ${monthYear(first.month) ?? first.month}, to ${months(last.behind!)}.`;
  const columns: Column[] = points.map((p, i) => ({
    key: p.month,
    label: monthYear(p.month) ?? p.month,
    value: Math.round(p.behind ?? 0),
    gap: p.behind === null,
    now: i === points.length - 1,
    tip: `${monthYear(p.month) ?? p.month}\n${
      p.state === "unavailable" ? "Unavailable" : p.state === "missing" ? "No cell this month" : p.behind === 0 ? "Your date is reached" : `${months(p.behind!)} behind`
    }`,
  }));
  // The cutoff date month by month, a line that climbs as the line moves: a large gap moving a little reads flat as
  // columns from zero, but a cutoff moving 14 months in two years reads as a rise. Columns when no month prints a date.
  const line = cutoffLine(shown);
  if (line) {
    return (
      <div className="mt-5 border-t border-border pt-4">
        {picker}{" "}
        <p className={cn("text-base font-semibold", picker && "mt-3")}>{said}</p>{" "}
        <LineChart
          points={line.points}
          label="The Final Action cutoff for your line, each bulletin"
          noun=""
          valueName="Cutoff"
          format={(v) => shortDate(new Date(Math.round(v) * 86_400_000).toISOString().slice(0, 10)) ?? ""}
          axisFormat={(v) => monthTick(new Date(Math.round(v) * 86_400_000).toISOString().slice(0, 7)) ?? ""}
          minWidth="min-w-0"
          xTicks={3}
          surface="card"
          dateLabel={(d) => monthTick(d.slice(0, 7)) ?? d}
          className="mt-3"
        />{" "}
        <p className="mt-2 text-sm text-muted-foreground">{line.words}</p>
      </div>
    );
  }
  return (
    <div className="mt-5 border-t border-border pt-4">
      {picker}{" "}
      <p className={cn("text-base font-semibold", picker && "mt-3")}>{said}</p>{" "}
      <ColumnChart
        columns={columns}
        label="Months your priority date sat behind the Final Action cutoff, each bulletin"
        first={monthTick(points[0]!.month) ?? points[0]!.month}
        last={monthTick(points[points.length - 1]!.month) ?? points[points.length - 1]!.month}
        unit="months behind"
        tone="yellow"
        height="h-24 sm:h-28"
        showMax={false}
        gapKey="Unavailable, or no cell, that month"
        className="mt-3"
      />
    </div>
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
function Fold({ summary, name, children }: { summary: ReactNode; name: string; children: ReactNode }) {
  return (
    <details className="group" data-fold={name}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        <CaretDownIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 group-open:rotate-180 transition-transform duration-200 motion-reduce:transition-none" />
        {keepWhole(summary)}
      </summary>
      {children}
    </details>
  );
}

/** DOL prints its statuses in capitals ("ANALYST REVIEW"): read as a sentence. USCIS's own words keep their case. */
export function sentenceCase(status: string): string {
  return status === status.toUpperCase() ? status.charAt(0) + status.slice(1).toLowerCase() : status;
}
