"use client";

import { CertifiedFormArt } from "@/components/illustrations/CertifiedFormArt";
import { Button } from "@/components/ui/button";
import { caseSubtitle, caseTitle } from "@convex/lib/caseLabel";
import { useSetupExit } from "@/hooks/useSetupExit";
import { useOnboarding } from "../OnboardingProvider";
import { SECTION_TITLE } from "@/lib/pageTitle";

interface CompletionStepProps {
  onTakeTour: () => void;
  onSkip: () => void;
}

export function CompletionStep({ onTakeTour, onSkip }: CompletionStepProps) {
  const { onboardingCaseInfo, side } = useOnboarding();
  const exit = useSetupExit("Go to my dashboard");
  // The waiting side gets no sample case (onboarding.createSampleCase), so this step names none there.
  const waiting = side === "waiting";

  // The case just made in this visit, held in memory only. After a reload it's gone, so nothing here may claim
  // the person skipped: the words below are true whether they made a case, skipped, or came back to this step.
  const madeACase = Boolean(onboardingCaseInfo);
  // Several cases added by number: said as a count, never one case's name standing for all of them.
  const count = onboardingCaseInfo?.count ?? (madeACase ? 1 : 0);

  return (
    <div className="flex flex-col items-center text-center px-2">
      {/* A certified PERM form fits a case manager's work; the waiting side's road may never have a PERM. */}
      {waiting ? null : (
        <div className="mb-6">
          <CertifiedFormArt className="w-52 sm:w-60" />
        </div>
      )}

      <h2 className={`mb-2 ${SECTION_TITLE}`}>
        {madeACase ? "You\u2019re all set" : "Welcome aboard"}
      </h2>

      {count > 1 ? (
        <div className="mb-4 inline-flex items-center gap-2 bg-tint px-4 py-2 border-2 shadow-hard-sm border-border">
          <span className="text-sm">
            <span className="font-heading font-semibold">{`${count} cases,`}</span>{" "}
            <span className="text-muted-foreground">{onboardingCaseInfo?.ownList ? "added from your list" : "filled in from DOL's records"}</span>
          </span>
        </div>
      ) : null}

      {count === 1 && onboardingCaseInfo && (onboardingCaseInfo.employerName || onboardingCaseInfo.positionTitle) && (
        <div className="mb-4 inline-flex items-center gap-2 bg-tint px-4 py-2 border-2 shadow-hard-sm border-border">
          <span className="text-sm">
            <span className="font-heading font-semibold" data-private>
              {caseTitle(onboardingCaseInfo)}
            </span>
            {caseSubtitle(onboardingCaseInfo) ? ", " : ""}
            <span className="text-muted-foreground" data-private>
              {caseSubtitle(onboardingCaseInfo)}
            </span>
          </span>
        </div>
      )}

      {/* Every account gets the sample: at the skip, or as this step is left. Said to everyone, in words that hold
          on both sides of that moment. */}
      {waiting ? null : (
        <div className="mb-4 inline-flex items-center gap-2 border-2 border-dashed border-border px-4 py-2">
          <span className="text-sm text-muted-foreground">
            Your account comes with a <span className="font-semibold text-foreground">sample case</span>, marked
            Sample, so there&apos;s something to explore. Delete the sample anytime.
          </span>
        </div>
      )}

      <p className="text-muted-foreground text-sm max-w-xs mb-8">
        {count > 1
          ? "Your cases are on your dashboard. Take a quick tour to see where everything is, or go straight to your dashboard."
          : madeACase
            ? "Your first case is ready. Take a quick tour to see where everything is, or jump straight into your dashboard."
            : "Take a quick tour to see where everything is, or jump straight into your dashboard."}
      </p>

      <div className="w-full max-w-sm space-y-3">
        <Button
          onClick={onTakeTour}
          size="lg"
          className="w-full"
        >
          Take a quick tour
        </Button>

        <Button
          onClick={onSkip}
          variant="ghost"
          size="lg"
          className="w-full text-muted-foreground text-sm"
        >
          {exit}
        </Button>
      </div>

      <p className="text-muted-foreground text-sm mt-4">
        You can always replay the tour from Support in Settings.
      </p>
    </div>
  );
}
