"use client";

import dynamic from "next/dynamic";

import { useOnboarding } from "./OnboardingProvider";

// The tour and its library are fetched only when a tour runs.
const OnboardingTour = dynamic(() => import("./OnboardingTour").then((m) => m.OnboardingTour), { ssr: false });

/** The tour for the account's side (the provider's `tourPhases`), started only once the side is known. */
export function OnboardingTourWrapper() {
  const { showTour, tourPhase, tourPhases, advanceTourPhase, skipTour } = useOnboarding();

  if (!showTour || !tourPhases) return null;

  return (
    <OnboardingTour
      active={showTour}
      tourPhase={tourPhase}
      phases={tourPhases}
      onPhaseComplete={advanceTourPhase}
      onTourSkip={skipTour}
    />
  );
}
