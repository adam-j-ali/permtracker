"use client";

import { familyRoads } from "@convex/lib/ownRoad";
import { stationName } from "@/lib/greenCard/stationName";
import { roadCaseOf, visaCaseOf } from "@/lib/myCase/roadCase";
import { LcaClosedNote } from "@/components/cases/detail/LcaClosedNote";
import { h1bPetitionWindow } from "@convex/lib/road/h1bPetitionWindow";
import { h1bSteps } from "@/lib/myCase/h1bSteps";
import { isOwnSeasonal, seasonalSteps } from "@/lib/myCase/seasonalSteps";
import { caseNameOf } from "@/lib/myCase/whose";
import { SeasonalCard } from "./SeasonalCard";
import { workVisaWhen } from "@/lib/greenCard/workVisaWhen";
import { StepRows } from "./StepRows";
import { asylumNextStep, caseRoadView, greenCardRoadTitle, ownRoadNameOf, roadNameOf } from "@/lib/caseRoadView";
import { hasNoGreenCard } from "@convex/lib/perm/greenCard";
import { mainCaseOf } from "@/lib/greenCard/build";
import { JourneyMap, type JourneyLane } from "./JourneyMap";
import { LaneWhen } from "./LaneWhen";
import { Fragment, useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { CheckIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { longDate } from "@convex/lib/months";
import { sixYearEnd } from "@convex/lib/perm/calculators/h1b";
import { optClock } from "@convex/lib/optRoad";
import { daysBetween } from "@convex/lib/time";
import { OptCapGapNote, OptClockLines } from "@/components/cases/detail/OptNote";
import { readerToday } from "@/lib/readerToday";
import { CaseActions } from "@/components/cases/CaseActions";
import AddCaseButton from "@/components/dashboard/AddCaseButton";
import { AddToMyRoad } from "@/components/dashboard/AddToMyRoad";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { KeepWhole } from "@/components/ui/keep-whole";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { WAITING_HOME_NAME } from "@/lib/constants/navigation";
import { APP_PAGE_TITLE, CARD_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import { YourGreenCardHome } from "./YourGreenCardHome";
import { ShareMyCasesButton, useCaseCards } from "@/components/share/ShareMyCasesButton";
import { RoadAsk } from "./RoadAsk";
import { RoadAlerts } from "./YourAlerts";
import { datesOf, SOON_DAYS, YourDates } from "./YourDates";

type CaseRow = Record<string, unknown> & { _id: string; isSample?: boolean; ownVisa?: boolean; caseType?: string };

const NO_CASES: CaseRow[] = [];

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

/**
 * The waiting side's home, "Your journey" everywhere it's named (the heading, the menu, the browser tab, the
 * breadcrumbs, the welcome email's button), whatever the person is working toward. Their own H-1B
 * (myRoad.ensureVisa) is its own card; the green card road is the green card home (YourGreenCardHome, its section
 * headed "Your case"), which never reads the H-1B as a green card step.
 */
export function WaitingHome(): ReactNode {
  const cases = useQuery(api.cases.list, {}) as CaseRow[] | undefined;
  // Receipts followed from the case status page, with or without a road: the green card home lists them (Dec 10 2026:
  // two follows were invisible in the app for someone with no road, while their emails kept coming).
  const mine = useQuery(api.caseReceipts.mine);
  // The visa bulletin read for each case's line: a lane's visa step ticks only once its priority date is current.
  const withVisa = useVisaCurrent(cases?.filter((c) => c.isSample !== true));
  const dates = datesOf(useQuery(api.dashboard.getDeadlines));
  const today = readerToday();
  const cards = useCaseCards(cases ?? NO_CASES, today);
  // The "Today" card is drawn by the green card home, which holds its figures, into the top of this page.
  const [todaySlot, setTodaySlot] = useState<HTMLDivElement | null>(null);
  // The answer (when, and the place in line) goes inside its own case's card, drawn by the home the same way.
  const [answerSlot, setAnswerSlot] = useState<HTMLDivElement | null>(null);
  // What the person follows is read last, after every case's own card.
  const [alertsSlot, setAlertsSlot] = useState<HTMLDivElement | null>(null);
  if (cases === undefined) return null;
  const follows = (mine?.followed?.length ?? 0) > 0;
  const rows = cases.map((c) => withVisa(c)) as unknown as (CaseRow & { _creationTime: number })[];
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
  const saysWhen = (c: CaseRow): JourneyLane =>
    String(c._id) === String(main?._id)
      ? { ...laneOf(c, today), answer: <div ref={setAnswerSlot} className="empty:hidden" /> }
      : { ...laneOf(c, today), when: <LaneWhen c={c as unknown as Record<string, unknown>} /> };
  const lanes: JourneyLane[] = [
    ...(road ? [saysWhen(road)] : []),
    ...others.map((c) => saysWhen(c)),
    ...household.map((c) => familyLaneOf(c, today)),
    ...(visa
      ? [
          {
            key: String(visa._id),
            title: roadNameOf(visa, "H-1B"),
            named: roadNameOf(visa, "") !== "",
            steps: h1bSteps(visa, today).map((s) => ({ key: s.key, name: s.name, state: s.state, started: s.started })),
            when: <LaneWhen c={visa as unknown as Record<string, unknown>} />,
          },
        ]
      : []),
    ...seasonal.map((c) => {
      const name = caseNameOf(c, rows);
      return {
        key: String(c._id),
        // A lane is named by its kind alone, as the others are ("H-1B", "DACA").
        title: name.title.replace(/^Your (?=H-2|CW-1)/, ""),
        named: name.named,
        steps: seasonalSteps(c).map((s) => ({ key: s.key, name: s.name, state: s.state, started: s.started })),
        when: <LaneWhen c={c as unknown as Record<string, unknown>} />,
      };
    }),
  ];
  // The case the page answers for leads; the rest keep their order.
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
  lanes.sort((a, b) => Number(!!b.answer) - Number(!!a.answer));
  return (
    <div className="space-y-12">
      {/* The title sits with the map it heads, closer than the blocks after it. */}
      <div className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div>
            <h1 className={APP_PAGE_TITLE}>{WAITING_HOME_NAME}</h1>{" "}
            {lanes.length === 0 ? <p className="mt-2 max-w-2xl text-base text-muted-foreground">Add a case number and your road fills in.</p> : null}
          </div>{" "}
          {lanes.length > 0 ? <AddCaseButton tour="add-receipt" /> : null}
        </header>{" "}
        {/* With no case yet, the box itself; after the first, the button above opens the page that holds it. */}
        {lanes.length === 0 ? (
          <ErrorBoundary fallback={<></>}>
            {/* The road takes the box's place once a number is on it, so what was filled in is said in a toast. */}
            <AddToMyRoad onAdded={(message) => toast.success(message)} />
          </ErrorBoundary>
        ) : null}{" "}
        <div ref={setTodaySlot} className="empty:hidden" />{" "}
        {/* The road first: with one case it's almost surely theirs, and the question under it changes nothing they see. */}
        <JourneyMap lanes={lanes} today={today} />{" "}
        <RoadAsk cases={rows as never} />
      </div>{" "}
      {datesFirst ? yourDates : null}{" "}
      {greenCardRoad || follows ? <YourGreenCardHome headingAs="h2" mapAbove={lanes.length > 0} todaySlot={todaySlot} answerSlot={answerSlot} alertsSlot={alertsSlot} /> : null}{" "}
      {opt ? <OptCard c={opt} visa={visa} /> : null}{" "}
      {visa ? <H1bCard c={visa} titled compact /> : null}{" "}
      {seasonal.map((c) => (
        <SeasonalCard key={c._id} c={c} title={caseNameOf(c, rows).title} compact />
      ))}{" "}
      {datesFirst ? null : yourDates}{" "}
      {/* The green card home lists the account's alerts, drawn here; without it, every other road gets the same list. */}
      <div ref={setAlertsSlot} className="empty:hidden" />{" "}
      {!greenCardRoad && !follows && lanes.length > 0 ? <RoadAlerts cases={rows.filter((c) => c.isSample !== true && !c.duplicateOf)} /> : null}{" "}
      <ShareMyCasesButton cards={cards} today={today} />
    </div>
  );
}

/** A spouse's or child's road: its own lane, named for them ("Your spouse's case"), their own name for it first. */
function familyLaneOf(c: CaseRow, today: string): JourneyLane {
  const lane = laneOf(c, today);
  const kind = ownRoadNameOf(c as { caseBasis?: unknown; h4StatusOnly?: unknown }) ?? "case";
  const whose = c.householdRole === "spouse" ? `spouse's ${kind}` : `child's ${kind}`;
  return { ...lane, mine: false, title: roadNameOf(c, `Your ${whose}`), when: <LaneWhen c={c as unknown as Record<string, unknown>} household /> };
}

/**
 * A case's lane: its road's steps (caseRoadView), named by the road itself: a green card road by what it rests on and
 * how it finishes ("Employment (PERM)", "Family, consular processing"); a TPS,
 * DACA or naturalization road, with no green card at its end, by its own short name. The person's own name wins.
 */
function laneOf(c: CaseRow, today: string): JourneyLane {
  const steps = caseRoadView(c as never).map((s) => ({ key: s.id, name: stationName(s), state: s.state, started: s.started, ended: s.ended }));
  const short = ownRoadNameOf(c as { caseBasis?: unknown; h4StatusOnly?: unknown });
  const title = roadNameOf(c, short ? short.charAt(0).toUpperCase() + short.slice(1) : (greenCardRoadTitle(c as never) ?? "Your case"));
  return { key: String(c._id), title, named: roadNameOf(c, "") !== "", steps, next: asylumNextStep(c as never, today) };
}

/**
 * A share used, as a bar: drawn only, its words beside it in the card (aria-hidden). Green for time in a status
 * (the H-1B's six years), the warning colour for an allowance spent (OPT's days without a job).
 */
function UsedBar({ share, tone = "green", ends }: { share: number; tone?: "green" | "warn"; /** What the bar's left and right ends stand for. */ ends: [string, string] }): ReactNode {
  return (
    <div aria-hidden="true" className="mt-2">
    <div className="flex h-3 border-2 border-foreground">
      <span
        className={tone === "warn" ? "bg-[var(--data-warn)]" : "bg-[var(--chart-green)]"}
        style={{ width: `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%` }}
      />{" "}
      <span className="flex-1 bg-card" />
    </div>{" "}
    <div className="mt-1 flex justify-between gap-4 text-sm text-muted-foreground">
      <span>{ends[0]}</span>{" "}
      <span className="text-right">{ends[1]}</span>
    </div>
    </div>
  );
}

/**
 * The person's own OPT at a glance: the unemployment days used of the 90 (150 in all with a STEM extension) as a bar,
 * the clock's sentences (the case page's own, convex/lib/optRoad.ts), the cap-gap with the person's own H-1B when they
 * keep one, and its page for the rest.
 */
export function OptCard({ c, visa }: { c: CaseRow; visa: CaseRow | null }): ReactNode {
  const today = readerToday();
  const k = optClock(c, today);
  const running = !!k && today >= k.start;
  return (
    <section aria-labelledby="your-opt" className="object object-mine p-5 sm:p-7">
      <h2 id="your-opt" className={SECTION_TITLE}>
        <KeepWhole>Your OPT</KeepWhole>
      </h2>{" "}
      {running ? <UsedBar share={k.used / k.limit} tone="warn" ends={["0 days", `${k.limit} days`]} /> : null}{" "}
      {k ? (
        <OptClockLines caseData={c} className="mt-4" />
      ) : (
        <p className="mt-4 text-base">
          <KeepWhole>Add the first day on your card, and the days without a job count from it.</KeepWhole>
        </p>
      )}{" "}
      <OptCapGapNote caseData={c} visa={visa} className="mt-4" />{" "}
      <CaseActions id={c._id} name="your OPT" className="mt-4" />
    </section>
  );
}

/**
 * The person's own H-1B at a glance: its three steps (the LCA, the I-129 petition, the time in status) with what each
 * holds, the validity and the six-year limit as a bar, and its page for the rest.
 */
export function H1bCard({ c, titled, compact = false, inList = false }: { c: CaseRow; titled: boolean; compact?: boolean; /** One card of a list with a heading of its own. */ inList?: boolean }): ReactNode {
  const H = inList ? "h3" : "h2";
  const today = readerToday();
  const lca = text(c.lcaCaseNumber);
  const receipt = text(c.h1bReceiptNumber);
  const first = text(c.h1bFirstStatusDate);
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
  const used = first && limit ? Math.min(1, Math.max(0, daysBetween(first, today) / Math.max(1, daysBetween(first, limit)))) : null;
  return (
    <section aria-labelledby="your-h1b" className="object object-mine p-5 sm:p-7">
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
        <ol aria-label="Your H-1B, step by step" className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {steps.map((s, i) => (
            <li
              key={s.key}
              aria-current={i === at ? "step" : undefined}
              className={cn("flex items-start gap-3 border-2 p-4", i === at ? "border-foreground bg-tint" : "border-border bg-card")}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center border-2 border-foreground font-mono text-sm font-bold",
                  s.done ? "bg-[var(--chart-green)] text-[#141414]" : i === at ? "bg-primary text-primary-foreground" : "bg-card",
                )}
              >
                {s.done ? <CheckIcon weight="bold" className="size-4" /> : i + 1}
              </span>{" "}
              <span className="min-w-0">
                <span className="block font-semibold">
                  <KeepWhole>{s.name}</KeepWhole>
                </span>{" "}
                <span className="block text-sm text-muted-foreground">
                  <KeepWhole>{s.note}</KeepWhole>
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}{" "}
      <LcaClosedNote status={text(c.liveStatus)} className="mt-5" />{" "}
      {h1bPetitionWindow(c as unknown as Record<string, unknown>, today)?.filter((line) => line !== saidAbove).map((line) => (
        <Fragment key={line}>
          <p className="mt-4 text-base">
            <KeepWhole>{line}</KeepWhole>
          </p>{" "}
        </Fragment>
      ))}{" "}
      {limit ? (
        <div className="mt-6">
          <p className="flex flex-wrap items-baseline justify-between gap-2 text-base">
            <span className="font-semibold">
              <KeepWhole>{`The six-year limit ends ${longDate(limit)}`}</KeepWhole>
            </span>{" "}
            <span className="text-sm text-muted-foreground">
              <KeepWhole>{recaptured > 0 ? `with ${recaptured} days recaptured` : "from your first day in H-1B status"}</KeepWhole>
            </span>
          </p>{" "}
          {used !== null ? <UsedBar share={used} ends={["Your first day", "Six years used"]} /> : null}
        </div>
      ) : null}{" "}
      {compact ? null : (
        <>
          <dl className="mt-6 grid grid-cols-1 gap-x-8 gap-y-2 text-base sm:grid-cols-2">
            {lca ? (
              <div className="flex flex-wrap items-center justify-between gap-x-2 border-b-2 border-border">
                <dt>LCA</dt>{" "}
                <dd>
                  <Link href={`/perm-case-status?case=${encodeURIComponent(lca)}`} className="link inline-flex min-h-11 items-center font-mono text-sm" data-private>
                    {lca}
                  </Link>
                </dd>
              </div>
            ) : null}{" "}
            {receipt ? (
              <div className="flex flex-wrap items-center justify-between gap-x-2 border-b-2 border-border">
                <dt>
                  <KeepWhole>I-129 receipt</KeepWhole>
                </dt>{" "}
                <dd>
                  <Link href={`/uscis-case-status?receipt=${encodeURIComponent(receipt)}`} className="link inline-flex min-h-11 items-center font-mono text-sm" data-private>
                    {receipt}
                  </Link>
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

