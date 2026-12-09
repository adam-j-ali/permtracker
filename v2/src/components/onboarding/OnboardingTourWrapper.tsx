"use client";

import { useOnboarding } from "./OnboardingProvider";
import { OnboardingTour } from "./OnboardingTour";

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
