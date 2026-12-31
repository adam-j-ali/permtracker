"use client";

import { WaitingHome } from "@/components/greenCard/WaitingHome";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { captureError } from "@/lib/sentry";
import { useQuery, useMutation } from "convex/react";
import { useFirstQuery } from "@/components/app/FirstReads";
import { api } from "@convex/_generated/api";
import SummaryTilesGrid from "@/components/dashboard/SummaryTilesGrid";
import DeadlineHeroWidget from "@/components/dashboard/DeadlineHeroWidget";
import { DecisionsAhead } from "@/components/dashboard/DecisionsAhead";
import { TeamLoad } from "@/components/dashboard/TeamLoad";
import RecentActivityWidget from "@/components/dashboard/RecentActivityWidget";
import MyWatchesWidget from "@/components/dashboard/MyWatchesWidget";
import MyReceiptsWidget from "@/components/dashboard/MyReceiptsWidget";
import UscisUpdatesWidget from "@/components/dashboard/UscisUpdatesWidget";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { DashboardHeading, DashboardSkeleton } from "@/components/dashboard/DashboardShell";
import AutoClosureAlertBanner from "@/components/dashboard/AutoClosureAlertBanner";
import { OnboardingChecklist } from "@/components/onboarding/OnboardingChecklist";
import { CaseCapNotice } from "@/components/cases/CaseCapNotice";
import { CarriedCaseCard } from "@/components/dashboard/CarriedCaseCard";
import { PastedReadsSaver } from "@/components/cases/PastedReadsSaver";
import { CarriedNumberCard } from "@/components/dashboard/CarriedNumberCard";
import { CarriedRecordCard } from "@/components/dashboard/CarriedRecordCard";
import { CarriedListCard } from "@/components/dashboard/CarriedListCard";
import { CountCasesAsk } from "@/components/dashboard/CountCasesAsk";
import { HeardAboutUs } from "@/components/dashboard/HeardAboutUs";
import { YourGreenCardHome } from "@/components/greenCard/YourGreenCardHome";
import { SharedWithYouList } from "@/components/cases/shared/SharedWithYouList";
import { sideOf } from "@/lib/audience";
import { holdsNoCase } from "@/lib/holdsNoCase";
import { useClearanceNow } from "@/hooks/useClearanceFor";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { dashboardOrder, type DashboardPart } from "@/lib/dashboardOrder";
import { WAITING_HOME_NAME } from "@/lib/constants/navigation";

/** An account younger than this is greeted "Welcome", not "Welcome back". */
const NEW_ACCOUNT_MS = 24 * 60 * 60 * 1000;

/** The parts that count or list what's on the cases: left out until there's one, when the deadlines panel says how to start. */
const NEEDS_A_CASE: ReadonlySet<DashboardPart> = new Set(["summary", "activity"]);

/** Each dashboard part, placed by `dashboardOrder`. A server a release behind lacks some queries: those parts sit in a
 * boundary so the dashboard keeps everything else. */
const PARTS: Record<DashboardPart, ReactNode> = {
  // "Your green card": where the person is on the road, their numbers, what's next and what they follow.
  home: (
    <ErrorBoundary fallback={<></>}>
      <YourGreenCardHome />
    </ErrorBoundary>
  ),
  deadlines: <DeadlineHeroWidget />,
  decisions: (
    <ErrorBoundary fallback={<></>}>
      <DecisionsAhead />
    </ErrorBoundary>
  ),
  uscisUpdates: (
    <ErrorBoundary fallback={<></>}>
      <UscisUpdatesWidget />
    </ErrorBoundary>
  ),
  team: (
    <ErrorBoundary fallback={<></>}>
      <TeamLoad />
    </ErrorBoundary>
  ),
  countAsk: (
    <ErrorBoundary fallback={<></>}>
      <CountCasesAsk />
    </ErrorBoundary>
  ),
  receipts: (
    <ErrorBoundary fallback={<></>}>
      <MyReceiptsWidget />
    </ErrorBoundary>
  ),
  watches: <MyWatchesWidget />,
  shared: (
    <ErrorBoundary fallback={<></>}>
      <SharedWithYouList />
    </ErrorBoundary>
  ),
  // The waiting side's list reads the receipts and the follows too.
  onboarding: (
    <ErrorBoundary fallback={<></>}>
      <OnboardingChecklist />
    </ErrorBoundary>
  ),
  summary: <SummaryTilesGrid />,
  activity: <RecentActivityWidget />,
};

export function DashboardPageClient() {
  useClearanceNow();
  const currentUser = useFirstQuery(api.users.currentUser);
  // The account's side decides which parts come first (sideOf, src/lib/dashboardOrder.ts). Nothing is placed until the
  // profile is read: a guess drew the case manager's deadlines first, then moved them for someone waiting on their own case.
  const profile = useFirstQuery(api.users.currentUserProfile);
  // The tiles' own counts, asked for with the same arguments, so this shares their subscription.
  const summary = useFirstQuery(api.dashboard.getSummary);
  const noCase = holdsNoCase(summary);
  // Where "How did you hear about us?" goes, settled when the parts are first placed: first, when what it reads is
  // there to draw it with them; last when it isn't, so arriving later it pushes nothing.
  const [askFirst, setAskFirst] = useState<boolean>();
  if (askFirst === undefined && profile !== undefined) setAskFirst(summary !== undefined);
  // Setup's reading of the side counts the answer given at sign-up until it's saved as the role (sideWithPick).
  const setupSide = useOnboardingOptional()?.side ?? null;
  const hasRunEnforcement = useRef(false);
  // Read once per mount: the greeting only needs to know whether the account
  // is under a day old.
  const [mountedAt] = useState(() => Date.now());

  // Check if enforcement is enabled
  const isEnforcementEnabled = useQuery(api.deadlineEnforcement.isEnforcementEnabled);

  // Mutation to check and enforce deadlines
  const checkDeadlines = useMutation(api.deadlineEnforcement.checkAndEnforceDeadlines);

  // Run deadline enforcement check on mount (login)
  useEffect(() => {
    if (
      currentUser &&
      isEnforcementEnabled === true &&
      !hasRunEnforcement.current
    ) {
      hasRunEnforcement.current = true;
      checkDeadlines().catch((error) => {
        console.error("Failed to check deadlines:", error);
        captureError(error);
      });
    }
  }, [currentUser, isEnforcementEnabled, checkDeadlines]);

  // Someone waiting on their own case: their home has its own heading (WaitingHome), and the tab follows it.
  const waitingSide = profile !== undefined && (setupSide ?? sideOf(profile)) === "waiting";
  // One name for the waiting side's home: the tab says what the heading and the menu say. The route's own title stays
  // "Dashboard" for the managing side, since the server can't tell the sides apart.
  useEffect(() => {
    if (waitingSide) document.title = `${WAITING_HOME_NAME} | PERM Tracker`;
  }, [waitingSide]);

  // The session is over: SessionKeeper takes the page to sign-in and says why.
  if (currentUser === null) {
    return null;
  }

  // Nothing waits on the user record except the greeting: every widget starts
  // its own query now, in parallel, instead of mounting only after this one
  // resolved. (It is usually already cached: the header subscribes to it.)
  const rawName = currentUser?.name;
  // No name on file greets plainly: "Welcome back, there" read as a typo.
  const firstName =
    currentUser === undefined ? undefined : rawName ? rawName.split(" ")[0] : null;

  // A brand-new account is welcomed, not welcomed back.
  const isNewAccount =
    currentUser !== undefined && mountedAt - currentUser._creationTime < NEW_ACCOUNT_MS;

  // Someone waiting on their own case has one heading (the home's own), with the same "Add a case" button beside it.
  return (
    <div className="space-y-8">
      {profile === undefined ? <DashboardSkeleton /> : waitingSide ? null : <DashboardHeading firstName={firstName} isNewAccount={isNewAccount} addCase={!noCase} />}
      <CarriedCaseCard />
      <CarriedNumberCard />
      <CarriedRecordCard />
      <CarriedListCard />
      <PastedReadsSaver />
      <CaseCapNotice />
      <AutoClosureAlertBanner />
      {askFirst ? <HeardAboutUs /> : null}
      {/* Someone waiting on their own case sees their green card first; someone managing cases, the deadlines. */}
      {profile === undefined
        ? null
        : (() => {
            const side = setupSide ?? sideOf(profile);
            return dashboardOrder(side).filter((part) => !(noCase && side !== "waiting" && NEEDS_A_CASE.has(part))).map((part) => (
              <Fragment key={part}>
                {part === "home" && side === "waiting" ? (
                  <ErrorBoundary fallback={<></>}>
                    <WaitingHome />
                  </ErrorBoundary>
                ) : (
                  PARTS[part]
                )}
              </Fragment>
            ));
          })()}
      {askFirst === false ? <HeardAboutUs /> : null}
    </div>
  );
}
