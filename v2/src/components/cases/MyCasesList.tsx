"use client";

import { caseRoadView, restingLabel, stepOfWindow, type RoadWindow } from "@/lib/caseRoadView";
import { caseKindOf, caseNameOf, type CaseName } from "@/lib/myCase/whose";
import { H1bCard } from "@/components/greenCard/WaitingHome";
import { SeasonalCard } from "@/components/greenCard/SeasonalCard";
import { isOwnSeasonal } from "@/lib/myCase/seasonalSteps";
import { RoadStations } from "@/components/greenCard/JourneyMap";
import { IntentLink } from "@/components/ui/intent-link";
import { caseStepHref } from "@/lib/cases/stepLink";
import { dolCasePageHref, receiptPageHref } from "@/lib/cases/publicLinks";
import type { ReactNode } from "react";
import { ListBulletsIcon } from "@phosphor-icons/react";

import { shortDate } from "@convex/lib/months";
import AddCaseButton from "@/components/dashboard/AddCaseButton";
import { KeepWhole } from "@/components/ui/keep-whole";
import { CardPicture } from "@/components/ui/page-picture";
import { stepPicture } from "@/lib/dayPictures";
import { goalUnknown, myCaseRoad, waitingSince } from "@/lib/myCase/road";
import { UnknownCaseCard } from "./GoalAsk";
import { dayCount, roadGlance } from "@/lib/myCase/roadGlance";
import { readerToday } from "@/lib/readerToday";
import { roadDeadlines } from "@/lib/greenCard/doNow";
import { daysBetween } from "@convex/lib/time";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import { RoadWindowOf, useWindowsByCase } from "./RoadWindowOf";
import { StepWindowAnswer } from "./StepWindowAnswer";
import { cn } from "@/lib/utils";
import { cardKeyAt } from "@/lib/myCase/caseCards";
import { APP_PAGE_TITLE, CARD_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { ShareMyCasesButton, useCaseCards } from "@/components/share/ShareMyCasesButton";
import { CaseActions } from "./CaseActions";
import { CasesAtAGlance } from "./CasesAtAGlance";
import { DeleteBar, PickBox, SelectToDeleteProvider, SelectToggle, useSelectToDelete } from "./SelectToDelete";
import { lowerFirst } from "@convex/lib/format";

export interface MyCaseCard {
  _id: string;
  householdRole?: "spouse" | "child" | null;
  [field: string]: unknown;
}

/**
 * The waiting side's "Your cases": a row per form with when it's likely decided, then a card per road the person keeps,
 * theirs first and full width, then a spouse's or child's smaller beside each other. Each card answers where the road is
 * (the step, how long since it began, when it should end), draws the road as the journey map does (RoadStations), and
 * lists what's dated around it and the road's numbers, with the buttons that open the case and change its dates. Adding
 * one is the button beside the title; the case manager's full list is one link away.
 */
export function MyCasesList({ cases: saved, onShowAll, today = readerToday() }: { cases: MyCaseCard[]; onShowAll: () => void; today?: string }): ReactNode {
  // The visa bulletin read for each case's line: a road's visa step ticks only once its priority date is current.
  const withVisa = useVisaCurrent(saved);
  const cases = saved.map((c) => withVisa(c));
  const cards = useCaseCards(saved.filter((c) => !goalUnknown(c)), today);
  const picking = useSelectToDelete();
  // A spouse's and a child's cards sit side by side; one alone takes the row.
  const families = cases.filter((c) => c.householdRole).length;
  // When each case's step is likely decided.
  const [windows, onRead] = useWindowsByCase();
  const likely = new Map(
    cases.flatMap((c) => {
      const w = windowHere(c, windows[c._id]);
      const key = w ? cardKeyAt(c, w.step) : null;
      return w && key ? [[key, w] as const] : [];
    }),
  );
  const rows = cards.length > 1;
  // Each checkbox names its case the way its card does (caseNameOf), so two cases never both read "Select your case".
  const pickName = (c: MyCaseCard) => {
    const n = caseNameOf(c, cases);
    return n.named ? n.title : lowerFirst(n.title);
  };
  return (
    <SelectToDeleteProvider value={picking}>
    <div className="space-y-10">
      {cases.map((c) => (
        <RoadWindowOf key={c._id} row={c} onRead={onRead} />
      ))}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <h1 className={APP_PAGE_TITLE}>Your cases</h1>{" "}
          <AddCaseButton />
        </div>{" "}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <button type="button" onClick={onShowAll} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
            <ListBulletsIcon className="size-5" weight="bold" aria-hidden="true" /> Every case in a list
          </button>{" "}
          <SelectToggle on={picking.on} start={picking.start} stop={picking.stop} />
        </div>
      </div>{" "}
      <CasesAtAGlance cards={cards} today={today} likely={likely} />{" "}
      <CaseList titled={rows}>
        <ul className="grid grid-cols-1 items-start gap-6 md:grid-cols-2 [&>*]:min-w-0">
          {cases.map((c) => {
            // The person's own H-1B is its own card, never a green card road read from its empty steps.
            if ((c as { ownVisa?: boolean }).ownVisa === true) {
              return (
                <li key={c._id} className="relative md:col-span-2">
                  <PickBox id={c._id} name={pickName(c)} />
                  <H1bCard c={c as unknown as Parameters<typeof H1bCard>[0]["c"]} titled inList={rows} window={windowHere(c, windows[c._id])} />
                </li>
              );
            }
            // Their own H-2 or CW-1 case has two steps of its own, never a green card road's.
            if (isOwnSeasonal(c)) {
              return (
                <li key={c._id} className="relative md:col-span-2">
                  <PickBox id={c._id} name={pickName(c)} />
                  <SeasonalCard c={c} title={caseNameOf(c, cases).title} inList={rows} window={windowHere(c, windows[c._id])} />
                </li>
              );
            }
            // No road or step until someone says what it's for.
            if (goalUnknown(c)) {
              return (
                <li key={c._id} className="relative md:col-span-2">
                  <PickBox id={c._id} name={pickName(c)} />
                  <UnknownCaseCard caseId={c._id} role={c.householdRole} heading={rows ? "h3" : "h2"} />
                </li>
              );
            }
            const family = !!c.householdRole;
            return (
              <li key={c._id} className={family && families > 1 ? "relative" : "relative md:col-span-2"}>
                <PickBox id={c._id} name={pickName(c)} />
                {/* A road beside another case of the person's own (a second road, their H-1B) is headed by its kind
                    ("Your EB-2 green card"), never a bare "Your case" (src/lib/myCase/whose.ts). */}
                <RoadCard c={c} today={today} compact={family} kind={caseKindOf(c, cases)} name={caseNameOf(c, cases)} window={family && rows ? null : windowHere(c, windows[c._id])} heading={rows ? "h3" : "h2"} />
              </li>
            );
          })}
        </ul>
      </CaseList>{" "}
      {cards.length > 0 ? <ShareMyCasesButton cards={cards} today={today} /> : null}{" "}
      <DeleteBar picked={picking.picked} done={picking.stop} />
    </div>
    </SelectToDeleteProvider>
  );
}

/** The cards under a heading of their own when the rows stand above them; on their own the page's title is enough. */
function CaseList({ titled, children }: { titled: boolean; children: ReactNode }) {
  if (!titled) return children;
  return (
    <section aria-labelledby="case-by-case">
      <h2 id="case-by-case" className={SECTION_TITLE}>
        Each case, step by step
      </h2>{" "}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** A case's window when it's for a step the case is at; an estimate for any other step isn't said here. */
function windowHere(c: MyCaseCard, w: RoadWindow | null | undefined): RoadWindow | null {
  return w && stepOfWindow(c, w, caseRoadView(c as never))?.state === "now" ? w : null;
}

/** A number on the road, as typed on the case page: the step's case or receipt number, NVC's case number. */
function roadNumbers(c: MyCaseCard): { label: string; value: string }[] {
  return myCaseRoad(c)
    .steps.flatMap((s) => s.numbers)
    .filter((n) => n.value && (n.kind === "number" || n.field === "nvcCaseNumber"))
    .map((n) => ({ label: n.label, value: n.value! }));
}

function RoadCard({
  c,
  today,
  compact,
  kind,
  name,
  window,
  heading: H,
}: {
  c: MyCaseCard;
  today: string;
  compact: boolean;
  kind: string | null;
  name: CaseName;
  /** When the step it's at is likely decided: the case page's own estimate. A family member's is on its row above, when there are rows. */
  window: RoadWindow | null;
  heading: "h2" | "h3";
}) {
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
  const dated = window ? steps.find((s) => s.id === window.step) : null;
  const facts: { key: string; term: string; body: ReactNode; wide?: boolean }[] = [];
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
  // A last day that's something to do by then is said once, as that.
  if (g.comingUp && g.comingUp.date !== due?.due) {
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
    const record = dolCasePageHref(n.value) ?? receiptPageHref(n.value);
    facts.push({
      key: n.label,
      term: n.label,
      // A PERM or wage request number is wider than half a phone's card.
      wide: n.value.length > 13,
      body: record ? (
        <IntentLink href={record} className="link inline-flex min-h-11 max-w-full items-center break-all font-mono font-bold" data-private>
          {n.value}
        </IntentLink>
      ) : (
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
      wide: true,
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
        {/* The step it's at, or the road's end once every step is done. */}
        <CardPicture name={g.here ? stepPicture({ key: steps[g.here.index]!.id, name: g.here.name }) : "certificate"} />{" "}
        {/* A name the person gave the case is theirs: masked when the screen-sharing mask is on. */}
        <H id={id} className={CARD_TITLE} data-private={ownName ? true : undefined}>
          <KeepWhole>{whose}</KeepWhole>
        </H>{" "}
        <p className="mt-1 text-sm text-muted-foreground">
          <KeepWhole>{kind && ownName ? `${kind}, ${progress.toLowerCase()}` : progress}</KeepWhole>
        </p>{" "}
        {/* Where it is, then when that should end: side by side where there's room. */}
        <div className="mt-4 flex flex-wrap gap-x-12 gap-y-5 [&>*]:min-w-0">
          <div className="flex-1 basis-full lg:basis-0">
            <p className={cn("font-heading font-bold leading-tight", compact ? "text-2xl" : "text-3xl sm:text-4xl")}>
              <KeepWhole>{where}</KeepWhole>
            </p>{" "}
            {g.since ? (
              <p className="mt-2 text-base text-muted-foreground">
                {g.here?.state === "now" ? (
                  <>
                    <span className={cn("font-heading font-bold tabular-nums text-foreground", compact ? "text-xl" : "text-3xl")}>{dayCount(g.since.days)}</span>
                    {" ago: "}
                  </>
                ) : null}
                {/* A denial already named above ("PERM denied") is dated only. */}
                <KeepWhole>{g.since.label === where ? "On" : g.since.label}</KeepWhole>{" "}
                <span className="whitespace-nowrap font-mono">{shortDate(g.since.date)}</span>.
              </p>
            ) : null}
          </div>{" "}
          {window && dated ? (
            <div className="flex-1 basis-full lg:basis-0">
              <StepWindowAnswer c={c} step={{ name: dated.name, started: waitingSince(myCaseRoad(c).steps, window.step) }} w={window} today={today} />
            </div>
          ) : null}
        </div>{" "}
        <RoadStations steps={steps.map((s) => ({ key: s.id, name: s.name, state: s.state }))} label={`${whose}, step by step`} names={!compact} mine={!c.householdRole} hrefFor={(key) => caseStepHref(c._id, key)} className="mt-5" />
      </div>{" "}
      {facts.length > 0 ? (
        <dl className={cn("grid grid-cols-1 gap-x-4 gap-y-4 border-t-2 border-border bg-tint px-4 py-4 min-[360px]:grid-cols-2 sm:gap-x-8", !compact && "sm:grid-cols-3 sm:px-6")}>
          {facts.map((f) => (
            <div key={f.key} className={cn("min-w-0", f.wide && (compact ? "min-[360px]:col-span-2" : "min-[360px]:max-sm:col-span-2"))}>
              <dt className="text-sm text-muted-foreground">
                <KeepWhole>{f.term}</KeepWhole>
              </dt>{" "}
              <dd className="mt-0.5 break-words">{f.body}</dd>
            </div>
          ))}
        </dl>
      ) : null}{" "}
      <CaseActions id={c._id} name={ownName ? whose : lowerFirst(whose)} className={cn("p-4", !compact && "sm:px-6")} />
    </article>
  );
}
