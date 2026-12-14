import type { OnboardingStep, OnboardingWizardStep } from "./types";
import type { ManagingStage } from "./waitingSetup";

/**
 * The case manager's setup, one question a screen: which job (one tap, or skipped), their cases by number, what each
 * case gets, then the tour's offer. The side itself was asked at sign-up. "welcome" is a step older accounts may have
 * stored: it opens on the first question, as a new account does.
 */
export type ManagingScreen = Exclude<OnboardingWizardStep, "welcome">;

export const MANAGING_SCREENS: readonly ManagingScreen[] = ["role", "create_case", "value_preview", "completion"];

/** The screen a stored step opens on: the step itself, or the first question for none, "welcome" or an unknown one. */
export function managingScreen(step: OnboardingStep): ManagingScreen {
  const found = MANAGING_SCREENS.find((s) => s === step);
  return found ?? "role";
}

const STAGE_OF: Record<ManagingScreen, Exclude<ManagingStage, "account">> = {
  role: "role",
  create_case: "cases",
  value_preview: "preview",
  completion: "home",
};

/** The bar's stage for a screen (MANAGING_STAGES). */
export function managingStage(screen: ManagingScreen): Exclude<ManagingStage, "account"> {
  return STAGE_OF[screen];
}
