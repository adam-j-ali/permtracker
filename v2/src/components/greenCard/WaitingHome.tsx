"use client";

import { familyRoads } from "@convex/lib/ownRoad";
import { roadCaseOf, visaCaseOf } from "@/lib/myCase/roadCase";
import { NewUpdates } from "@/components/updates/NewUpdates";
import { LcaClosedNote } from "@/components/cases/detail/LcaClosedNote";
import { Gauge } from "@/components/data/Gauge";
import { RingFigure } from "@/components/data/RingChart";
import { h1bPetitionWindow } from "@convex/lib/road/h1bPetitionWindow";
import { h1bSteps } from "@/lib/myCase/h1bSteps";
import { dayCount } from "@/lib/myCase/roadGlance";
import { isOwnSeasonal, seasonalSteps } from "@/lib/myCase/seasonalSteps";
import { caseNameOf, manyCases, type CaseName } from "@/lib/myCase/whose";
import { SeasonalCard } from "./SeasonalCard";
import { workVisaWhen } from "@/lib/greenCard/workVisaWhen";
import { StepRows } from "./StepRows";
import { VisaPetitionAnswer } from "@/components/cases/StepWindowAnswer";
import { asylumNextStep, caseRoadView, greenCardRoadTitle, needsStepFigures, ownRoadNameOf, roadNameOf, type RoadWindow } from "@/lib/caseRoadView";
import { hasNoGreenCard } from "@convex/lib/perm/greenCard";
import { mainCaseOf } from "@/lib/greenCard/build";
import { JourneyMap, RoadStations, type JourneyLane } from "./JourneyMap";
import { caseStepHref, drawsH1bSteps } from "@/lib/cases/stepLink";
import { LaneWhen } from "./LaneWhen";
import { HereCard, RoadsCompare } from "./HowYouCompare";
import { useHereBeside } from "@/hooks/useHereBeside";
import { useStepFigures } from "@/hooks/useStepFigures";
import { Fragment, type ReactNode } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { api } from "@convex/_generated/api";
import { upperFirst } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";
import { sixYearEnd } from "@convex/lib/perm/calculators/h1b";
import { optClock } from "@convex/lib/optRoad";
import { daysBetween } from "@convex/lib/time";
import { OptCapGapNote, OptClockLines } from "@/components/cases/detail/OptNote";
import { useFirstQuery, useReaderDay } from "@/components/app/FirstReads";
import { CaseActions } from "@/components/cases/CaseActions";
import { SharedWithYouList } from "@/components/cases/shared/SharedWithYouList";
import AddCaseButton from "@/components/dashboard/AddCaseButton";
import { DashboardSkeleton } from "@/components/dashboard/DashboardShell";
import { AddToMyRoad } from "@/components/dashboard/AddToMyRoad";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { KeepWhole } from "@/components/ui/keep-whole";
import { CardPicture } from "@/components/ui/page-picture";
import { stepPicture } from "@/lib/dayPictures";
import { formatInt } from "@/lib/format";
import { toast } from "@/lib/toast";
import { WAITING_HOME_NAME } from "@/lib/constants/navigation";
import { APP_PAGE_TITLE, CARD_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import { useGreenCardHome } from "./YourGreenCardHome";
import { ShareMyCasesButton, useCaseCards } from "@/components/share/ShareMyCasesButton";
import { RoadAsk } from "./RoadAsk";
import { HomeGoalCard } from "@/components/cases/GoalAsk";
import { goalUnknown } from "@/lib/myCase/road";
import type { Id } from "../../../convex/_generated/dataModel";
import { RoadAlerts } from "./YourAlerts";
import { datesOf, SOON_DAYS, YourDates } from "./YourDates";
import { nonBlankString } from "@convex/lib/readValues";

type CaseRow = Record<string, unknown> & { _id: string; isSample?: boolean; ownVisa?: boolean; caseType?: string };

const NO_CASES: CaseRow[] = [];

/**
 * The waiting side's home, "Your journey" everywhere it's named (the heading, the menu, the browser tab, the
 * breadcrumbs, the welcome email's button), whatever the person is working toward. Their own H-1B
 * (myRoad.ensureVisa) is its own card; the green card road is the green card home (YourGreenCardHome, its section
 * headed "Your case"), which never reads the H-1B as a green card step.
 */
export function WaitingHome(): ReactNode {
  const cases = useFirstQuery(api.cases.list, {}) as CaseRow[] | undefined;
  // Receipts followed from the case status page, with or without a road: the green card home lists them (Dec 10 2026:
  // two follows were invisible in the app for someone with no road, while their emails kept coming).
  const mine = useFirstQuery(api.caseReceipts.mine);
  const prefs = useFirstQuery(api.emailPrefs.mine);
  // The visa bulletin read for each case's line: a lane's visa step ticks only once its priority date is current.
  const withVisa = useVisaCurrent(cases?.filter((c) => c.isSample !== true));
  const dates = datesOf(useFirstQuery(api.dashboard.getDeadlines));
  const today = useReaderDay();
  const cards = useCaseCards(cases?.filter((c) => !goalUnknown(c)) ?? NO_CASES, today);
  const loading = cases === undefined || mine === undefined || prefs === undefined;
  const follows = (mine?.followed?.length ?? 0) > 0;
  const all = (cases ?? NO_CASES).map((c) => withVisa(c)) as unknown as (CaseRow & { _creationTime: number })[];
  // A case nobody has said the purpose of is asked about, never drawn: it has no road or step yet (goalUnknown).
  const unknown = all.filter((c) => c.isSample !== true && !c.duplicateOf && goalUnknown(c));
  const rows = all.filter((c) => !goalUnknown(c));
  const visa = visaCaseOf(rows);
  const road = roadCaseOf(rows);
  // A green card case of its own beside the road (an I-140 beside a family I-130, myRoad.add): its own lane.
  const others = rows.filter(
    (c) => c !== road && c.isSample !== true && !c.householdRole && !c.duplicateOf && c.ownVisa !== true && (c.caseType ?? "green-card") === "green-card",
  );
  // The green card home below reads green card roads only: a road with no green card at its end is drawn in its lane and
  // on its own page.
  const greenCardRoad = [road, ...others].some((c) => c && !hasNoGreenCard(c));
  // The person's own OPT, with its unemployment days counted, under the map.
  const opt = [road, ...others].find((c) => c?.caseBasis === "opt") ?? null;
  // The household's roads (a spouse's, then each child's), each its own lane after the person's own.
  const household = familyRoads(rows.filter((c) => c.isSample !== true && !c.duplicateOf) as never) as unknown as CaseRow[];
  // The person's own H-2A, H-2B and CW-1 cases, one for each season's number (myRoad.add).
  const seasonal = rows.filter((c) => isOwnSeasonal(c) && c.isSample !== true && !c.duplicateOf);
  // The road the green card home's answer card speaks for (mainCaseOf) says when there; every other road says it here.
  const main = greenCardRoad ? mainCaseOf(rows.filter((c) => (c.caseType ?? "green-card") === "green-card" && !hasNoGreenCard(c)) as never) : null;
  const answerKey = [road, ...others].find((c) => c && String(c._id) === String(main?._id))?._id;
  const saysWhen = (c: CaseRow): JourneyLane =>
    c._id === answerKey ? laneOf(c, rows, today) : { ...laneOf(c, rows, today), when: <LaneWhen c={c as unknown as Record<string, unknown>} /> };
  const lanes: JourneyLane[] = [
    ...(road ? [saysWhen(road)] : []),
    ...others.map((c) => saysWhen(c)),
    ...household.map((c) => familyLaneOf(c, rows, today)),
    ...(visa
      ? [
          {
            key: String(visa._id),
            linked: drawsH1bSteps(visa),
            ...laneName(visa, rows, "H-1B"),
            steps: h1bSteps(visa, today).map((s) => ({ key: s.key, name: s.name, state: s.state, started: s.started })),
            when: <LaneWhen c={visa as unknown as Record<string, unknown>} />,
          },
        ]
      : []),
    ...seasonal.map((c) => ({
      key: String(c._id),
      ...laneName(c, rows, caseNameOf(c, rows).title.replace(/^Your /, "")),
      steps: seasonalSteps(c).map((s) => ({ key: s.key, name: s.name, state: s.state, started: s.started })),
      when: <LaneWhen c={c as unknown as Record<string, unknown>} />,
    })),
  ];
  const yourDates = (
    <YourDates
      dates={dates}
      nameOf={(id) => {
        const c = rows.find((r) => String(r._id) === id);
        return c ? caseNameOf(c, rows) : null;
      }}
    />
  );
  // Late or near, a date comes before any figure.
  const datesFirst = dates.length > 0 && dates[0]!.daysUntil <= SOON_DAYS;
  // The cases a law firm shares: the person's whole road until they keep one of their own, then the last thing here.
  const shared = (
    <ErrorBoundary fallback={<></>}>
      <SharedWithYouList />
    </ErrorBoundary>
  );
  const unlike = [road, ...others].filter((c): c is NonNullable<typeof c> => !!c && c.isSample !== true && hasNoGreenCard(c));
  const ownCompared = unlike.map((c) => (
    <ErrorBoundary key={c._id} fallback={<></>}>
      <OwnRoadCompare c={c as unknown as Record<string, unknown>} whose={manyCases(rows) ? caseNameOf(c, rows) : null} />
    </ErrorBoundary>
  ));
  // The green card home's figures, once, for each part it has on this page.
  const home = useGreenCardHome({
    enabled: !loading && (greenCardRoad || follows),
    placed: true,
    headingAs: "h2",
    mapAbove: lanes.length > 0,
    answerPlace: answerKey !== undefined,
    otherRoads: ownCompared,
  });
  if (loading) return <DashboardSkeleton />;
  // The case the page answers for leads; the rest keep their order.
  const drawnLanes = lanes
    .map((l) => (l.key === String(answerKey) ? { ...l, answer: <div className="empty:hidden" onClickCapture={home.track}>{home.answer}</div> } : l))
    .sort((a, b) => Number(!!b.answer) - Number(!!a.answer));
  const empty = lanes.length === 0 && unknown.length === 0;
  const asked = (c: CaseRow) => <HomeGoalCard key={c._id} caseId={c._id as Id<"cases">} role={c.householdRole} />;
  return (
    <div className="space-y-12">
      {/* The title sits with the map it heads, closer than the blocks after it. */}
      <div className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div>
            <h1 className={APP_PAGE_TITLE}>{WAITING_HOME_NAME}</h1>
          </div>{" "}
          {empty ? null : <AddCaseButton tour="add-receipt" />}
        </header>{" "}
        {empty ? shared : null}{" "}
        {/* With no case yet, the box itself; after the first, the button above opens the page that holds it. */}
        {empty ? (
          <ErrorBoundary fallback={<></>}>
            {/* The road takes the box's place once a number is on it, so what was filled in is said in a toast. */}
            <AddToMyRoad welcome onAdded={(message) => toast.success(message)} />
          </ErrorBoundary>
        ) : null}{" "}
        <div className="empty:hidden" onClickCapture={home.track}>{home.today}</div>{" "}
        <NewUpdates cases={rows as never} />{" "}
        {unknown.filter((c) => !c.householdRole).map(asked)}{" "}
        {/* The road first: with one case it's almost surely theirs, and the question under it changes nothing they see. */}
        <JourneyMap lanes={drawnLanes} today={today} />{" "}
        {/* A spouse's or child's case asks after the person's own road, never above it. */}
        {unknown.filter((c) => !!c.householdRole).map(asked)}{" "}
        <RoadAsk cases={rows as never} />
      </div>{" "}
      {datesFirst ? yourDates : null}{" "}
      {home.content}{" "}
      {/* Every road of their own with no green card at its end: the step it's at, beside others (the green card's is above). */}
      {!home.compares && unlike.length > 0 ? <RoadsCompare>{ownCompared}</RoadsCompare> : null}{" "}
      {opt ? <OptCard c={opt} visa={visa} /> : null}{" "}
      {visa ? <H1bCard c={visa} titled compact /> : null}{" "}
      {seasonal.map((c) => (
        <SeasonalCard key={c._id} c={c} title={caseNameOf(c, rows).title} compact />
      ))}{" "}
      {datesFirst ? null : yourDates}{" "}
      {/* The green card home lists the account's alerts, drawn here; without it, every other road gets the same list. */}
      <div className="empty:hidden" onClickCapture={home.track}>{home.alerts}</div>{" "}
      {!greenCardRoad && !follows && lanes.length > 0 ? <RoadAlerts cases={rows.filter((c) => c.isSample !== true && !c.duplicateOf)} /> : null}{" "}
      <ShareMyCasesButton cards={cards} today={today} />{" "}
      {empty ? null : shared}
    </div>
  );
}

/** The step a road of its own is at, compared: the green card home's card, or nothing when there's nothing honest to say. */
function OwnRoadCompare({ c, whose }: { c: Record<string, unknown>; whose: CaseName | null }): ReactNode {
  const today = useReaderDay();
  const office = typeof c.i485FieldOffice === "string" ? c.i485FieldOffice : null;
  const { figures } = useStepFigures(needsStepFigures(c), office, c.caseBasis ?? null);
  const here = useHereBeside(c, today, figures);
  return here ? <HereCard here={here} peers={null} headingAs="h3" whose={whose} /> : null;
}

/** A spouse's or child's road: its own lane, named for them ("Your spouse's case"), their own name for it first. */
function familyLaneOf(c: CaseRow, cases: readonly CaseRow[], today: string): JourneyLane {
  const lane = laneOf(c, cases, today);
  const kind = ownRoadNameOf(c as { caseBasis?: unknown; h4StatusOnly?: unknown }) ?? "case";
  const whose = c.householdRole === "spouse" ? `spouse's ${kind}` : `child's ${kind}`;
  return { ...lane, mine: false, title: roadNameOf(c, `Your ${whose}`), when: <LaneWhen c={c as unknown as Record<string, unknown>} household /> };
}

/**
 * A lane's name: beside the person's other cases the one name every page gives the case ("Your EB-2 green card",
 * caseWhose.ts), on its own its kind (`alone`). The person's own name for it wins.
 */
function laneName(c: CaseRow, cases: readonly CaseRow[], alone: string): Pick<JourneyLane, "title" | "named"> {
  if (manyCases(cases)) return caseNameOf(c, cases);
  return { title: roadNameOf(c, alone), named: roadNameOf(c, "") !== "" };
}

/**
 * A case's lane: its road's steps (caseRoadView). On its own a green card road is named by what it rests on and how it
 * finishes ("Employment (PERM)", "Family, consular processing"), and a TPS, DACA or naturalization road, with no green
 * card at its end, by its own short name.
 */
function laneOf(c: CaseRow, cases: readonly CaseRow[], today: string): JourneyLane {
  const steps = caseRoadView(c as never).map((s) => ({ key: s.id, name: s.name, state: s.state, started: s.started, ended: s.ended }));
  const short = ownRoadNameOf(c as { caseBasis?: unknown; h4StatusOnly?: unknown });
  const name = laneName(c, cases, short ? upperFirst(short) : (greenCardRoadTitle(c as never) ?? "Your case"));
  return { key: String(c._id), ...name, steps, next: asylumNextStep(c as never, today) };
}

/**
 * The person's own OPT at a glance: the unemployment days used of the 90 (150 in all with a STEM extension) as a gauge,
 * the clock's sentences (the case page's own, convex/lib/optRoad.ts), the cap-gap with the person's own H-1B when they
 * keep one, and its page for the rest.
 */
export function OptCard({ c, visa }: { c: CaseRow; visa: CaseRow | null }): ReactNode {
  const today = useReaderDay();
  const k = optClock(c, today);
  const running = !!k && today >= k.start;
  return (
    <section aria-labelledby="your-opt" className="object object-mine p-5 sm:p-7">
      <h2 id="your-opt" className={SECTION_TITLE}>
        <KeepWhole>Your OPT</KeepWhole>
      </h2>{" "}
      {k ? (
        <div className="mt-4 flex flex-col gap-x-7 gap-y-4 sm:flex-row sm:items-center">
          {running ? (
            <>
              <Gauge
                className="shrink-0"
                share={k.used / k.limit}
                color={k.used > k.limit ? "var(--chart-red)" : undefined}
                label={`${k.used} of ${k.limit} days without a job used`}
                tip={`Days without a job\n${k.used} of ${k.limit} used`}
              >
                <RingFigure figure={formatInt(k.used)} words={`of ${k.limit} days`} />
              </Gauge>{" "}
            </>
          ) : null}
          <OptClockLines caseData={c} className="min-w-0 flex-1" />
        </div>
      ) : (
        <p className="mt-4 text-base">
          <KeepWhole>Add the first day on your card, and the days without a job count from there.</KeepWhole>
        </p>
      )}{" "}
      <OptCapGapNote caseData={c} visa={visa} className="mt-4" />{" "}
      <CaseActions id={c._id} name="your OPT" className="mt-4" />
    </section>
  );
}

/**
 * The person's own H-1B at a glance: its three steps (the LCA, the I-129 petition, the time in status) with what each
 * holds, the validity and the six-year limit as a gauge, and its page for the rest.
 */
export function H1bCard({
  c,
  titled,
  compact = false,
  inList = false,
  window: w = null,
}: {
  c: CaseRow;
  titled: boolean;
  compact?: boolean;
  /** One card of a list with a heading of its own. */
  inList?: boolean;
  /** When the petition is likely decided, where nothing above the card says it. */
  window?: RoadWindow | null;
}): ReactNode {
  const H = inList ? "h3" : "h2";
  const today = useReaderDay();
  const lca = nonBlankString(c.lcaCaseNumber);
  const receipt = nonBlankString(c.h1bReceiptNumber);
  const first = nonBlankString(c.h1bFirstStatusDate);
  const recaptured = typeof c.h1bRecapturedDays === "number" ? c.h1bRecapturedDays : 0;
  let limit: string | null = null;
  try {
    limit = first ? sixYearEnd({ firstStatusDay: first, recapturedDays: recaptured }) : null;
  } catch {
    limit = null;
  }
  // Under the map, whose lane says when already: a line it says isn't said again here.
  const saidAbove = compact ? workVisaWhen(c, { figures: null, premiumKept: false }, today, (d) => longDate(d) ?? d) : null;
  // The same three steps the journey map draws (h1bSteps).
  const steps = h1bSteps(c, today).map((st) => ({ key: st.key, name: st.name, note: st.note, done: st.state === "done", now: st.state === "now" }));
  const at = steps.findIndex((s) => s.now);
  // The limit's days, its first and last counted, and the ones used, today counted: used and left add up to them.
  const six = first && limit ? { end: limit, days: daysBetween(first, limit) + 1, used: Math.max(0, daysBetween(first, today) + 1), left: Math.max(0, daysBetween(today, limit)) } : null;
  return (
    <section aria-labelledby="your-h1b" className="object object-mine p-5 sm:p-7">
      {compact ? null : <CardPicture name={at >= 0 ? stepPicture(steps[at]!) : "passport"} />}{" "}
      {titled ? (
        <H id="your-h1b" className={inList ? CARD_TITLE : SECTION_TITLE}>
          <KeepWhole>Your H-1B</KeepWhole>
        </H>
      ) : (
        <h2 id="your-h1b" className="sr-only">
          <KeepWhole>Your H-1B, step by step</KeepWhole>
        </h2>
      )}{" "}
      {compact ? (
        // Under the journey map, which draws these steps and opens the case: what each one holds, with its number.
        <StepRows
          rows={steps.map((st) => ({
            key: st.key,
            name: st.name,
            note: st.note,
            number:
              st.key === "lca" && lca
                ? { text: lca, href: `/perm-case-status?case=${encodeURIComponent(lca)}` }
                : st.key === "petition" && receipt
                  ? { text: receipt, href: `/uscis-case-status?receipt=${encodeURIComponent(receipt)}` }
                  : null,
          }))}
        />
      ) : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">{at >= 0 ? `Step ${at + 1} of ${steps.length}` : `${steps.length} of ${steps.length} steps done`}</p>{" "}
          <p className="mt-4 font-heading text-3xl font-bold leading-tight sm:text-4xl">
            <KeepWhole>{at >= 0 ? steps[at]!.name : steps[steps.length - 1]!.name}</KeepWhole>
          </p>{" "}
          <p className="mt-2 text-base text-muted-foreground">
            <KeepWhole>{(at >= 0 ? steps[at]! : steps[steps.length - 1]!).note}</KeepWhole>
          </p>{" "}
          <VisaPetitionAnswer c={c} w={w} today={today} />{" "}
          <RoadStations steps={steps.map((s) => ({ key: s.key, name: s.name, state: s.done ? "done" : s.now ? "now" : "ahead" }))} label="Your H-1B, step by step" hrefFor={drawsH1bSteps(c) ? (key) => caseStepHref(c._id, key) : undefined} className="mt-5" />
        </>
      )}{" "}
      <LcaClosedNote status={nonBlankString(c.liveStatus)} className="mt-5" />{" "}
      {h1bPetitionWindow(c as unknown as Record<string, unknown>, today)?.filter((line) => line !== saidAbove).map((line) => (
        <Fragment key={line}>
          <p className="mt-4 text-base">
            <KeepWhole>{line}</KeepWhole>
          </p>{" "}
        </Fragment>
      ))}{" "}
      {six ? (
        <div className="mt-6 flex flex-col gap-x-7 gap-y-4 sm:flex-row sm:items-center">
          <Gauge className="shrink-0" share={six.used / six.days} label={`Your six years in H-1B status: ${formatInt(six.used)} of ${dayCount(six.days)}`} tip={`Six years in H-1B status\n${dayCount(six.left)} left\nThe limit ends ${longDate(six.end)}`}>
            <RingFigure figure={formatInt(six.used)} words={`of ${dayCount(six.days)}`} />
          </Gauge>{" "}
          <p className="min-w-0 text-base">
            <span className="block font-semibold">{`${dayCount(six.left)} left`}</span>{" "}
            <span className="block">
              <KeepWhole>{`The six-year limit ends ${longDate(six.end)}`}</KeepWhole>
            </span>{" "}
            <span className="block text-sm text-muted-foreground">
              <KeepWhole>{recaptured > 0 ? `with ${recaptured} days recaptured` : "counted from your first day in H-1B status"}</KeepWhole>
            </span>
          </p>
        </div>
      ) : null}{" "}
      {compact ? null : (
        <>
          <dl className="mt-6 grid grid-cols-1 gap-x-8 gap-y-2 text-base sm:grid-cols-2">
            {lca ? (
              <div className="flex flex-wrap items-center justify-between gap-x-2 border-b-2 border-border">
                <dt>LCA</dt>{" "}
                <dd>
                  <IntentLink href={`/perm-case-status?case=${encodeURIComponent(lca)}`} className="link inline-flex min-h-11 items-center font-mono text-sm" data-private>
                    {lca}
                  </IntentLink>
                </dd>
              </div>
            ) : null}{" "}
            {receipt ? (
              <div className="flex flex-wrap items-center justify-between gap-x-2 border-b-2 border-border">
                <dt>
                  <KeepWhole>I-129 receipt</KeepWhole>
                </dt>{" "}
                <dd>
                  <IntentLink href={`/uscis-case-status?receipt=${encodeURIComponent(receipt)}`} className="link inline-flex min-h-11 items-center font-mono text-sm" data-private>
                    {receipt}
                  </IntentLink>
                </dd>
              </div>
            ) : null}
          </dl>{" "}
          <CaseActions id={c._id} name="your H-1B" className="mt-6" />
        </>
      )}
    </section>
  );
}

