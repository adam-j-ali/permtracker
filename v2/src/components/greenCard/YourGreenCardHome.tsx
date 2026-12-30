"use client";

import { goalUnknown } from "@/lib/myCase/road";
import { needsStepFigures, stepAt } from "@/lib/caseRoadView";
import { homeStepAsk } from "@/lib/greenCard/stepAsk";
import { useFirstQuery } from "@/components/app/FirstReads";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";

import { api } from "@convex/_generated/api";
import { hasNoGreenCard } from "@convex/lib/perm/greenCard";
import { useAccountNotices } from "@/components/cases/useAccountNotices";
import { TodayCard } from "@/components/greenCard/TodayCard";
import { useYourGreenCard } from "@/components/greenCard/YourGreenCard";
import { useHomeFigures } from "@/components/greenCard/HomeFiguresProvider";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { ReceiptAlertControl } from "@/components/receipts/ReceiptParts";
import { useReceiptFigures } from "@/components/receipts/useReceiptFigures";
import { missFrom } from "@/lib/bulletinCheck";
import { useConsularScheduling } from "@/hooks/useConsularScheduling";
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
import type { GreenCardHomeData } from "@/lib/greenCard/home";
import { planQueryHref, type PlanAnswer } from "@/lib/planQuery";
import { easternDay } from "@/lib/time";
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
  // The other roads' cards sit in this home's comparison but aren't its own.
  if (t.closest("[data-other-roads]")) return;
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

export function YourGreenCardHome() {
  return useGreenCardHome().content;
}

/**
 * The home worked out once, in parts, for a page that draws them in their own places (WaitingHome): the "Today" card at
 * its top, the answer in the case's own card, the alerts at its foot, the rest as the content. `placed` says the page
 * takes them; without it everything is in the content. `track` counts a click in a part drawn apart from the content.
 */
export function useGreenCardHome({
  enabled = true,
  placed = false,
  headingAs = "h2",
  mapAbove = false,
  answerPlace = false,
  otherRoads,
}: {
  /** False for a page with no green card road and nothing followed: nothing is read or drawn. */
  enabled?: boolean;
  placed?: boolean;
  headingAs?: "h1" | "h2";
  mapAbove?: boolean;
  /** The page has a place for the answer, inside the case's own card. */
  answerPlace?: boolean;
  /** Cards of other roads, drawn under the comparison. */
  otherRoads?: ReactNode;
} = {}) {
  // Today, Eastern, read once when the home mounts: the clock is never read while rendering.
  const [today] = useState(() => easternDay(Date.now()));
  // Green card roads only: a TPS or DACA road (no green card at its end) is drawn on the journey map and its own page.
  // Every case still names which one each line is for (src/lib/myCase/whose.ts).
  const allCases = useFirstQuery(api.cases.list, {});
  // A case nobody has said the purpose of has no road or step (goalUnknown): the page asks instead. While one is there,
  // no sample road stands in for it.
  const unknown = allCases?.some((c) => c.isSample !== true && goalUnknown(c));
  const cases = enabled ? allCases?.filter((c) => !hasNoGreenCard(c) && !goalUnknown(c) && !(unknown && c.isSample)) : undefined;
  const mineList = useFirstQuery(api.caseReceipts.mine);
  const list = enabled ? mineList : undefined;
  const prefs = useFirstQuery(api.emailPrefs.mine);
  // Whether case updates are emailed, for each DOL number's "You get an email" line (shared with the header's read).
  const profile = useFirstQuery(api.users.currentUserProfile);
  // The notices the person's own USCIS account lists, on each case's road beside its own dates.
  const accountNotices = useAccountNotices();
  const held = list?.receipts ?? [];
  const followed = list?.followed ?? [];
  const key = [...held.map((r) => r.receipt), ...followed.map((f) => f.receipt)].join(",");
  const { data } = useReceiptFigures(null, key);
  // USCIS's posted times, fetched only when there's an I-485 or a work permit to time (the case page's own figures).
  const forms = [...held.map((r) => r.form), ...followed.map((f) => data?.figures[f.receipt]?.form)];
  const { main: mainOwn, timed, office, basis } = homeStepAsk(cases, forms);
  const ownCases = (cases ?? []).filter((c) => !c.isSample);
  const { figures: stepFigures, pending: figuresPending } = useStepFigures(timed, office, basis);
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
  const buildHome = () => {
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
      cases: cases!.map((c) => withVisa(withAccountNotices(c, accountNotices))),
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
    return home ? { ...home, inquiries } : null;
  };
  // What the account follows is waited for too: drawn before it, "Your alerts" would say "Nothing yet" for a moment.
  const ready = cases !== undefined && list !== undefined && prefs !== undefined;
  const built = ready ? buildHome() : null;
  // The road's own case, by id, keeps which of its steps the person has seen clear (MilestoneCard).
  const roadKey = roadCase && roadCase.isSample !== true ? String(roadCase._id) : null;
  const sample = built?.sample === true;
  // What to do now is said in the Today card at the top of the page, so not again here.
  const todayApart = placed && !!built && !sample;
  const card = useYourGreenCard({
    data: built && (todayApart ? { ...built, doNow: null } : built),
    steps: data?.steps ?? null,
    headingAs,
    onTour: onboarding ? () => void onboarding.restartTour() : undefined,
    mapAbove,
    here,
    roadKey,
    answerApart: answerPlace && !sample,
    answerPending: nvc.waiting && !nvc.readings && !nvc.failed ? "nvc" : figuresPending && !!mainOwn && needsStepFigures(mainOwn as unknown as Record<string, unknown>) ? "step" : null,
    alertsApart: placed,
    otherRoads,
    alertControl: (n) => {
      // The receipts on the person's saved cases: one only followed is turned off in Settings.
      const item = held.find((r) => r.receipt === n.number);
      return item ? <ReceiptAlertControl item={item} canWatch={list?.canWatch ?? false} /> : null;
    },
  });
  // The view is counted once a mount.
  const viewedRef = useRef(false);
  useEffect(() => {
    if (!built || viewedRef.current) return;
    viewedRef.current = true;
    analytics.capture("green_card_home_viewed", viewProps(built));
  }, [built]);

  let content: ReactNode = null;
  if (built) {
    content = (
      <section aria-label="Your case" onClickCapture={trackClick}>
        {card.content}
      </section>
    );
  } else if (ready && headingAs === "h1") {
    // An empty road on the dashboard keeps its heading; the box to add a case number follows it.
    content = (
      <header>
        <h1 className={APP_PAGE_TITLE}>Your case</h1>{" "}
        <p className="mt-2 max-w-2xl text-base text-muted-foreground">Add a case number and your road fills in.</p>
      </header>
    );
  }
  return {
    content,
    today: todayApart ? <TodayCard numbers={built.numbers} doNow={built.doNow} whose={built.whose} /> : null,
    answer: card.answer,
    alerts: card.alerts,
    compares: card.compares,
    track: trackClick,
  };
}
