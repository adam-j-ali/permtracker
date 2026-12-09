"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { YourGreenCard } from "@/components/greenCard/YourGreenCard";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { useReceiptFigures } from "@/components/receipts/useReceiptFigures";
import { useStepFigures } from "@/hooks/useStepFigures";
import { buildGreenCardHome, homeAlertsFrom, type HomeReceiptInput } from "@/lib/greenCard/build";
import { analytics } from "@/lib/analytics";
import type { GreenCardHomeData } from "@/lib/greenCard/home";
import { easternDay } from "@/lib/time";
import type { StepTimesDoc } from "@/lib/uscisSteps";

/**
 * "Your green card" on the dashboard of someone waiting on their own case (src/lib/dashboardOrder.ts): their saved
 * cases, their receipts with the figures /api/my-receipts gives, and what they follow, through the one builder the
 * stories use (src/lib/greenCard/build.ts). An account holding only the sample case gets the sample's road, marked as
 * one, with its tour a press away. Nothing while it loads or when the account holds nothing at all: the add box beside
 * it asks for the first number.
 */
/** What the home showed, for the view event: the step and how many of each kind, never a number itself. */
function viewProps(h: GreenCardHomeData) {
  return {
    step: h.road.find((s) => s.state === "now")?.id ?? "none",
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

export function YourGreenCardHome() {
  // Today, Eastern, read once when the home mounts: the clock is never read while rendering.
  const [today] = useState(() => easternDay(Date.now()));
  const cases = useQuery(api.cases.list, {});
  const list = useQuery(api.caseReceipts.mine);
  const prefs = useQuery(api.emailPrefs.mine);
  const held = list?.receipts ?? [];
  const followed = list?.followed ?? [];
  const key = [...held.map((r) => r.receipt), ...followed.map((f) => f.receipt)].join(",");
  const { data } = useReceiptFigures(null, key);
  // USCIS's posted times, fetched only when a saved case has an I-485 to time (the case page's own figures).
  const timed = !!cases?.some((c) => !c.isSample && (c.i485FilingDate || c.i485ReceiptDate));
  const { figures: stepFigures } = useStepFigures(timed);
  // The tour of this home, offered on a sample home (the waiting side's phases, by the provider's side).
  const onboarding = useOnboardingOptional();
  // What the account follows is waited for too: drawn before it, "Your alerts" would say "Nothing yet" for a moment.
  if (cases === undefined || list === undefined || prefs === undefined) return null;
  const receipts: HomeReceiptInput[] = [
    ...held.map((r) => ({ receipt: r.receipt, form: r.form, watch: r.watch })),
    ...followed.map((f) => ({ receipt: f.receipt, form: data?.figures[f.receipt]?.form ?? "USCIS", watch: f.watch })),
  ];
  const home = buildGreenCardHome({
    cases,
    receipts,
    figures: data?.figures ?? {},
    roads: data?.roads,
    stepFigures,
    alerts: homeAlertsFrom(prefs ?? null),
    today,
  });
  const onTour = onboarding ? () => void onboarding.restartTour() : undefined;
  return <Tracked home={home} steps={data?.steps ?? null} onTour={onTour} />;
}

/** The home, with its view counted once a mount and its clicks named (`trackClick`). */
function Tracked({ home, steps, onTour }: { home: GreenCardHomeData | null; steps: StepTimesDoc | null; onTour?: () => void }) {
  const viewedRef = useRef(false);
  useEffect(() => {
    if (!home || viewedRef.current) return;
    viewedRef.current = true;
    analytics.capture("green_card_home_viewed", viewProps(home));
  }, [home]);
  if (!home) return null;
  return (
    <section aria-label="Your green card" className="border-b-2 border-border pb-10" onClickCapture={trackClick}>
      <YourGreenCard data={home} steps={steps} headingAs="h2" onTour={onTour} />
    </section>
  );
}
