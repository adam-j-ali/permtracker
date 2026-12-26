"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  ArrowRightIcon,
  BellIcon,
  CheckIcon,
  PencilSimpleIcon,
  PlusIcon,
  SignpostIcon,
  XIcon,
} from "@phosphor-icons/react";

import { StepInquiryLines } from "@/components/cases/detail/StepInquiryLines";
import { ROAD_VIEW_STEP, type StepInquiry } from "@/lib/caseInquiry";
import { editOwnCaseHref } from "@/components/cases/CaseActions";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ReceiptCadenceLine } from "@/components/uscis/ReceiptCadenceLine";
import { ReceiptStatusBadge } from "@/components/receipts/ReceiptParts";
import { ApprovedBar } from "@/components/uscis/BlockMixBar";
import { ReceiptRoad } from "@/components/uscis/ReceiptRoad";
import { KeepWhole } from "@/components/ui/keep-whole";
import { longDate, shortDate } from "@convex/lib/months";
import { NvcOwnMore } from "@/components/consular/NvcOwnMore";
import { WindowBar } from "@/components/data/WindowBar";
import type { Moved } from "@/lib/greenCard/sinceLastLook";
import { formatAsOf } from "@/lib/dolFormat";
import { formatShareOf } from "@/lib/format";
import { nextLine, openingLine, type GreenCardHomeData, type HomeNumber } from "@/lib/greenCard/home";
import { stepAt, type RoadViewStep } from "@/lib/caseRoadView";
import { receiptRoad, type StepTimesDoc } from "@/lib/uscisSteps";
import { SAMPLE_GROUP_WORD } from "@/lib/uscisSample";
import { cn } from "@/lib/utils";
import { readFigure } from "@/lib/greenCard/sinceLastLook";
import { useSinceLastLook } from "@/components/greenCard/useSinceLastLook";
import { AlertList, alertsLine, wholeNumbers } from "@/components/greenCard/YourAlerts";
import { ForCase } from "@/components/greenCard/ForCase";
import { HowYouCompare } from "@/components/greenCard/HowYouCompare";
import { dolPlace, Fold, LaneAnswer, MovedWords, movedTone } from "@/components/greenCard/LaneAnswer";
import { MilestoneCard, useMilestone } from "@/components/greenCard/MilestoneCard";
import { stepPicture } from "@/lib/dayPictures";
import { onCase, type CaseName } from "@/lib/myCase/whose";
import { CardPicture } from "@/components/ui/page-picture";
import { APP_PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";

/**
 * "Your case": the home for a person waiting on their own case. One answer first, in a card of its own: which
 * step they're at, when it's likely decided and what comes next, with the two figures that place them (days in, cases
 * ahead). Then the road as a row of steps to tap through, each opening its dates; how they compare (HowYouCompare);
 * their numbers, each a tile with its status; and beside them what's next and their alerts.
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
  answerSlot = null,
}: {
  data: GreenCardHomeData;
  /** The place for the answer inside the case's own card above (JourneyMap): with it, this home draws no card of its own. */
  answerSlot?: HTMLElement | null;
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
  // The same note under every next step ("Add your preference category ...") is said once, under the list, and one that
  // asks for a fact goes there even with a single step, beside the button that adds it.
  const notes = data.next.map((s) => s.note).filter((n): n is string => !!n);
  const sharedNote =
    notes.length > 0 && notes.length === data.next.length && new Set(notes).size === 1 && (notes.length > 1 || notes[0]!.startsWith("Add "))
      ? notes.length > 1 ? notes[0]!.replace(/\bthis step\b/, "these steps") : notes[0]!
      : null;
  // What the case is missing for its next steps and its line in the bulletin: asked together, under What's next.
  // One fact is asked for once, though both the steps and the line may want it ("Add your country of birth to the case").
  const factOf = (ask: string) => ask.split(/ to the case\b/)[0];
  const asks = [sharedNote, ...places.filter((p) => p.asks).map((p) => p.lines[0] ?? null)]
    .filter((a): a is string => a !== null)
    .filter((a, i, all) => all.findIndex((b) => factOf(b) === factOf(a)) === i);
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
  const inCard = answerSlot !== null;
  const headed = !inCard && (!!milestone || !heroIsEmpty(data, mapAbove));
  const Sub = headingAs === "h1" || !headed ? "h2" : "h3";
  const Inner = Sub === "h2" ? "h3" : "h4";
  return (
    <div className="space-y-12">
      {inCard ? createPortal(<LaneAnswer data={data} caseId={roadKey} moved={moves.ahead} />, answerSlot) : null}{" "}
      {inCard && milestone ? <MilestoneCard m={milestone} showNext={false} onClose={close} headingAs={Sub} /> : null}{" "}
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

      <HowYouCompare
        peers={data.peers}
        places={places}
        said={data.nowLine ?? null}
        step={data.now.stepName}
        moved={mapAbove ? moves.decided : undefined}
        whose={data.whose}
        headingAs={Sub}
        cardAs={Inner}
      />{" "}

      {/* On a phone, what's next comes before the alerts; on a computer the alerts sit under the numbers. */}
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
            {data.numbers.some((n) => n.kind !== "case") ? (
              <ReceiptCadenceLine className="mt-3 text-base leading-relaxed" offer={data.numbers.some((n) => n.kind !== "case" && n.alert === "off")} />
            ) : null}{" "}
            <p className="mt-4">
              <Link href="/cases/new" className="inline-flex min-h-11 items-center gap-2 font-semibold link">
                <PlusIcon aria-hidden="true" weight="bold" className="size-4" /> Add a case number
              </Link>
            </p>
          </section>
        ) : null}{" "}

        {data.next.length > 0 || asks.length > 0 || data.employer ? (
        <div className="space-y-12 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {data.next.length > 0 || asks.length > 0 ? (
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
              {/* What the case is missing, asked once for all of it, with the way to add it. */}
              {asks.length > 0 ? (
                <div className="mt-5 bg-tint p-4" data-asks="">
                  {asks.map((a) => (
                    <Fragment key={a}>
                      {" "}
                      <p className="text-base [&+p]:mt-2">
                        <KeepWhole>{a}</KeepWhole>
                      </p>
                    </Fragment>
                  ))}{" "}
                  {roadKey && !sample ? (
                    <Link href={editOwnCaseHref(roadKey)} className={buttonVariants({ variant: "outline", size: "sm", className: "mt-3 text-base" })}>
                      <PencilSimpleIcon weight="bold" aria-hidden="true" /> Add {asks.length > 1 ? "them" : "it"}
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </section>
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
              <Fold name="alerts" summary={<span data-private>{wholeNumbers(alertsLine(data.alerts, data.numbers))}</span>}>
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
          <Fold name="block" summary={`${n.block.form}s received the same days: ${formatShareOf(approved, n.block.mix.total)} approved`}>
            <div className="mt-2 max-w-md">
              <ApprovedBar mix={n.block.mix} label={`The ${n.block.form} cases in ${n.block.id}`} />{" "}
              <Link href={`/uscis-receipt-blocks/${n.block.id}#form=${n.block.form}`} className="mt-2 inline-flex min-h-11 items-center text-sm link">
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

/** The month's decided share as a whole percent, read off the sentence that says it ("62% of ..."); null without one. */
function decidedOf(peers: GreenCardHomeData["peers"]): number | null {
  const m = peers ? /^(\d{1,3})%/.exec(peers.line) : null;
  return m ? Number(m[1]) : null;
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

/** DOL prints its statuses in capitals ("ANALYST REVIEW"): read as a sentence. USCIS's own words keep their case. */
export function sentenceCase(status: string): string {
  return status === status.toUpperCase() ? status.charAt(0) + status.slice(1).toLowerCase() : status;
}
