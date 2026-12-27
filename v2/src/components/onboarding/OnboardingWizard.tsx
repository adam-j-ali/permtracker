"use client";

import { useEffect, useMemo, useState } from "react";
import { XIcon } from "@phosphor-icons/react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useOnboarding } from "./OnboardingProvider";
import { SetupBar, WaitingDone, WaitingSetup } from "./steps/WaitingSetup";
import { RoleStep } from "./steps/RoleStep";
import { CreateCaseStep } from "./steps/CreateCaseStep";
import { ValuePreviewStep } from "./steps/ValuePreviewStep";
import { CompletionStep } from "./steps/CompletionStep";
import { managingScreen, managingStage } from "@/lib/onboarding/managingSetup";
import { MANAGING_STAGES } from "@/lib/onboarding/waitingSetup";
import { analytics } from "@/lib/analytics";
import { cn } from "@/lib/utils";

/**
 * The case manager's setup: one question a screen under the waiting side's bar (SetupBar with MANAGING_STAGES, the
 * account counted done), the job first (one tap, or skipped), then their cases by number, what each case gets, and the
 * tour's offer (src/lib/onboarding/managingSetup.ts). Someone waiting on their own green card has their own setup
 * instead (WaitingSetup), then the tour's offer (WaitingDone); the caseload steps are the case manager's.
 */
export function OnboardingWizard() {
  const { step, side, showWizard, advanceWizardStep, skipWizard, startTour, skipTour } =
    useOnboarding();
  const waiting = side === "waiting";

  const [isSkipping, setIsSkipping] = useState(false);

  const currentStep = useMemo(() => managingScreen(step), [step]);
  const isCompletionStep = currentStep === "completion";

  // One event a setup screen reached, naming the screen alone: nothing a person typed or picked.
  const screenName = !showWizard || side === null ? null : waiting && !isCompletionStep ? "waiting_setup" : currentStep;
  useEffect(() => {
    if (screenName) analytics.capture("setup_step_shown", { step: screenName });
  }, [screenName]);

  const handleSkipWizard = async () => {
    setIsSkipping(true);
    try {
      await skipWizard();
    } finally {
      setIsSkipping(false);
    }
  };

  if (!showWizard) return null;

  return (
    <Dialog open={true} onOpenChange={() => {}}>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-xl md:max-w-2xl max-h-[calc(100dvh-2rem)] p-0 gap-0 overflow-hidden flex flex-col"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogTitle className="sr-only">Onboarding setup</DialogTitle>
        <DialogDescription className="sr-only">Setup wizard for new users</DialogDescription>

        {/* Skip button — shown on all steps except completion */}
        {!isCompletionStep && (
          <button
            type="button"
            onClick={handleSkipWizard}
            disabled={isSkipping}
            className={cn(
              // Drawn like the dialog close control, with the app's focus ring.
              "absolute top-3 right-3 z-50",
              "inline-flex h-11 items-center gap-1.5 px-3",
              "font-heading text-sm font-bold text-muted-foreground",
              "border-transparent transition-colors duration-150 border",
              "hover:border-border hover:bg-accent hover:text-foreground",
              "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              "disabled:cursor-wait disabled:text-muted-foreground"
            )}
            // The waiting side gets no sample case (onboarding.createSampleCase), so its skip promises none.
            aria-label={waiting ? "Skip setup" : "Skip setup and explore with sample data"}
          >
            {isSkipping ? (
              <span className="text-sm">Setting up...</span>
            ) : (
              <>
                <span className="hidden sm:inline">Skip</span>
                <XIcon className="size-3.5" />
              </>
            )}
          </button>
        )}

        {/* Step content — scrollable with generous max height */}
        <div className="px-4 sm:px-6 pt-5 sm:pt-7 pb-6 sm:pb-8 overflow-y-auto flex-1 min-h-0">
          {/* Nothing until the account's side is read, so neither side's first screen flashes for the other. */}
          {side === null ? null : waiting ? (
            currentStep === "completion" ? (
              <WaitingDone onTakeTour={startTour} onSkip={skipTour} />
            ) : (
              <WaitingSetup />
            )
          ) : (
            <div key={currentStep} className="flex flex-col">
              {/* The bar the waiting side's setup draws, on the case manager's stages: it starts with the account
                  made, the screen the person is on already started, and counts down to their dashboard. */}
              <SetupBar stage={managingStage(currentStep)} stages={MANAGING_STAGES} />{" "}
              <div className="mt-6">
                {currentStep === "role" && <RoleStep onNext={() => advanceWizardStep("create_case")} />}
                {currentStep === "create_case" && <CreateCaseStep onNext={() => advanceWizardStep("value_preview")} />}
                {currentStep === "value_preview" && <ValuePreviewStep onNext={() => advanceWizardStep("completion")} />}
                {currentStep === "completion" && <CompletionStep onTakeTour={startTour} onSkip={skipTour} />}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
