"use client";

/** The setup dialog's code is fetched only for an account that is shown it, so no other page load carries it. */
import dynamic from "next/dynamic";
import { useOnboarding } from "./OnboardingProvider";

const OnboardingWizard = dynamic(() => import("./OnboardingWizard").then((m) => m.OnboardingWizard), { ssr: false });

export function OnboardingWizardGate() {
  return useOnboarding().showWizard ? <OnboardingWizard /> : null;
}
