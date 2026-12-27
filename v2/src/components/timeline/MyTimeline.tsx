"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { ExpectedSign, stageFill } from "@/components/data/ExpectedSign";
import { joinSmallest, RingChart } from "@/components/data/RingChart";
import { BoldPicture } from "@/components/ui/bold-picture";
import { KeepWhole } from "@/components/ui/keep-whole";
import { AccountUpdateList } from "@/components/uscis/AccountUpdateList";
import { TrendChip } from "@/components/data/FigureRow";
import { StepBeside, StepPosted } from "@/components/timeline/StepBeside";
import { donePace } from "@/components/timeline/stepPace";
import { day, HERE_CHIP, LegLine, pictureOf, stepChip, StepFrame, STEP_CHIP, StepUsualLine, Stop, windowSpan } from "@/components/timeline/StepLeg";
import { TimelineSummary, type SummaryStep } from "@/components/timeline/TimelineSummary";
import { useRoadLegs, type RoadLeg } from "@/components/timeline/useRoadLegs";
import { expectedStage } from "@convex/lib/expectedStage";
import { daysBetween } from "@convex/lib/time";
import { dayPicture } from "@/lib/dayPictures";
import { restingLabel, windowSourceWords, type RoadWindow } from "@/lib/caseRoadView";
import { daysByStep, roadStretches, likelyWords, type Leg } from "@/lib/myCase/timelineLegs";
import { WINDOW_STEP } from "@/lib/myCase/windowStep";
import type { MyTimeline as MyTimelineData, TimelinePath } from "@/lib/myCase/timeline";
import { forCase, type CaseName } from "@/lib/myCase/whose";
import { dayCount, type RoadGlance } from "@/lib/myCase/roadGlance";
import type { UsualFigures } from "@/lib/greenCard/stepUsual";
import { aheadWords, finishedTogether, paceWords } from "@/lib/stepPeers";
import { cn } from "@/lib/utils";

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
  const { t, path, glance, window, ownForm, colorOf, legs, paceOnTheWay } = useRoadLegs(caseData, today, { timeline, plan });
  const beside = legs.map((l) => l.beside?.c ?? null);
  const H = heading;
  const Step = heading === "h1" ? "h2" : "h3";
  const caseId = typeof caseData._id === "string" ? caseData._id : null;
  const rowId = (key: string) => `step-${caseId ?? "case"}-${key}`;
  if (view === "summary" && t.events.length > 0) {
    const { estimate, soon, soonWords, here } = nextOf(glance, path, window);
    const stage = expectedStage(estimate, today);
    const at = glance.here?.index ?? -1;
    const now = at >= 0 ? legs[at]!.beside : null;
    const pace = now?.c.when === "now" ? paceWords(now.c, now.month) : null;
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
          ...(estimate && here ? [{ key: "likely", term: estimateTerm(estimate, today), value: estimateValue(estimate, today), note: pace ? lowerFirst(pace) : null, picture: pictureOf(here), likely: true, stage }] : []),
          ...(soon ? [{ key: "soon", term: soonWords, value: day(soon.date), note: `in ${dayCount(soon.inDays)}`, picture: dayPicture(soonWords), likely: false, stage: null }] : []),
          ...(!estimate && !soon && here && since ? [{ key: "here", term: here.state === "stopped" ? `${here.title} denied` : here.title, value: here.state === "stopped" ? day(since.date) : `${dayCount(since.days)} so far`, note: pace ? lowerFirst(pace) : null, picture: pictureOf(here), likely: false, stage: null }] : []),
        ]}
        parts={[
          ...parts.map((p, i) => ({ key: String(i), days: p.days, color: p.step < 0 ? null : colorOf(path.steps[p.step]!.key) })),
          ...(estimate && estimate.to > today ? [{ key: "likely", days: daysBetween(today, estimate.to), color: stageFill(stage) }] : []),
        ]}
        steps={legs.map((l) => summaryStep(l))}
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
            hereLeg={glance.here ? legs[glance.here.index]!.leg : null}
            window={window}
            finished={timeline ? "Every step done" : ownForm ? restingLabel(caseData as never) ?? "Every step done" : "Green card received"}
            today={today}
            colorOf={colorOf}
            together={finishedTogether(beside)}
          />{" "}
          <ol aria-label={`${title}, step by step`}>
            {legs.map((l, i) => (
              <LegRow
                key={l.step.key}
                id={rowId(l.step.key)}
                l={l}
                editHref={caseId ? `/cases/${caseId}/edit?field=i485FieldOffice` : null}
                paceOnTheWay={paceOnTheWay}
                last={i === legs.length - 1}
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
function summaryStep({ step: s, leg, here, behind, beside, posted, usual, color }: RoadLeg): SummaryStep {
  const c = beside?.c ?? null;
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
    // A day worked out for a step still ahead is no stretch of it: the note says what the next one is.
    dates: from && s.state !== "ahead" ? shortSpan(from, to, leg.open) : null,
    note:
      s.state !== "ahead" ? null
      : behind ? "No date saved"
      : soon ? `${soon.label} ${day(soon.date)}`
      : c ? aheadWords(c)
      : usual ? `Usually ${usual.figure}`
      : null,
    pace: s.state === "done" ? donePace(c, posted) : null,
  };
}

/** The two days as few words as they take: a year said once when both are in it, else the months on a phone and the days where there's room. */
function shortSpan(from: string, to: string | null, open: boolean): NonNullable<SummaryStep["dates"]> {
  if (!to) return { brief: open ? `Since ${day(from)}` : day(from) };
  if (from.slice(0, 4) === to.slice(0, 4)) return { brief: `${day(from).replace(/, \d{4}$/, "")} to ${day(to)}` };
  const month = (iso: string) => day(iso).replace(/ \d{1,2},/, "");
  return { brief: `${month(from)} to ${month(to)}`, full: `${day(from)} to ${day(to)}` };
}

/** The one next thing, in its own block: what it is over when it is. */
function NextBlock({ picture, term, sign, children, className }: { picture: ReturnType<typeof dayPicture>; term: string; /** How near it is: under the words, and across the block on a phone. */ sign?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <li className={cn("grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2.5 border-2 border-foreground p-3 sm:p-4", className)}>
      <BoldPicture name={picture} flat eager className="w-14 border-2 border-foreground p-1 sm:w-16" />{" "}
      <div className="min-w-0">
        <p className="font-semibold leading-tight">
          <KeepWhole>{term}</KeepWhole>
        </p>{" "}
        <p className="mt-1">{children}</p>
      </div>{" "}
      {sign}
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
              <NextBlock picture={here ? pictureOf(here) : "month"} term={estimateTerm(estimate, today)} sign={<ExpectedSign w={estimate} today={today} className="max-sm:col-span-2 sm:col-start-2" />} className="bg-chart-waiting text-foreground">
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

function LegRow({ l, editHref, paceOnTheWay, last, today, Heading, id }: { l: RoadLeg; /** Where the case's details are edited. */ editHref: string | null; paceOnTheWay: ReturnType<typeof useRoadLegs>["paceOnTheWay"]; last: boolean; today: string; Heading: "h2" | "h3"; id: string }) {
  const { step: s, leg, usual, beside, posted, window, here, behind, color } = l;
  const ahead = s.state === "ahead";
  const chip = here && s.state === "now" ? HERE_CHIP : behind ? { ...STEP_CHIP.ahead, word: "No date saved" } : stepChip(s.state, s.events);
  const known = leg.start || usual || beside || posted || leg.ahead.length > 0 || (s.updates ?? []).length > 0;
  return (
    <StepFrame id={id} picture={pictureOf(s)} color={color} title={s.title} Heading={Heading} chip={{ ...chip, state: s.state }} ahead={ahead} here={here && s.state === "now"} current={s.state === "now"} last={last} gap={s.gap}>
      {known ? (
        <>
          {leg.start ? <LegLine leg={leg} window={window} color={color} today={today} stopped={s.state === "stopped"} /> : null}{" "}
          {usual ? <StepUsualLine figure={`Usually ${usual.figure}`} source={usual.source} className={leg.start ? "mt-4" : undefined} /> : null}{" "}
          {beside ? <StepBeside {...beside} className={leg.start ? "mt-5" : undefined} /> : null}{" "}
          {posted ? <StepPosted c={posted} sinceFiling={leg.start?.date !== posted.filed} officeHref={posted.form === "N-400" ? editHref : null} className={leg.start ? "mt-5" : undefined} /> : null}{" "}
          {leg.stops.length > 0 || leg.ahead.length > 0 ? (
            <ul className={cn("grid grid-cols-1 gap-x-6 gap-y-3 [&>*]:min-w-0 sm:grid-cols-2", (leg.start || usual || beside || posted) && "mt-5", (beside || posted) && "border-t-2 border-foreground/15 pt-5")}>
              {leg.stops.map((e) => (
                <Stop key={`${e.label}-${e.date}`} e={e} note={e.day !== null ? `day ${e.day.toLocaleString("en-US")}` : null} pace={paceOnTheWay(s, e.field, e.day)} />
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
        </>
      ) : null}
    </StepFrame>
  );
}
