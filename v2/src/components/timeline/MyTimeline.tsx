"use client";

import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon, ChartBarHorizontalIcon, CheckIcon, XIcon } from "@phosphor-icons/react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { AccountUpdateList } from "@/components/uscis/AccountUpdateList";
import { useRoadWindow } from "@/components/cases/useRoadWindow";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import { shortDate } from "@convex/lib/months";
import { dayNumber, daysBetween } from "@convex/lib/time";
import { restingLabel, roadWindowWords, windowSourceWords, type RoadWindow } from "@/lib/caseRoadView";
import { hasNoGreenCard } from "@convex/lib/perm/greenCard";
import { OWN_ROAD_FORM, uscisFormOf } from "@convex/lib/roadNumbers";
import { NVC_REACHES } from "@/lib/nvcOwnDay";
import { WINDOW_STEP } from "@/lib/myCase/windowStep";
import { myTimeline, timelinePath, type MyTimeline as MyTimelineData, type PathStep, type TimelinePath } from "@/lib/myCase/timeline";
import { forCase, type CaseName } from "@/lib/myCase/whose";
import { dayCount, roadGlance, type RoadGlance } from "@/lib/myCase/roadGlance";
import { cn } from "@/lib/utils";

const day = (iso: string) => shortDate(iso) ?? iso;


/**
 * The waiting side's timeline: the person's own road as a path, by date. First the answer (the step they're at, how
 * long it's run, and what's dated next); then every step in order down one line, each with its span drawn on one shared
 * calendar (filed to decided, the open one to today, the likely decision window hatched after it), its dates, and the
 * wait between it and the step before. Done steps are green, the person's own lime, the rest open. A case manager's
 * timeline (every case on one chart) is one link away.
 */
export function MyTimeline({
  caseData,
  today,
  onShowAll,
  timeline,
  heading = "h1",
  title = "Your timeline",
  titlePrivate = false,
  of = null,
}: {
  caseData: Record<string, unknown>;
  today: string;
  onShowAll?: () => void;
  /** Another road's own timeline (the person's H-1B, visaTimeline); the green card road's when left out. */
  timeline?: MyTimelineData;
  heading?: "h1" | "h2";
  title?: string;
  /** The title is a name the person typed: masked while they share their screen. */
  titlePrivate?: boolean;
  /** Which case this is, under a title that doesn't say, when the account keeps more than one. */
  of?: CaseName | null;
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
  const glance = roadGlance(
    path.steps.map((s) => ({ id: s.key, name: s.title, state: s.state, events: s.events.map((e) => ({ label: e.phrase, date: e.date })) })),
    today,
  );
  const H = heading;
  const Step = heading === "h1" ? "h2" : "h3";
  const caseId = typeof caseData._id === "string" ? caseData._id : null;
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
        {onShowAll ? (
          <button type="button" onClick={onShowAll} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
            <ChartBarHorizontalIcon className="size-5" weight="bold" aria-hidden="true" /> Every case on one chart
          </button>
        ) : null}
      </div>{" "}

      {t.events.length === 0 ? (
        <div className="bg-tint p-5">
          <p className="text-base">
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
      ) : (
        <>
          <Answer heading={heading} title={title} glance={glance} path={path} window={window} finished={timeline ? "Every step done" : ownForm ? restingLabel(caseData as never) ?? "Every step done" : "Green card received"} today={today} />{" "}
          <section aria-label={`${title}, step by step`}>
            <Scale path={path} today={today} />
            <ol className="mt-2">
              {path.steps.map((s, i) => (
                <PathRow
                  key={s.key}
                  s={s}
                  next={path.steps[i + 1] ?? null}
                  path={path}
                  today={today}
                  window={windowRow === s.key ? window : null}
                  Heading={Step}
                />
              ))}
            </ol>
          </section>
        </>
      )}
    </div>
  );
}

/** Where the person is, how long it's run, and what's dated next: the answer before the path. */
function Answer({ heading, title, glance, path, window, finished, today }: { heading: "h1" | "h2"; title: string; glance: RoadGlance; path: TimelinePath; window: RoadWindow | null; finished: string; today: string }) {
  const here = glance.here ? path.steps[glance.here.index]! : null;
  // A step a denial stopped says so.
  const where = here ? (here.state === "stopped" ? `${here.title} denied` : here.title) : glance.finished ? finished : null;
  const since = glance.since;
  // The step's own first date reads in its own words ("Filed Jun 3, 2026"); a date from the step before says its step.
  const sinceWords = since ? (since.own && here ? (here.events.find((e) => e.date === since.date)?.label ?? since.label) : since.label) : null;
  // A date on the step they're at reads in its own words ("Interview"); one on another step says its step.
  const soon = glance.comingUp;
  const soonWords = soon ? (here && soon.step === here.title ? (here.events.find((e) => e.date === soon.date)?.label ?? soon.label) : soon.label) : "";
  const facts: { key: string; term: string; body: ReactNode }[] = [];
  // The estimate is said in the answer only when it's for the step they're at; the path draws it on its own step.
  if (window && here && WINDOW_STEP[window.step] === here.key) {
    facts.push({
      key: "window",
      term: window.basis === "nvc" ? NVC_REACHES : (windowSourceWords(window, day) ?? (window.to < today ? "Decision" : "Likely decided")),
      body: <span className="font-mono font-bold">{roadWindowWords(window, day, today)}</span>,
    });
  }
  if (glance.comingUp) {
    facts.push({
      key: "soon",
      term: "Coming up",
      body: (
        <>
          <span className="block font-semibold">
            <KeepWhole>{soonWords}</KeepWhole>
          </span>{" "}
          <span className="block text-sm text-muted-foreground">
            <span className="whitespace-nowrap font-mono">{day(glance.comingUp.date)}</span>
            {`, in ${dayCount(glance.comingUp.inDays)}`}
          </span>
        </>
      ),
    });
  }
  if (glance.first && glance.onRoadDays !== null && glance.onRoadDays > 0) {
    facts.push({
      key: "road",
      term: "On your road",
      body: (
        <>
          <span className="block font-mono font-bold">{dayCount(glance.onRoadDays)}</span>{" "}
          <span className="block text-sm text-muted-foreground">
            {"since "}
            <span className="whitespace-nowrap font-mono">{day(glance.first.date)}</span>
          </span>
        </>
      ),
    });
  }
  return (
    <section aria-label={heading === "h1" ? "Where you are" : `${title}: where you are`} className="object object-mine p-4 sm:p-6">
      {where ? (
        <p className="font-heading text-3xl font-bold leading-tight sm:text-4xl">
          <KeepWhole>{where}</KeepWhole>
        </p>
      ) : null}{" "}
      {since && sinceWords ? (
        <p className="mt-2 text-base text-muted-foreground">
          {here?.span?.open ? (
            <>
              <span className="font-mono font-bold text-foreground">{dayCount(here.span.days)}</span>
              {" so far. "}
            </>
          ) : null}
          <KeepWhole>{sinceWords}</KeepWhole>{" "}
          <span className="whitespace-nowrap font-mono">{day(since.date)}</span>.
        </p>
      ) : null}{" "}
      {facts.length > 0 ? (
        <dl className="mt-6 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-3">
          {facts.slice(0, 3).map((f) => (
            <div key={f.key} className="min-w-0">
              <dt className="text-sm text-muted-foreground">
                <KeepWhole>{f.term}</KeepWhole>
              </dt>{" "}
              <dd className="mt-0.5">{f.body}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

/** Where a day sits on the path's one calendar, as a share of the track. */
function placer(path: TimelinePath) {
  const from = dayNumber(path.from);
  const span = Math.max(1, dayNumber(path.to) - from);
  return (iso: string) => Math.min(100, Math.max(0, ((dayNumber(iso) - from) / span) * 100));
}

/** The years along the top of the tracks, and today. */
function Scale({ path, today }: { path: TimelinePath; today: string }) {
  const at = placer(path);
  const now = at(today);
  // A year that would print over today's mark gives way to it.
  const years = path.years.filter((y) => Math.abs(at(y) - now) > 9);
  return (
    <div aria-hidden="true" className="grid grid-cols-[2.75rem_1fr] gap-x-4">
      <span />
      <div className="relative h-7">
        {years.map((y) => (
          <Fragment key={y}>
            <span className="absolute bottom-0 -translate-x-1/2 font-mono text-sm text-muted-foreground" style={{ left: `${at(y)}%` }}>
              {y.slice(0, 4)}
            </span>{" "}
          </Fragment>
        ))}
        <span
          className={cn("absolute bottom-0 bg-foreground px-1.5 text-sm font-semibold text-background", now > 85 ? "-translate-x-full" : now > 15 ? "-translate-x-1/2" : "")}
          style={{ left: `${now}%` }}
        >
          Today
        </span>
      </div>
    </div>
  );
}

function PathRow({
  s,
  next,
  path,
  today,
  window,
  Heading,
}: {
  s: PathStep;
  next: PathStep | null;
  path: TimelinePath;
  today: string;
  window: RoadWindow | null;
  Heading: "h2" | "h3";
}) {
  const at = placer(path);
  const ahead = s.state === "ahead";
  const now = s.state === "now";
  const past = s.events.filter((e) => !e.ahead);
  const upcoming = s.events.filter((e) => e.ahead);
  return (
    <li aria-current={now ? "step" : undefined} className="grid grid-cols-[2.75rem_1fr] gap-x-4">
      {" "}
      {s.gap ? (
        <>
          <span aria-hidden="true" className={cn("mx-auto w-[3px]", s.state === "ahead" ? "bg-foreground/15" : "bg-foreground")} />
          <p className="pb-1 text-sm text-muted-foreground">
            <span className="font-mono font-bold text-foreground">{dayCount(s.gap)}</span>
            {" later"}
          </p>{" "}
        </>
      ) : null}
      <div className="flex flex-col items-center">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-11 shrink-0 items-center justify-center border-2 border-foreground",
            s.state === "done" && "bg-[var(--chart-green)] text-[#141414]",
            now && "bg-primary text-primary-foreground shadow-[3px_3px_0_var(--foreground)]",
            s.state === "stopped" && "bg-data-bad text-black",
            ahead && "bg-card",
          )}
        >
          {s.state === "done" ? (
            <CheckIcon className="size-5" weight="bold" />
          ) : now ? (
            <span className="size-3 bg-foreground" />
          ) : s.state === "stopped" ? (
            <XIcon className="size-5" weight="bold" />
          ) : null}
        </span>
        {next ? <span aria-hidden="true" className={cn("w-[3px] flex-1", next.state === "ahead" ? "bg-foreground/15" : "bg-foreground")} /> : null}
      </div>{" "}
      <div className={cn("min-w-0", next ? "pb-10" : "pb-2")}>
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <Heading className={cn("font-heading text-xl font-bold leading-tight", ahead && "text-muted-foreground")}>
            <KeepWhole>{s.title}</KeepWhole>
          </Heading>{" "}
          {s.span ? (
            <p className="text-base">
              <span className="font-mono font-bold">{dayCount(s.span.days)}</span>
              {s.span.open ? " so far" : ""}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">{ahead ? "Ahead" : s.state === "done" ? "Done" : s.state === "stopped" ? "Denied" : "Under way"}</p>
          )}
        </div>{" "}
        {s.span || window ? (
          <>
          {window ? (
            // Named on the span itself: moved left by its own share of its place, so it stays on the row.
            <div className="relative mt-2 h-5 text-sm font-semibold">
              <span className="absolute whitespace-nowrap" style={{ left: `${(at(window.from) + at(window.to)) / 2}%`, transform: `translateX(-${(at(window.from) + at(window.to)) / 2}%)` }}>
                {window.basis === "nvc" ? "NVC reaches it" : window.to < today ? "Was likely" : "Likely"}
              </span>
            </div>
          ) : null}{" "}
          <div aria-hidden="true" className={cn("relative h-4", window ? "mt-1" : "mt-2")}>
            <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-foreground/15" />
            {window ? (
              <span
                className="absolute inset-y-0 border-2 border-dashed border-foreground bg-hatch text-input"
                style={{ left: `${at(window.from)}%`, width: `max(0.5rem, ${at(window.to) - at(window.from)}%)` }}
              />
            ) : null}
            {s.span ? (
              <span
                className={cn(
                  "absolute inset-y-0 border-2 border-foreground",
                  s.span.open ? "bg-primary" : s.state === "stopped" ? "bg-data-bad" : "bg-[var(--chart-green)]",
                )}
                style={{ left: `${at(s.span.start)}%`, width: `max(0.5rem, ${at(s.span.end) - at(s.span.start)}%)` }}
              />
            ) : null}
            <span className="absolute -inset-y-1 w-0.5 bg-foreground" style={{ left: `${at(today)}%` }} />
          </div>
          </>
        ) : null}{" "}
        {s.span ? (
          <p className="sr-only">
            {`${day(s.span.start)} to ${s.span.open ? "today" : day(s.span.end)}${s.span.derived ? ", the wait between the steps" : ""}.`}
          </p>
        ) : null}{" "}
        {window && window.source === "posted" ? (
          <p className="mt-2 text-sm text-muted-foreground">{windowSourceWords(window, day)}</p>
        ) : null}{" "}
        {past.length > 0 || upcoming.length > 0 ? (
          <dl className="mt-3 max-w-lg space-y-1">
            {past.map((e) => (
              <div key={`${e.label}-${e.date}`} className="flex flex-wrap items-baseline justify-between gap-x-4">
                <dt className="min-w-0">
                  <KeepWhole>{e.label}</KeepWhole>
                </dt>{" "}
                <dd className="font-mono text-sm">{day(e.date)}</dd>
              </div>
            ))}
            {now && s.span?.open ? (
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <dt>
                  <span className="bg-foreground px-1.5 text-sm font-semibold text-background">Today</span>
                </dt>{" "}
                <dd className="font-mono text-sm font-bold">{day(today)}</dd>
              </div>
            ) : null}
            {upcoming.map((e) => (
              <div key={`${e.label}-${e.date}`} className="flex flex-wrap items-baseline justify-between gap-x-4">
                <dt className="min-w-0 font-semibold">
                  <KeepWhole>{e.label}</KeepWhole>
                </dt>{" "}
                <dd className="text-sm text-muted-foreground">
                  <span className="whitespace-nowrap font-mono font-bold text-foreground">{day(e.date)}</span>
                  {`, in ${dayCount(daysBetween(today, e.date))}`}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}{" "}
        {/* Each receipt's updates from the person's own USCIS account, beside the step's own dates. */}
        {(s.updates ?? []).map((u) => (
          <AccountUpdateList key={u.field} thing={u.thing} lines={u.lines} headingAs={Heading === "h2" ? "h3" : "h4"} className="max-w-lg" />
        ))}
      </div>
    </li>
  );
}
