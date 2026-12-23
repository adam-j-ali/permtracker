"use client";

import { caseRoadView, restingLabel, roadWindowWords, windowSourceWords } from "@/lib/caseRoadView";
import { caseKindOf, caseNameOf, type CaseName } from "@/lib/myCase/whose";
import { H1bCard } from "@/components/greenCard/WaitingHome";
import { SeasonalCard } from "@/components/greenCard/SeasonalCard";
import { isOwnSeasonal } from "@/lib/myCase/seasonalSteps";
import { RoadStations } from "@/components/greenCard/JourneyMap";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon, ListBulletsIcon } from "@phosphor-icons/react";

import { shortDate } from "@convex/lib/months";
import { AddToMyRoad } from "@/components/dashboard/AddToMyRoad";
import { KeepWhole } from "@/components/ui/keep-whole";
import { WindowBar } from "@/components/data/WindowBar";
import { myCaseRoad } from "@/lib/myCase/road";
import { dayCount, roadGlance } from "@/lib/myCase/roadGlance";
import { readerToday } from "@/lib/readerToday";
import { roadDeadlines } from "@/lib/greenCard/doNow";
import { daysBetween } from "@convex/lib/time";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import { useRoadWindow } from "./useRoadWindow";
import { cn } from "@/lib/utils";
import { ShareMyCasesButton, useCaseCards } from "@/components/share/ShareMyCasesButton";
import { CasesAtAGlance } from "./CasesAtAGlance";
import { DeleteBar, PickBox, SelectToDeleteProvider, SelectToggle, useSelectToDelete } from "./SelectToDelete";
import { lowerFirst } from "@convex/lib/format";

export interface MyCaseCard {
  _id: string;
  householdRole?: "spouse" | "child" | null;
  [field: string]: unknown;
}

/**
 * The waiting side's "Your cases": a card per road the person keeps, theirs first and full width, then a spouse's or
 * child's smaller beside each other. Each card answers where the road is (the step, and how long since it began),
 * draws the road as the journey map does (RoadStations), and lists what's dated around it and the road's numbers,
 * then opens the road's own page. Below them, the box that adds any number to the road; the case manager's full list
 * is one link away.
 */
export function MyCasesList({ cases: saved, onShowAll, today = readerToday() }: { cases: MyCaseCard[]; onShowAll: () => void; today?: string }): ReactNode {
  // The visa bulletin read for each case's line: a road's visa step ticks only once its priority date is current.
  const withVisa = useVisaCurrent(saved);
  const cases = saved.map((c) => withVisa(c));
  const cards = useCaseCards(saved, today);
  const picking = useSelectToDelete();
  // Each checkbox names its case the way its card does (caseNameOf), so two cases never both read "Select your case".
  const pickName = (c: MyCaseCard) => {
    const n = caseNameOf(c, cases);
    return n.named ? n.title : lowerFirst(n.title);
  };
  return (
    <SelectToDeleteProvider value={picking}>
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-bold leading-tight sm:text-4xl">Your cases</h1>{" "}
          <p className="mt-1 text-base text-muted-foreground">Where each of your cases stands.</p>
        </div>{" "}
        <button type="button" onClick={onShowAll} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
          <ListBulletsIcon className="size-5" weight="bold" aria-hidden="true" /> Every case in a list
        </button>{" "}
        <SelectToggle on={picking.on} start={picking.start} stop={picking.stop} />
      </div>{" "}
      {cards.length > 0 ? (
        <div className="space-y-5">
          <CasesAtAGlance cards={cards} today={today} />{" "}
          <ShareMyCasesButton cards={cards} today={today} />
        </div>
      ) : null}{" "}
      <ul className="grid grid-cols-1 items-start gap-6 md:grid-cols-2 [&>*]:min-w-0">
        {cases.map((c) => {
          // The person's own H-1B is its own card, never a green card road read from its empty steps.
          if ((c as { ownVisa?: boolean }).ownVisa === true) {
            return (
              <li key={c._id} className="relative md:col-span-2">
                <PickBox id={c._id} name={pickName(c)} />
                <H1bCard c={c as unknown as Parameters<typeof H1bCard>[0]["c"]} titled />
              </li>
            );
          }
          // Their own H-2 or CW-1 case has two steps of its own, never a green card road's.
          if (isOwnSeasonal(c)) {
            return (
              <li key={c._id} className="relative md:col-span-2">
                <PickBox id={c._id} name={pickName(c)} />
                <SeasonalCard c={c} title={caseNameOf(c, cases).title} />
              </li>
            );
          }
          const family = !!c.householdRole;
          return (
            <li key={c._id} className={family ? "relative" : "relative md:col-span-2"}>
              <PickBox id={c._id} name={pickName(c)} />
              {/* A road beside another case of the person's own (a second road, their H-1B) is headed by its kind
                  ("Your green card through a job"), never a bare "Your case" (src/lib/myCase/whose.ts). */}
              <RoadCard c={c} today={today} compact={family} kind={caseKindOf(c, cases)} name={caseNameOf(c, cases)} />
            </li>
          );
        })}
      </ul>{" "}
      <DeleteBar picked={picking.picked} done={picking.stop} />
      {/* Quieter than on an empty home: here the person's own cards lead and adding one more is secondary. */}
      <AddToMyRoad quiet />
    </div>
    </SelectToDeleteProvider>
  );
}

/** A number on the road, as typed on the case page: the step's case or receipt number, NVC's case number. */
function roadNumbers(c: MyCaseCard): { label: string; value: string }[] {
  return myCaseRoad(c)
    .steps.flatMap((s) => s.numbers)
    .filter((n) => n.value && (n.kind === "number" || n.field === "nvcCaseNumber"))
    .map((n) => ({ label: n.label, value: n.value! }));
}

function RoadCard({ c, today, compact, kind, name }: { c: MyCaseCard; today: string; compact: boolean; kind: string | null; name: CaseName }) {
  // The home's own road, so the step and its count read the same on both pages.
  const steps = caseRoadView(c as never);
  const g = roadGlance(steps, today);
  // The name the person gave the case, else the one the app gives it: two roads of the person's own are each headed by
  // their kind, never both "Your case" (caseNameOf, the one rule the home's lines are named by too).
  const whose = name.title;
  const ownName = name.named;
  // A step under way names where the road is; a road at rest says how it rests (TPS denied, re-registered, the card);
  // a stop says the step was denied.
  const where =
    g.here?.state === "now"
      ? g.here.name
      : restingLabel(c as never, steps) ?? (g.here ? (g.here.state === "stopped" ? `${g.here.name} denied` : g.here.name) : "Case closed");
  const progress = g.here ? `Step ${g.here.index + 1} of ${g.total}` : `${g.done} of ${g.total} steps done`;
  const numbers = roadNumbers(c);
  const employer = typeof c.employerName === "string" && c.employerName.trim() !== "" ? c.employerName : null;
  const id = `road-${c._id}`;
  // When the step they're at is likely decided, on the person's own card: the case page's own estimate, said only
  // under the step it's for.
  const estimate = useRoadWindow(c, !compact);
  const window = estimate && g.here && steps[g.here.index]?.id === estimate.step ? estimate : null;
  const facts: { key: string; term: string; body: ReactNode }[] = [];
  // The road's soonest deadline (an RFE's answer, the I-140's filing, a denied PERM's review), the home's own rule.
  const due = compact ? null : (roadDeadlines(c as never, today)[0] ?? null);
  if (due) {
    facts.push({
      key: "due",
      term: "To do",
      body: (
        <>
          <span className="block font-semibold">
            <KeepWhole>{due.what}</KeepWhole>
          </span>{" "}
          <span className="block text-sm text-muted-foreground">
            <span className="whitespace-nowrap font-mono">{shortDate(due.due)}</span>
            {`, in ${dayCount(daysBetween(today, due.due))}`}
          </span>
        </>
      ),
    });
  }
  if (window) {
    // A window that ended before today isn't "likely" any more: it says when most were decided, and that this one is past it.
    const past = window.to < today;
    facts.push({
      key: "window",
      term: windowSourceWords(window, (d) => shortDate(d) ?? d) ?? (past ? "Most were decided by" : "Likely decided"),
      body: past ? (
        <span className="block">
          <span className="font-mono font-bold">{shortDate(window.to) ?? window.to}</span>
          {", and yours is past that"}
        </span>
      ) : (
        <span className="block font-mono font-bold">
          {roadWindowWords(window, (d) => shortDate(d) ?? d, today)}
        </span>
      ),
    });
  }
  if (g.comingUp) {
    facts.push({
      key: "soon",
      term: "Coming up",
      body: (
        <>
          <span className="block font-semibold">
            <KeepWhole>{g.comingUp.label}</KeepWhole>
          </span>{" "}
          <span className="block text-sm text-muted-foreground">
            <span className="whitespace-nowrap font-mono">{shortDate(g.comingUp.date)}</span>
            {`, in ${dayCount(g.comingUp.inDays)}`}
          </span>
        </>
      ),
    });
  }
  // The newest date, unless it's the one the answer above already dates the step from.
  if (g.latest && !(g.since && g.since.date === g.latest.date && g.since.label === g.latest.label)) {
    facts.push({
      key: "latest",
      term: "Latest",
      body: (
        <>
          <span className="block font-semibold">
            <KeepWhole>{g.latest.label}</KeepWhole>
          </span>{" "}
          <span className="block font-mono text-sm text-muted-foreground">{shortDate(g.latest.date)}</span>
        </>
      ),
    });
  }
  // A family member's card keeps to what's its own; the step after is on the person's own card.
  if (g.next && !compact) {
    facts.push({
      key: "next",
      term: "Next step",
      body: (
        <span className="block font-semibold">
          <KeepWhole>{g.next}</KeepWhole>
        </span>
      ),
    });
  }
  for (const n of numbers) {
    facts.push({
      key: n.label,
      term: n.label,
      body: (
        <span className="block font-mono font-bold" data-private>
          {n.value}
        </span>
      ),
    });
  }
  if (employer) {
    facts.push({
      key: "employer",
      term: "Employer",
      body: (
        <span className="block font-semibold" data-private>
          {employer}
        </span>
      ),
    });
  }

  return (
    <article aria-labelledby={id} className={cn("flex flex-col", compact ? "object" : "object object-mine")}>
      <div className={compact ? "p-4" : "p-4 sm:p-6"}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          {/* A name the person gave the case is theirs: masked when the screen-sharing mask is on. */}
          <h2 id={id} className="font-heading text-xl font-bold leading-tight" data-private={ownName ? true : undefined}>
            <KeepWhole>{whose}</KeepWhole>
          </h2>{" "}
          <p className="text-sm text-muted-foreground">
            <KeepWhole>{kind && ownName ? `${kind}, ${progress.toLowerCase()}` : progress}</KeepWhole>
          </p>
        </div>{" "}
        <p className={cn("mt-4 font-heading font-bold leading-tight", compact ? "text-2xl" : "text-3xl sm:text-4xl")}>
          <KeepWhole>{where}</KeepWhole>
        </p>{" "}
        {g.since ? (
          <p className="mt-2 text-base text-muted-foreground">
            {g.here?.state === "now" ? (
              <>
                <span className={cn("font-heading font-bold tabular-nums text-foreground", compact ? "text-xl" : "text-3xl")}>{dayCount(g.since.days)}</span>
                {" so far. "}
              </>
            ) : null}
            {/* A denial already named above ("PERM denied") is dated only. */}
            <KeepWhole>{g.since.label === where ? "On" : g.since.label}</KeepWhole>{" "}
            <span className="whitespace-nowrap font-mono">{shortDate(g.since.date)}</span>.
          </p>
        ) : null}{" "}
        {/* Days so far against the likely window, the home's own bar, where the step has one with two ends. */}
        {window && g.here && window.from < window.to ? (
          <WindowBar
            w={{ started: steps[g.here.index]?.started ?? null, from: window.from, to: window.to, likely: null }}
            today={today}
            className="mt-4 max-w-xl"
          />
        ) : null}{" "}
        <RoadStations steps={steps.map((s) => ({ key: s.id, name: s.name, state: s.state }))} label={`${whose}, step by step`} names={!compact} mine={!c.householdRole} className="mt-5" />
      </div>{" "}
      {facts.length > 0 ? (
        <dl className={cn("grid grid-cols-1 gap-x-8 gap-y-4 border-t-2 border-border bg-tint px-4 py-4", !compact && "sm:grid-cols-3 sm:px-6")}>
          {facts.map((f) => (
            <div key={f.key} className="min-w-0">
              <dt className="text-sm text-muted-foreground">
                <KeepWhole>{f.term}</KeepWhole>
              </dt>{" "}
              <dd className="mt-0.5 break-words">{f.body}</dd>
            </div>
          ))}
        </dl>
      ) : null}{" "}
      <p className={cn("px-4 py-1", !compact && "sm:px-6")}>
        <Link href={`/cases/${c._id}`} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
          {ownName ? (
            <span>
              {"Open "}
              <span data-private>
                <KeepWhole>{whose}</KeepWhole>
              </span>
            </span>
          ) : (
            <KeepWhole>{`Open ${lowerFirst(whose)}`}</KeepWhole>
          )}{" "}
          <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
        </Link>
      </p>
    </article>
  );
}
