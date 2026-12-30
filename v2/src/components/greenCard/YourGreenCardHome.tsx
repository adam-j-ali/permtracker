"use client";

import { needsStepFigures, stepAt } from "@/lib/caseRoadView";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { hasNoGreenCard } from "@convex/lib/perm/greenCard";
import { useAccountNotices } from "@/components/cases/useAccountNotices";
import { TodayCard } from "@/components/greenCard/TodayCard";
import { YourGreenCard } from "@/components/greenCard/YourGreenCard";
import { useHomeFigures } from "@/components/greenCard/HomeFiguresProvider";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { ReceiptAlertControl } from "@/components/receipts/ReceiptParts";
import { useReceiptFigures } from "@/components/receipts/useReceiptFigures";
import { missFrom } from "@/lib/bulletinCheck";
import { useConsularScheduling } from "@/hooks/useConsularScheduling";
import type { AnswerPending } from "@/components/greenCard/LaneAnswer";
import { useNvcOwnDay } from "@/hooks/useNvcOwnDay";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { useStepFigures } from "@/hooks/useStepFigures";
import { useHereBeside } from "@/hooks/useHereBeside";
import { useCaseInquiries } from "@/hooks/useCaseInquiries";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import { buildGreenCardHome, homeAlertsFrom, mainCaseOf, type HomeInput, type HomeReceiptInput } from "@/lib/greenCard/build";
import { emailsCaseUpdates } from "@/lib/greenCard/caseMail";
import { consulateAsk, lineAsk } from "@/lib/greenCard/forecast";
import { analytics } from "@/lib/analytics";
import type { GreenCardHomeData, HomeNumber } from "@/lib/greenCard/home";
import type { HereBeside } from "@/lib/stepBesideRoad";
import { planQueryHref, type PlanAnswer } from "@/lib/planQuery";
import { easternDay } from "@/lib/time";
import type { StepTimesDoc } from "@/lib/uscisSteps";
import { withAccountNotices } from "@/lib/uscis/accountNotices";
import { APP_PAGE_TITLE } from "@/lib/pageTitle";

/**
 * "Your case" on the dashboard of someone waiting on their own case (src/lib/dashboardOrder.ts): their saved
 * cases, their receipts with the figures /api/my-receipts gives, and what they follow, through the one builder the
 * stories use (src/lib/greenCard/build.ts). Its windows and its place in line come from the figures the dashboard's
 * server reads (HomeFiguresProvider), USCIS's posted times, the people ahead in the case's green card line (/api/plan)
 * and a consular case's consulate (/api/consular-scheduling); each route takes no account data but the dates it's
 * asked about. An account holding only the sample case gets the sample's road, marked as one, with its tour a press
 * away. Nothing while it loads or when the account holds nothing at all: the add box beside it asks for the first number.
 */
/** What the home showed, for the view event: the step and how many of each kind, never a number itself. */
function viewProps(h: GreenCardHomeData) {
  return {
    step: stepAt(h.road)?.id ?? "none",
    cases: h.numbers.filter((n) => n.kind === "case").length,
    receipts: h.numbers.filter((n) => n.kind === "receipt").length,
    alerts: h.alerts.length,
    next: h.next.length,
    sample: h.sample === true,
  };
}

/**
 * Which part of the home a click used: a fold opening (by its name) or a link followed (its section and the first
 * part of its address only, so no case or receipt number leaves the browser).
 */
function trackClick(e: MouseEvent<HTMLElement>) {
  const t = e.target as HTMLElement;
  const summary = t.closest("summary");
  if (summary) {
    const fold = summary.parentElement;
    if (fold instanceof HTMLDetailsElement && !fold.open) analytics.capture("green_card_fold_opened", { fold: fold.dataset.fold ?? "other" });
    return;
  }
  const a = t.closest("a");
  if (!a) return;
  const section = a.closest("[aria-labelledby]")?.getAttribute("aria-labelledby") ?? "top";
  const to = new URL(a.href, window.location.origin).pathname.split("/")[1] || "home";
  analytics.capture("green_card_link_followed", { section, to });
}

export function YourGreenCardHome({
  headingAs = "h2",
  mapAbove = false,
  todaySlot = null,
  answerSlot = null,
  alertsSlot = null,
  compareSlot,
}: {
  /** Where the alerts are drawn: the foot of the page, after every case's own card (WaitingHome). */
  alertsSlot?: HTMLElement | null;
  compareSlot?: (el: HTMLDivElement | null) => void;
  headingAs?: "h1" | "h2";
  /** Where the answer goes: inside the case's own card at the top of the page. */
  answerSlot?: HTMLElement | null;
  mapAbove?: boolean;
  /** Where the "Today" card goes, at the top of the page that holds this home: what to do then shows there, once. */
  todaySlot?: HTMLElement | null;
} = {}) {
  // Today, Eastern, read once when the home mounts: the clock is never read while rendering.
  const [today] = useState(() => easternDay(Date.now()));
  // Green card roads only: a TPS or DACA road (no green card at its end) is drawn on the journey map and its own page.
  // Every case still names which one each line is for (src/lib/myCase/whose.ts).
  const allCases = useQuery(api.cases.list, {});
  const cases = allCases?.filter((c) => !hasNoGreenCard(c));
  const list = useQuery(api.caseReceipts.mine);
  const prefs = useQuery(api.emailPrefs.mine);
  // Whether case updates are emailed, for each DOL number's "You get an email" line (shared with the header's read).
  const profile = useQuery(api.users.currentUserProfile);
  // The notices the person's own USCIS account lists, on each case's road beside its own dates.
  const accountNotices = useAccountNotices();
  const held = list?.receipts ?? [];
  const followed = list?.followed ?? [];
  const key = [...held.map((r) => r.receipt), ...followed.map((f) => f.receipt)].join(",");
  const { data } = useReceiptFigures(null, key);
  // USCIS's posted times, fetched only when there's an I-485 or a work permit to time (the case page's own figures).
  const forms = [...held.map((r) => r.form), ...followed.map((f) => data?.figures[f.receipt]?.form)];
  const timed = !!cases?.some((c) => !c.isSample && needsStepFigures(c as unknown as Record<string, unknown>)) || forms.some((f) => f === "I-485" || f === "I-765");
  // The road's field office, so a pending I-485 is dated by its own office's reports when they hold enough people.
  const ownCases = (cases ?? []).filter((c) => !c.isSample);
  const mainOwn = mainCaseOf(ownCases as never);
  const office = mainOwn?.i485FieldOffice ?? null;
  const { figures: stepFigures, pending: figuresPending } = useStepFigures(timed, typeof office === "string" ? office : null, mainOwn?.caseBasis ?? null);
  // The dashboard server's figures; the case furthest along asks for its line's people ahead and its consulate.
  const server = useHomeFigures();
  const main = cases ? mainCaseOf(cases) : null;
  const ask = main && server?.plan ? lineAsk(main) : null;
  const line = usePublicQuery<PlanAnswer>(ask ? (planQueryHref({ line: ask }) ?? "skip") : "skip");
  const post = main ? consulateAsk(main) : null;
  const { scheduling } = useConsularScheduling(post?.post, !!post);
  const nvc = useNvcOwnDay(main, today);
  // The case the road is drawn from (buildGreenCardHome's rule): whether each pending USCIS step on it can be asked
  // about yet, from USCIS's posted cutoff.
  const roadCase = cases ? mainCaseOf(cases.filter((c) => (c.caseType ?? "green-card") === "green-card")) : null;
  const inquiries = useCaseInquiries(roadCase as unknown as Record<string, unknown> | null);
  // The visa bulletin read for each case's line: the road's visa step ticks only once its priority date is current.
  const withVisa = useVisaCurrent(ownCases);
  // The step the road's case is at, beside the people in the same step: never the sample case's.
  const here = useHereBeside(roadCase && roadCase.isSample !== true ? withVisa(roadCase as unknown as Record<string, unknown>) : null, today, stepFigures, server?.corpus ?? null);
  // The tour of this home, offered on a sample home (the waiting side's phases, by the provider's side).
  const onboarding = useOnboardingOptional();
  // What the account follows is waited for too: drawn before it, "Your alerts" would say "Nothing yet" for a moment.
  if (cases === undefined || list === undefined || prefs === undefined) return null;
  const receipts: HomeReceiptInput[] = [
    ...held.map((r) => ({ receipt: r.receipt, form: r.form, watch: r.watch, caseId: r.caseId, field: r.field })),
    ...followed.map((f) => ({ receipt: f.receipt, form: data?.figures[f.receipt]?.form ?? "USCIS", watch: f.watch })),
  ];
  const plan: HomeInput["plan"] =
    server === undefined
      ? undefined
      : server.plan
        ? {
            figures: { ...server.plan.figures, missMonthsAt: missFrom(server.plan.check) },
            asOf: server.plan.asOf ?? {},
            family: server.plan.family ?? null,
          }
        : null;
  const home = buildGreenCardHome({
    cases: cases.map((c) => withVisa(withAccountNotices(c, accountNotices))),
    allCases: (allCases ?? []) as unknown as HomeInput["cases"],
    receipts,
    figures: data?.figures ?? {},
    roads: data?.roads,
    stepFigures,
    alerts: homeAlertsFrom(prefs ?? null),
    caseMail: prefs
      ? { follows: prefs.caseAlerts, ...(profile ? { statusEmails: emailsCaseUpdates(profile) } : {}) }
      : undefined,
    corpus: server === undefined ? undefined : server.corpus,
    employerMoves: server?.employerMoves ?? null,
    plan,
    line: line.data?.line ?? null,
    consulate: post && scheduling ? { name: scheduling.name, readings: scheduling.readings[post.kind] ?? [], pausedSince: scheduling.pausedSince } : null,
    nvc: nvc.readings,
    inquiries,
    today,
  });
  const onTour = onboarding ? () => void onboarding.restartTour() : undefined;
  // The road's own case, by id, keeps which of its steps the person has seen clear (MilestoneCard).
  const roadKey = roadCase && roadCase.isSample !== true ? String(roadCase._id) : null;
  return (
    <Tracked
      home={home ? { ...home, inquiries } : null}
      steps={data?.steps ?? null}
      onTour={onTour}
      headingAs={headingAs}
      mapAbove={mapAbove}
      here={here}
      roadKey={roadKey}
      todaySlot={todaySlot}
      answerSlot={answerSlot}
      answerPending={nvc.waiting && !nvc.readings && !nvc.failed ? "nvc" : figuresPending && !!mainOwn && needsStepFigures(mainOwn as unknown as Record<string, unknown>) ? "step" : null}
      alertsSlot={alertsSlot}
      compareSlot={compareSlot}
      alertControl={(n) => {
        // The receipts on the person's saved cases: one only followed is turned off in Settings.
        const item = held.find((r) => r.receipt === n.number);
        return item ? <ReceiptAlertControl item={item} canWatch={list?.canWatch ?? false} /> : null;
      }}
    />
  );
}

/** The home, with its view counted once a mount and its clicks named (`trackClick`). */
function Tracked({
  home,
  steps,
  onTour,
  headingAs,
  mapAbove = false,
  here = null,
  roadKey = null,
  todaySlot = null,
  answerSlot = null,
  answerPending = null,
  alertsSlot = null,
  compareSlot,
  alertControl,
}: {
  answerPending?: AnswerPending;
  home: GreenCardHomeData | null;
  alertsSlot?: HTMLElement | null;
  compareSlot?: (el: HTMLDivElement | null) => void;
  alertControl?: (n: HomeNumber) => ReactNode;
  answerSlot?: HTMLElement | null;
  steps: StepTimesDoc | null;
  onTour?: () => void;
  headingAs: "h1" | "h2";
  mapAbove?: boolean;
  here?: HereBeside | null;
  roadKey?: string | null;
  todaySlot?: HTMLElement | null;
}) {
  const viewedRef = useRef(false);
  useEffect(() => {
    if (!home || viewedRef.current) return;
    viewedRef.current = true;
    analytics.capture("green_card_home_viewed", viewProps(home));
  }, [home]);
  // An empty road on the dashboard keeps its heading; the box to add a case number follows it.
  if (!home) {
    return headingAs === "h1" ? (
      <header>
        <h1 className={APP_PAGE_TITLE}>Your case</h1>{" "}
        <p className="mt-2 max-w-2xl text-base text-muted-foreground">Add a case number and your road fills in.</p>
      </header>
    ) : null;
  }
  return (
    <section aria-label="Your case" onClickCapture={trackClick}>
      {todaySlot && home.sample !== true ? createPortal(<TodayCard numbers={home.numbers} doNow={home.doNow} whose={home.whose} />, todaySlot) : null}{" "}
      <YourGreenCard
        data={todaySlot && home.sample !== true ? { ...home, doNow: null } : home}
        steps={steps}
        headingAs={headingAs}
        onTour={onTour}
        mapAbove={mapAbove}
        here={here}
        roadKey={roadKey}
        answerSlot={home.sample === true ? null : answerSlot}
        answerPending={answerPending}
        alertsSlot={alertsSlot}
        compareSlot={compareSlot}
        alertControl={alertControl}
      />
    </section>
  );
}
