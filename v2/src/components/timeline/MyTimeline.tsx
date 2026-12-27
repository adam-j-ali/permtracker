"use client";

import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon, CheckIcon, XIcon } from "@phosphor-icons/react";

import { joinSmallest, RingChart } from "@/components/data/RingChart";
import { BoldPicture } from "@/components/ui/bold-picture";
import { KeepWhole } from "@/components/ui/keep-whole";
import { AccountUpdateList } from "@/components/uscis/AccountUpdateList";
import { useCaseCorpus } from "@/components/app/CaseCorpusProvider";
import { useRoadWindow } from "@/components/cases/useRoadWindow";
import { TrendChip } from "@/components/data/FigureRow";
import { StepBeside, StepPosted } from "@/components/timeline/StepBeside";
import { TimelineSummary, type SummaryStep } from "@/components/timeline/TimelineSummary";
import { useStepFigures } from "@/hooks/useStepFigures";
import { useStepPeers } from "@/hooks/useStepPeers";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import { shortDate } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";
import { dayPicture, stepPicture } from "@/lib/dayPictures";
import { restingLabel, roadWindowWords, windowSourceWords, type RoadWindow } from "@/lib/caseRoadView";
import { hasNoGreenCard } from "@convex/lib/perm/greenCard";
import { OWN_ROAD_FORM, uscisFormOf } from "@convex/lib/roadNumbers";
import { daysByStep, legOf, roadStretches, likelyWords, type Leg, type LegStop } from "@/lib/myCase/timelineLegs";
import { WINDOW_STEP } from "@/lib/myCase/windowStep";
import { myTimeline, timelinePath, type MyTimeline as MyTimelineData, type PathEvent, type PathStep, type TimelinePath } from "@/lib/myCase/timeline";
import { forCase, type CaseName } from "@/lib/myCase/whose";
import { dayCount, type RoadGlance } from "@/lib/myCase/roadGlance";
import { monthsText, stepUsual, type StepUsual, type UsualFigures } from "@/lib/greenCard/stepUsual";
import { besideStep, decidedOn, pathGlance } from "@/lib/stepBesideRoad";
import { comparePosted, paperPosted, postedPace, postedStepOf, postedTimeOf, type PostedComparison } from "@/lib/stepPosted";
import { aheadDays, compareStep, finishedTogether, inUnits, monthStanding, paceWords, type PeerCase, type PeerStep, type StepComparison } from "@/lib/stepPeers";
import type { CaseRoadStepId } from "@convex/lib/road/caseRoadView";
import { cn } from "@/lib/utils";

const day = (iso: string) => shortDate(iso) ?? iso;
/** A likely window in its own words, the first year left out when the two days are less than a year apart: "Dec 28 to Jan 25, 2027". */
const windowSpan = (w: RoadWindow, today: string): string => {
  const words = roadWindowWords(w, day, today);
  return daysBetween(w.from, w.to) < 365 ? words.replace(/^(\w{3} \d{1,2}), \d{4} to /, "$1 to ") : words;
};

/** Each step's own colour, in the road's order, on the ring and on its leg. Never red (a denial), lime (where they are) or yellow (what's likely). */
const STEP_COLORS = ["var(--chart-orange)", "var(--chart-purple)", "var(--chart-sage)", "var(--chart-blue)", "var(--chart-green)"] as const;
/** The timeline's own ids for the steps the site draws by the one road's (src/lib/dayPictures.ts). */
const PICTURE_KEY: Readonly<Record<string, string>> = { line: "visa", adjustment: "i485", consulate: "consular" };
/** The steps whose usual length somebody publishes, by the one road's ids (stepUsual). */
const USUAL_ID: Readonly<Record<string, CaseRoadStepId>> = { pwd: "pwd", perm: "perm", petition: "i140", adjustment: "i485", card: "card" };
/** The days inside a pending I-485 that can be set beside other people's (src/lib/stepPeers.ts). */
const ON_THE_WAY: Readonly<Record<string, PeerStep>> = { i485BiometricsDate: "biometrics", eadApprovalDate: "ead", apApprovalDate: "ap", i485InterviewDate: "interview" };
const pictureOf = (s: PathStep) => stepPicture({ key: PICTURE_KEY[s.key] ?? s.key, name: s.title });

/**
 * The waiting side's timeline. First the answer: the step they're at, what's dated next, and a ring of where the days so
 * far went, a part for each step. Then each step as a leg, read the way a flight is: its first day on the left, its last
 * on the right, the days between written on the line, what happened on the way marked where it fell, and the wait before
 * the next step standing between the two. A step keeps one colour in both; the one they're at is lime, a denial red, a
 * step ahead dashed.
 */
export function MyTimeline({
  caseData,
  today,
  plan = null,
  timeline,
  heading = "h1",
  title = "Your timeline",
  titlePrivate = false,
  of = null,
  view = "steps",
  onOpen,
}: {
  caseData: Record<string, unknown>;
  today: string;
  /** How long DOL's two steps take, from its newest decisions; USCIS's times are read here, for the case's own office and road. */
  plan?: UsualFigures | null;
  /** Another road's own timeline (the person's H-1B, visaTimeline); the green card road's when left out. */
  timeline?: MyTimelineData;
  heading?: "h1" | "h2";
  title?: string;
  /** The title is a name the person typed: masked while they share their screen. */
  titlePrivate?: boolean;
  /** Which case this is, under a title that doesn't say, when the account keeps more than one. */
  of?: CaseName | null;
  /** Every step in full, or the whole road on one screen (TimelineSummary). */
  view?: "steps" | "summary";
  /** A step pressed in the summary, by its row's id in the full view. */
  onOpen?: (rowId: string) => void;
}): ReactNode {
  const t = timeline ?? myTimeline(caseData, today);
  // A TPS, DACA, naturalization, O-1 or OPT road has no green card at its end: its own words when it rests
  // (convex/lib/road/caseRoadView.ts), its form as USCIS names it.
  const ownForm = !timeline && hasNoGreenCard(caseData) ? uscisFormOf(OWN_ROAD_FORM[caseData.caseBasis as keyof typeof OWN_ROAD_FORM]) : null;
  // The estimate belongs to the green card road; an H-1B has none.
  const withVisa = useVisaCurrent(timeline ? null : [caseData]);
  const window = useRoadWindow(withVisa(caseData), !timeline);
  const windowRow = window ? (WINDOW_STEP[window.step] ?? null) : null;
  const path = timelinePath(t, today, { until: window?.to });
  const glance = pathGlance(path, today);
  const hereKey = glance.here ? path.steps[glance.here.index]!.key : null;
  const colorOf = (key: string): string => {
    const at = path.steps.findIndex((s) => s.key === key);
    if (path.steps[at]?.state === "stopped") return "var(--chart-red)";
    return key === hereKey ? "var(--primary)" : STEP_COLORS[Math.max(0, at) % STEP_COLORS.length]!;
  };
  const legs = path.steps.map((s) => legOf(s, path, windowRow === s.key ? window : null, today));
  const { figures } = useStepFigures(!timeline, typeof caseData.i485FieldOffice === "string" ? caseData.i485FieldOffice : null, caseData.caseBasis);
  const usualOf = (s: PathStep): StepUsual | null =>
    timeline || ownForm || (s.state !== "now" && s.state !== "ahead") || !USUAL_ID[s.key] || (s.key === "petition" && caseData.caseBasis === "family")
      ? null
      : stepUsual(USUAL_ID[s.key]!, caseData as never, { plan, stepFigures: figures, main: caseData });
  const corpus = useCaseCorpus();
  const peers = useStepPeers(!timeline && !ownForm, caseData.caseBasis);
  const own = caseData as PeerCase;
  const hereAt = glance.here?.index ?? -1;
  const beside = path.steps.map((s) => (timeline || ownForm ? null : besideStep(s, path, hereAt, own, peers, figures, today)));
  // Where too few people reported the step, USCIS's posted time for the case's own form, category and office.
  const posted = path.steps.map((s, i): PostedComparison | null =>
    timeline || beside[i] || (s.state !== "now" && s.state !== "done") ? null : comparePosted(s.key, s.state, caseData, figures, today, decidedOn(s)),
  );
  /** A decision still ahead on another form than the one pending: how long USCIS posts for it. */
  const postedAhead = (s: PathStep, i: number): StepUsual | null => {
    if (timeline || s.state !== "ahead" || i < hereAt || !/Decision$|GreenCard$|WorkPermit$/.test(s.key)) return null;
    const of = postedStepOf(s.key, caseData);
    if (path.steps.some((x, n) => posted[n] && postedStepOf(x.key, caseData) === of)) return null;
    const at = postedTimeOf(s.key, caseData, figures);
    return at?.time ? { figure: `within ${monthsText(at.time.min, at.time.max)}`, source: `For 8 in 10 ${at.group} (USCIS's posted time, ${day(at.time.postedOn)})` } : null;
  };
  /** What a step ahead's comparison adds: the days it would mean, when the step before it has likely days, and premium's. */
  const aheadOf = (s: PathStep, i: number): Pick<BesideProps, "dates" | "also" | "lead"> => {
    const c = beside[i];
    if (!c || c.when !== "ahead") return {};
    const before = path.steps[i - 1];
    const days = before && window && windowRow === before.key && (s.key === "petition" || s.key === "card") ? aheadDays(c, window, today) : null;
    const faster = s.key === "petition" && c.unit === "day" && caseData.caseBasis !== "family" ? compareStep("petition", "ahead", { ...own, i140PremiumProcessing: true }, peers, figures, today) : null;
    return {
      lead: s.key === "undecided" ? "If you file an I-485" : null,
      dates: days ? { ...days, supposing: s.key === "petition" ? `If it's filed the day your ${before!.title} is decided` : "If your I-485 is approved on time" } : null,
      also: faster ? `With premium processing, half are decided within ${inUnits(faster.median, faster)}.` : null,
    };
  };
  const H = heading;
  const Step = heading === "h1" ? "h2" : "h3";
  const caseId = typeof caseData._id === "string" ? caseData._id : null;
  const rowId = (key: string) => `step-${caseId ?? "case"}-${key}`;
  if (view === "summary" && t.events.length > 0) {
    const { estimate, soon, soonWords, here } = nextOf(glance, path, window);
    const at = glance.here?.index ?? -1;
    const month = at >= 0 && beside[at]?.when === "now" ? monthStanding(path.steps[at]!.key as PeerStep, own, { corpus, figures }) : null;
    const pace = at >= 0 && beside[at]?.when === "now" ? paceWords(beside[at]!, month) : null;
    const since = glance.since;
    const parts = roadStretches(path, today);
    const total = parts.reduce((sum, p) => sum + p.days, 0);
    return (
      <TimelineSummary
        label={title}
        first={heading === "h1"}
        heading={
          <H className={cn("font-heading text-2xl font-bold leading-tight", heading === "h1" && "sm:text-3xl")} {...(titlePrivate ? { "data-private": true } : {})}>
            <KeepWhole>{title}</KeepWhole>
          </H>
        }
        under={
          of ? (
            <p className="text-base leading-tight text-muted-foreground" {...(of.named ? { "data-private": true } : {})}>
              <KeepWhole>{forCase(of)}</KeepWhole>
            </p>
          ) : null
        }
        total={total > 0 ? `${dayCount(total)} ${glance.finished ? "in all" : "so far"}` : null}
        since={glance.first && !glance.finished ? day(glance.first.date) : null}
        next={[
          ...(estimate && here ? [{ key: "likely", term: estimateTerm(estimate, today), value: estimateValue(estimate, today), note: pace ? lowerFirst(pace) : null, picture: pictureOf(here), likely: true }] : []),
          ...(soon ? [{ key: "soon", term: soonWords, value: day(soon.date), note: `in ${dayCount(soon.inDays)}`, picture: dayPicture(soonWords), likely: false }] : []),
          ...(!estimate && !soon && here && since ? [{ key: "here", term: here.state === "stopped" ? `${here.title} denied` : here.title, value: here.state === "stopped" ? day(since.date) : `${dayCount(since.days)} so far`, note: pace ? lowerFirst(pace) : null, picture: pictureOf(here), likely: false }] : []),
        ]}
        parts={[
          ...parts.map((p, i) => ({ key: String(i), days: p.days, color: p.step < 0 ? null : colorOf(path.steps[p.step]!.key) })),
          ...(estimate && estimate.to > today ? [{ key: "likely", days: daysBetween(today, estimate.to), color: null, likely: true }] : []),
        ]}
        steps={path.steps.map((s, i) => summaryStep(s, legs[i]!, { here: s.key === hereKey, behind: i < hereAt, beside: beside[i] ?? null, posted: posted[i] ?? null, usual: usualOf(s) ?? postedAhead(s, i), color: colorOf(s.key) }))}
        onOpen={(key) => onOpen?.(rowId(key))}
      />
    );
  }
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <H className={cn("font-heading font-bold leading-tight", heading === "h1" ? "text-3xl sm:text-4xl" : "text-2xl")} {...(titlePrivate ? { "data-private": true } : {})}>
            <KeepWhole>{title}</KeepWhole>
          </H>{" "}
          {of ? (
            <p className="mt-1 text-base text-muted-foreground" {...(of.named ? { "data-private": true } : {})}>
              <KeepWhole>{forCase(of)}</KeepWhole>
            </p>
          ) : heading === "h1" ? (
            <p className="mt-1 text-base text-muted-foreground">Every step, by date.</p>
          ) : null}
        </div>{" "}
      </div>{" "}

      {t.events.length === 0 ? (
        <div className="grid grid-cols-1 items-center gap-6 border-2 border-foreground bg-tint p-5 shadow-hard [&>*]:min-w-0 sm:grid-cols-[11rem_minmax(0,1fr)] sm:p-7">
          <BoldPicture name="month" framed className="w-36 sm:w-full" />{" "}
          <div>
            <p className="text-lg">
              <KeepWhole>
                {ownForm
                  ? `No dates yet. Add the day your ${ownForm} was filed on your case page, and each date shows here on its step.`
                  : timeline
                    ? "No dates yet. Add this case's dates on your case page, and each one shows here on its step."
                    : "No dates yet. Add the day your PERM, petition or I-485 was filed on your case page, and each one " +
                      "shows here on its step."}
              </KeepWhole>
            </p>{" "}
            {caseId ? (
              <Link href={`/cases/${caseId}`} className="link mt-2 inline-flex min-h-11 items-center gap-2 font-semibold">
                Open your case <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          <Answer
            heading={heading}
            title={title}
            glance={glance}
            path={path}
            hereLeg={glance.here ? legs[glance.here.index]! : null}
            window={window}
            finished={timeline ? "Every step done" : ownForm ? restingLabel(caseData as never) ?? "Every step done" : "Green card received"}
            today={today}
            colorOf={colorOf}
            together={finishedTogether(beside)}
          />{" "}
          <ol aria-label={`${title}, step by step`}>
            {path.steps.map((s, i) => (
              <LegRow
                key={s.key}
                id={rowId(s.key)}
                s={s}
                leg={legs[i]!}
                usual={beside[i] || posted[i] ? null : (usualOf(s) ?? postedAhead(s, i))}
                posted={posted[i] ?? null}
                editHref={caseId ? `/cases/${caseId}/edit?field=i485FieldOffice` : null}
                beside={beside[i] ? { c: beside[i]!, month: s.state === "now" ? monthStanding(s.key as PeerStep, own, { corpus, figures }) : null, ...aheadOf(s, i) } : null}
                onTheWay={(field, days) => {
                  const step = field && s.key === "adjustment" ? ON_THE_WAY[field] : undefined;
                  if (!step) return null;
                  const c = compareStep(step, "done", own, peers, figures, today);
                  return c ? stopPace(c) : (step === "ead" || step === "ap") && days !== null ? PAPER_PACE[paperPosted(step, days, caseData, figures) ?? "none"] : null;
                }}
                window={windowRow === s.key ? window : null}
                here={hereKey === s.key}
                behind={glance.here !== null && i < glance.here.index && s.state === "ahead"}
                last={i === path.steps.length - 1}
                color={colorOf(s.key)}
                today={today}
                Heading={Step}
              />
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

type BesideProps = Parameters<typeof StepBeside>[0];

const estimateTerm = (w: RoadWindow, today: string): string => (w.to < today ? "Was likely by" : (windowSourceWords(w, day) ?? likelyWords(w, today)));
const estimateValue = (w: RoadWindow, today: string): string => windowSpan(w, today).replace(/^Was likely by /, "");
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** What's next on the road: the likely days of the step they're at, and the nearest date already set. */
function nextOf(glance: RoadGlance, path: TimelinePath, window: RoadWindow | null) {
  const here = glance.here ? path.steps[glance.here.index]! : null;
  // A date on the step they're at reads in its own words ("Interview"); one on another step says its step.
  const soon = glance.comingUp;
  const soonWords = soon ? (here && soon.step === here.title ? (here.events.find((e) => e.date === soon.date)?.label ?? soon.label) : soon.label) : "";
  // The estimate is said in the answer only when it's for the step they're at; its leg draws it on its own line.
  return { here, soon, soonWords, estimate: window && here && WINDOW_STEP[window.step] === here.key ? window : null };
}

/** A step as the summary draws it: its days, its dates and, once it's over, how that compares, in a few words each. */
function summaryStep(s: PathStep, leg: Leg, { here, behind, beside, posted, usual, color }: { here: boolean; behind: boolean; beside: StepComparison | null; posted: PostedComparison | null; usual: StepUsual | null; color: string }): SummaryStep {
  const from = leg.start?.date ?? null;
  const to = leg.end?.date ?? null;
  const soon = leg.ahead[0];
  return {
    key: s.key,
    title: s.title,
    state: s.state,
    here,
    picture: pictureOf(s),
    color,
    days: leg.days === null ? null : dayCount(leg.days),
    running: leg.open,
    dates: from ? shortSpan(from, to, leg.open) : null,
    note:
      s.state !== "ahead" ? null
      : behind ? "No date saved"
      : soon ? `${soon.label} ${day(soon.date)}`
      : beside ? `Usually about ${inUnits(beside.median, beside)}`
      : usual ? `Usually ${usual.figure}`
      : null,
    pace: s.state === "done" ? donePace(beside, posted) : null,
  };
}

/** The two days as few words as they take: a year said once when both are in it, else the months on a phone and the days where there's room. */
function shortSpan(from: string, to: string | null, open: boolean): NonNullable<SummaryStep["dates"]> {
  if (!to) return { brief: open ? `Since ${day(from)}` : day(from) };
  if (from.slice(0, 4) === to.slice(0, 4)) return { brief: `${day(from).replace(/, \d{4}$/, "")} to ${day(to)}` };
  const month = (iso: string) => day(iso).replace(/ \d{1,2},/, "");
  return { brief: `${month(from)} to ${month(to)}`, full: `${day(from)} to ${day(to)}` };
}

function donePace(beside: StepComparison | null, posted: PostedComparison | null): SummaryStep["pace"] {
  const you = beside?.you;
  if (you) {
    if (you.pace === "usual") return { text: "Like most", tone: "level" };
    const quick = you.pace === "quick";
    return { text: beside.unit === "day" ? `${dayCount(Math.abs(you.gap))} ${quick ? "faster" : "slower"}` : quick ? "Faster" : "Slower", tone: quick ? "good" : "bad" };
  }
  if (!posted?.posted) return null;
  return { within: { text: "Usual time", tone: "level" as const }, some: null, past: { text: "Past usual time", tone: "bad" as const } }[postedPace(posted.days, posted.posted)];
}

/** The one next thing, in its own block: what it is over when it is. */
function NextBlock({ picture, term, children, className }: { picture: ReturnType<typeof dayPicture>; term: string; children: ReactNode; className?: string }) {
  return (
    <li className={cn("flex items-center gap-4 border-2 border-foreground p-3 sm:p-4", className)}>
      <BoldPicture name={picture} flat eager className="w-14 shrink-0 border-2 border-foreground p-1 sm:w-16" />{" "}
      <div className="min-w-0">
        <p className="font-semibold leading-tight">
          <KeepWhole>{term}</KeepWhole>
        </p>{" "}
        <p className="mt-1">{children}</p>
      </div>
    </li>
  );
}

/** Where the person is, what's next and where the days went: the answer before the legs. */
function Answer({ heading, title, glance, path, hereLeg, window, finished, today, colorOf, together }: { heading: "h1" | "h2"; title: string; glance: RoadGlance; path: TimelinePath; hereLeg: Leg | null; window: RoadWindow | null; finished: string; today: string; colorOf: (key: string) => string; /** The finished steps' days beside the typical days for the same steps. */ together: ReturnType<typeof finishedTogether> }) {
  const here = glance.here ? path.steps[glance.here.index]! : null;
  const stopped = here?.state === "stopped";
  // A step a denial stopped says so.
  const where = here ? (stopped ? `${here.title} denied` : here.title) : glance.finished ? finished : null;
  const since = glance.since;
  // The step's own first date reads in its own words ("Filed Jun 3, 2026"); a date from the step before says its step.
  const sinceWords = since ? (since.own && here ? (here.events.find((e) => e.date === since.date)?.label ?? since.label) : since.label) : null;
  const { estimate, soon, soonWords } = nextOf(glance, path, window);
  const parts = daysByStep(path, today, here ? here.key : null);
  // One part is no split: a status with a day it ends shows what's used of it and what's left, and anything else no ring.
  const ends = parts.length === 1 && hereLeg?.open && hereLeg.days !== null ? (hereLeg.ahead.find((e) => /\bends?\b|expires/i.test(e.label)) ?? null) : null;
  const left = ends ? daysBetween(today, ends.date) : 0;
  const total = parts.reduce((sum, p) => sum + p.days, 0);
  const shared = path.steps.some((s) => s.span && s.span.days !== (parts.find((p) => p.key === s.key)?.days ?? 0));
  return (
    <section aria-label={heading === "h1" ? "Where you are" : `${title}: where you are`} className={cn("object grid grid-cols-1 [&>*]:min-w-0", (parts.length > 1 || ends) && "lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]", !stopped && !glance.finished && "object-mine")}>
      <div className="p-5 sm:p-7">
        {here && !stopped ? <p className="mb-3 inline-block border-2 border-foreground bg-primary px-2.5 py-0.5 text-base font-bold text-primary-foreground">You&apos;re here</p> : null}{" "}
        {where ? (
          <p className="font-heading text-3xl font-bold leading-tight sm:text-4xl">
            <KeepWhole>{where}</KeepWhole>
          </p>
        ) : null}{" "}
        {since && sinceWords ? (
          <p className="mt-2 text-lg text-soft">
            {hereLeg?.open && hereLeg.days !== null ? (
              <>
                <span className="font-bold text-foreground">{dayCount(hereLeg.days)}</span>
                {" so far. "}
              </>
            ) : null}
            <KeepWhole>{sinceWords}</KeepWhole>{" "}
            <span className="whitespace-nowrap">{day(since.date)}</span>.
          </p>
        ) : null}{" "}
        {estimate || soon ? (
          <ul className="mt-6 space-y-3">
            {estimate ? (
              <NextBlock picture={here ? pictureOf(here) : "month"} term={estimateTerm(estimate, today)} className="bg-chart-waiting text-foreground">
                <span className="font-heading text-xl font-bold leading-tight sm:text-2xl">
                  <KeepWhole>{estimateValue(estimate, today)}</KeepWhole>
                </span>
              </NextBlock>
            ) : null}{" "}
            {soon ? (
              <NextBlock picture={dayPicture(soonWords)} term={soonWords} className="bg-card">
                <span className="whitespace-nowrap font-heading text-xl font-bold leading-tight sm:text-2xl">{day(soon.date)}</span>
                {", "}
                <span className="whitespace-nowrap text-soft">{`in ${dayCount(soon.inDays)}`}</span>
              </NextBlock>
            ) : null}
          </ul>
        ) : null}{" "}
        {together ? <SoFar {...together} /> : null}
      </div>{" "}
      {parts.length > 1 || ends ? (
        <div className="border-t-2 border-foreground bg-tint p-5 sm:p-7 lg:border-l-2 lg:border-t-0">
          <p className="mb-4 font-heading text-xl font-bold">
            <KeepWhole>{ends ? `Until ${day(ends.date)}` : "Where your days went"}</KeepWhole>
          </p>{" "}
          {ends ? (
            <RingChart
              label="Days used and days left"
              say={dayCount}
              parts={[
                { key: "used", label: "So far", value: hereLeg!.days!, color: "var(--primary)" },
                { key: "left", label: "Left", value: left, color: "var(--chart-waiting)" },
              ]}
            >
              <span className="font-heading text-3xl font-bold leading-none tabular-nums">{left.toLocaleString("en-US")}</span>{" "}
              <span className="mt-1 text-sm leading-tight text-soft">{`${left === 1 ? "day" : "days"} left`}</span>
            </RingChart>
          ) : (
            <RingChart
              label="Where your days went, by step"
              say={dayCount}
              parts={joinSmallest(parts.map((p) => ({ key: p.key, label: p.label, value: p.days, color: colorOf(p.key), rest: p.between })), "parts", dayCount)}
            >
              <span className="font-heading text-3xl font-bold leading-none tabular-nums">{total.toLocaleString("en-US")}</span>{" "}
              <span className="mt-1 text-sm leading-tight text-soft">{`${total === 1 ? "day" : "days"} ${glance.finished ? "in all" : "so far"}`}</span>
            </RingChart>
          )}{" "}
          {shared && !ends ? <p className="mt-4 text-sm text-soft">A day two steps shared counts once, for the later step.</p> : null}
        </div>
      ) : null}
    </section>
  );
}

/** The finished steps in one line: the days they took, and how that compares with the typical days for the same steps. */
function SoFar({ steps, days, typical }: NonNullable<ReturnType<typeof finishedTogether>>) {
  const by = Math.abs(days - typical);
  const quick = days < typical;
  return (
    <div className="mt-6">
      <TrendChip
        className="text-base"
        trend={by === 0 ? { text: "Right on the typical time so far", dir: "level", tone: "info" } : { text: `${dayCount(by)} ${quick ? "faster" : "slower"} than typical so far`, dir: quick ? "down" : "up", tone: quick ? "good" : "bad" }}
      />{" "}
      <p className="mt-2 leading-snug text-soft">{`Your ${steps} finished steps took ${dayCount(days)}. The typical waits for those steps add up to ${dayCount(typical)}.`}</p>
    </div>
  );
}

const CHIP: Record<PathStep["state"], { word: string; className: string }> = {
  done: { word: "Done", className: "bg-[var(--chart-green)] text-black" },
  now: { word: "Under way", className: "bg-chart-waiting text-foreground" },
  stopped: { word: "Denied", className: "bg-data-bad text-black" },
  ahead: { word: "Ahead", className: "border-dashed bg-card text-soft" },
};

function LegRow({ id, s, leg, usual, beside, posted, editHref, onTheWay, window, here, behind, last, color, today, Heading }: { s: PathStep; leg: Leg; usual: StepUsual | null; beside: BesideProps | null; posted: PostedComparison | null; /** Where the case's details are edited. */ editHref: string | null; onTheWay: (field: string | undefined, days: number | null) => StopPace | null; window: RoadWindow | null; here: boolean; /** Before the step they're at, with no date saved. */ behind: boolean; last: boolean; color: string; today: string; Heading: "h2" | "h3"; id: string }) {
  const ahead = s.state === "ahead";
  const chip = here && s.state === "now" ? { word: "You're here", className: "bg-primary text-primary-foreground" } : behind ? { ...CHIP.ahead, word: "No date saved" } : CHIP[s.state];
  return (
    <li id={id} tabIndex={-1} className="scroll-mt-20 focus:outline-none" aria-current={s.state === "now" ? "step" : undefined}>
      {" "}
      {s.gap ? (
        <p className="ml-9 border-l-4 border-dotted border-foreground/45 py-3 pl-5 text-base text-soft sm:ml-12">
          <span className="font-bold text-foreground">{dayCount(s.gap)}</span>
          {" later"}
        </p>
      ) : null}
      <div
        className={cn(
          "grid grid-cols-[4.5rem_minmax(0,1fr)] border-2 bg-card sm:grid-cols-[6rem_minmax(0,1fr)]",
          ahead ? "border-dashed border-data-none" : "border-foreground",
          here && s.state === "now" && "shadow-hard",
        )}
      >
        <div
          className={cn("flex items-center justify-center border-r-2 p-2.5 sm:row-span-2 sm:p-3.5", ahead ? "border-dashed border-data-none bg-muted" : "border-foreground bg-(--leg)")}
          style={{ "--leg": color } as CSSProperties}
        >
          <BoldPicture name={pictureOf(s)} flat className={cn("w-full bg-transparent! dark:bg-transparent!", ahead && "[&>img]:opacity-60 [&>img]:grayscale")} />
        </div>{" "}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-6 sm:pb-0 sm:pt-5">
          <Heading className={cn("font-heading text-xl font-bold leading-tight sm:text-2xl", ahead && "text-soft")}>
            <KeepWhole>{s.title}</KeepWhole>
          </Heading>{" "}
          <span className={cn("inline-flex items-center gap-1.5 border-2 border-foreground px-2 py-0.5 text-sm font-bold", ahead && "border-data-none", chip.className)}>
            {s.state === "done" ? <CheckIcon className="size-4" weight="bold" aria-hidden="true" /> : s.state === "stopped" ? <XIcon className="size-4" weight="bold" aria-hidden="true" /> : null}
            {chip.word}
          </span>
        </div>{" "}
        {leg.start || usual || beside || posted || leg.ahead.length > 0 || (s.updates ?? []).length > 0 ? (
          <div className="col-span-2 min-w-0 border-t-2 border-foreground/15 px-4 py-4 sm:col-span-1 sm:border-t-0 sm:px-6 sm:pb-6 sm:pt-4">
            {leg.start ? <LegLine leg={leg} window={window} color={color} today={today} stopped={s.state === "stopped"} /> : null}{" "}
            {usual ? (
              <p className={cn("text-base", leg.start && "mt-4")}>
                <span className="font-bold">
                  <KeepWhole>{`Usually ${usual.figure}`}</KeepWhole>
                </span>{" "}
                <span className="block text-sm leading-snug text-soft">
                  <KeepWhole>{usual.source}</KeepWhole>
                </span>
              </p>
            ) : null}{" "}
            {beside ? <StepBeside {...beside} className={leg.start ? "mt-5" : undefined} /> : null}{" "}
            {posted ? <StepPosted c={posted} sinceFiling={leg.start?.date !== posted.filed} officeHref={posted.form === "N-400" ? editHref : null} className={leg.start ? "mt-5" : undefined} /> : null}{" "}
            {leg.stops.length > 0 || leg.ahead.length > 0 ? (
              <ul className={cn("grid grid-cols-1 gap-x-6 gap-y-3 [&>*]:min-w-0 sm:grid-cols-2", (leg.start || usual || beside || posted) && "mt-5", (beside || posted) && "border-t-2 border-foreground/15 pt-5")}>
                {leg.stops.map((e) => (
                  <Stop key={`${e.label}-${e.date}`} e={e} note={e.day !== null ? `day ${e.day.toLocaleString("en-US")}` : null} pace={onTheWay(e.field, e.day)} />
                ))}
                {leg.ahead.map((e) => (
                  <Stop key={`${e.label}-${e.date}`} e={e} note={`in ${dayCount(daysBetween(today, e.date))}`} coming />
                ))}
              </ul>
            ) : null}{" "}
            {/* Each receipt's updates from the person's own USCIS account, beside the step's own dates. */}
            {(s.updates ?? []).map((u) => (
              <AccountUpdateList key={u.field} thing={u.thing} lines={u.lines} headingAs={Heading === "h2" ? "h3" : "h4"} className="max-w-lg" />
            ))}
          </div>
        ) : null}
      </div>
      {last ? null : <span aria-hidden="true" className="ml-9 block h-5 border-l-4 border-dotted border-foreground/45 sm:ml-12" />}
    </li>
  );
}

/** How a day on the way compares, in a few words. */
interface StopPace {
  text: string;
  tone: string;
}
const PAPER_PACE: Record<"within" | "past" | "none", StopPace | null> = {
  within: { text: "Within USCIS's usual time", tone: "text-data-good-ink" },
  past: { text: "Longer than USCIS's usual time", tone: "text-data-bad-ink" },
  none: null,
};
function stopPace(c: StepComparison): StopPace | null {
  const you = c.you;
  if (!you) return null;
  if (you.pace === "usual" || !you.tenths) return { text: "About as long as most", tone: "text-soft" };
  const quick = you.pace === "quick";
  return { text: `${quick ? "Faster" : "Slower"} than ${you.tenths.of10} in 10 people`, tone: quick ? "text-data-good-ink" : "text-data-bad-ink" };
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

/** A leg's end: the day, and what it was. */
function End({ date, label, right = false }: { date: string; label: string; right?: boolean }) {
  // A likely stretch is two days, so on a phone it's set a size down to stay on one line beside the first.
  const long = date.length > 14;
  return (
    <div className={cn(right ? "min-w-0 text-right" : "shrink-0")}>
      <p className={cn("font-heading font-bold sm:text-xl sm:leading-tight", long ? "text-base leading-[1.4]" : "whitespace-nowrap text-lg leading-tight")}>
        <KeepWhole>{date}</KeepWhole>
      </p>{" "}
      <p className="text-base leading-snug text-soft">
        <KeepWhole>{label}</KeepWhole>
      </p>
    </div>
  );
}

/** The leg itself: its two days, and the line between them with the days on it. An open one ends in a point, at today. */
function LegLine({ leg, window, color, today, stopped }: { leg: Leg; window: RoadWindow | null; color: string; today: string; stopped: boolean }) {
  const passed = leg.open && window !== null && window.to < today;
  const likely = leg.likely !== null && window !== null;
  const right = leg.end
    ? { date: day(leg.end.date), label: leg.end.label }
    : leg.open
      ? likely
        ? { date: windowSpan(window, today), label: windowSourceWords(window, day) ?? likelyWords(window, today) }
        : { date: "Today", label: day(today) }
      : null;
  if (leg.days === null) return <End date={day(leg.start!.date)} label={leg.start!.label} />;
  const words = `${dayCount(leg.days)}${leg.open ? " so far" : ""}`;
  // The days are written on the line when the filled part has room for them, and under it on a phone when it's short.
  const roomy = leg.filled >= 0.45;
  const fill = stopped ? "var(--data-bad)" : color;
  const ink = color === "var(--primary)" ? "text-primary-foreground" : "text-black";
  return (
    <>
      <div className="flex items-start justify-between gap-3 sm:gap-4">
        <End date={day(leg.start!.date)} label={leg.start!.label} />{" "}
        {right ? <End date={right.date} label={right.label} right /> : null}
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
            <span aria-hidden="true" className="absolute inset-y-0 border-2 border-dashed border-foreground bg-chart-waiting" style={{ left: `calc(${leg.likely!.from * 100}% + 0.25rem)`, right: 0 }} />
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
      {passed && window ? (
        <p className="mt-3 text-soft">
          <KeepWhole>{`It was likely by ${day(window.to)}, and that day has passed.`}</KeepWhole>
        </p>
      ) : null}
    </>
  );
}
