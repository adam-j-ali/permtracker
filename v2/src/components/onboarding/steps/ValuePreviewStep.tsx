"use client";

import { useState } from "react";
import { CaretDownIcon, EnvelopeSimpleIcon, RobotIcon } from "@phosphor-icons/react";
import { differenceInCalendarDays, format, parseISO } from "date-fns";

import { Button } from "@/components/ui/button";
import { PermPath } from "@/components/visuals/PermPath";
import type { OnboardingCaseInfo } from "@/lib/onboarding/types";
import { useOnboarding } from "../OnboardingProvider";
import { sampleCaseFilingWindow } from "@convex/lib/sampleCase";
import { STAGE_VISUALS } from "@/components/status/stage-visuals";
import { cn } from "@/lib/utils";
import { SECTION_TITLE } from "@/lib/pageTitle";

interface ValuePreviewStepProps {
  onNext: () => void;
}

/** What the PERM path's stages each get worked out: the picture that used to open setup, kept here, folded. */
const PATH_NOTES = [
  { stage: "pwd", note: "Tracks when the wage expires" },
  { stage: "recruitment", note: "Counts the 30-day wait" },
  { stage: "eta9089", note: "Opens the 180-day window" },
  { stage: "i140", note: "Sets the filing deadline" },
] as const;

/** The line under the heading, true however the person got here: cases added by number, one by hand, or none. */
export function previewLede(info: OnboardingCaseInfo | null): string {
  const count = info?.count ?? (info ? 1 : 0);
  if (count > 1) return `Your ${count} cases are in. Here's what we do with them.`;
  if (count === 1) return "Your case is in. Here's what we do with it.";
  return "Every case you add gets these, worked out from its dates.";
}

/**
 * What the app does next, shown as the things it produces (a deadline, a
 * reminder, a calendar day, an answer) in miniature, each with one line. The
 * PERM path with what each stage gets worked out sits folded under them.
 */
export function ValuePreviewStep({ onNext }: ValuePreviewStepProps) {
  const { onboardingCaseInfo } = useOnboarding();
  const eta = STAGE_VISUALS.eta9089;
  // The sample case's own window, worked out by the central rules from today,
  // so these four pictures agree with the case the tour is about to create.
  const [dates] = useState(() => previewDates(new Date()));
  return (
    <div className="flex flex-col">
      <h2 className={SECTION_TITLE}>
        Here&apos;s what happens next
      </h2>{" "}
      <p className="mt-2 mb-6 text-base text-muted-foreground">{previewLede(onboardingCaseInfo)}</p>

      <ul className="mb-6 grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
        <Preview caption="Every deadline worked out">
          <div className="flex items-center justify-between gap-3 bg-tint px-3 py-2 border-2 border-border">
            <span className="min-w-0">
              <span className="block truncate font-heading text-sm font-bold">Acme Technology Inc.</span>{" "}
              <span className="block truncate text-sm text-muted-foreground">ETA 9089 ready to file</span>
            </span>{" "}
            <span className="shrink-0 font-heading text-lg font-bold text-data-warn-ink tabular-nums">{dates.opensInDays}d</span>
          </div>
        </Preview>

        <Preview caption="A reminder before each one">
          <div className="flex items-center gap-3 bg-tint px-3 py-2 border-2 border-border">
            <EnvelopeSimpleIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />{" "}
            <span className="min-w-0">
              <span className="block truncate font-heading text-sm font-bold">7 days left</span>{" "}
              <span className="block truncate text-sm text-muted-foreground">Filing window closes {dates.closesShort}</span>
            </span>
          </div>
        </Preview>

        <Preview caption="On your calendar">
          <div className="flex items-stretch gap-3">
            <span className="flex w-14 shrink-0 flex-col items-center border-input bg-card border">
              <span className="dark w-full border-b py-0.5 text-center text-sm font-semibold border-black bg-[#141414] text-foreground">{dates.opensMonth}</span>{" "}
              <span className="py-1 font-heading text-2xl font-bold leading-none">{dates.opensDay}</span>
            </span>{" "}
            <span className={cn("flex flex-1 items-center border-2 border-border px-3 font-heading text-sm font-bold", eta.fill, eta.onFill)}>
              Ready to file
            </span>
          </div>
        </Preview>

        <Preview caption="Ask about any case">
          <div className="space-y-2">
            <p className="ml-auto w-fit max-w-[85%] bg-primary px-3 py-1.5 text-sm text-primary-foreground border-2 border-border">
              When does my window close?
            </p>{" "}
            <p className="flex w-fit max-w-[90%] items-start gap-2 bg-tint px-3 py-1.5 text-sm border-2 border-border">
              <RobotIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {dates.closesLong}, {dates.closesInDays} days from today.
            </p>
          </div>
        </Preview>
      </ul>

      <details className="group mb-8 border-t-2 border-border pt-2">
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-base font-semibold [&::-webkit-details-marker]:hidden">
          The deadlines each stage gets worked out
          <CaretDownIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 group-open:rotate-180 transition-transform duration-200 motion-reduce:transition-none" />
        </summary>
        <PermPath steps={PATH_NOTES.map((s) => ({ ...s }))} className="mt-3 w-full" />
      </details>

      <Button onClick={onNext} size="lg" className="w-full sm:w-auto sm:self-start">
        Continue
      </Button>
    </div>
  );
}

function Preview({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-3 bg-tint/40 p-3 border-2 shadow-hard-sm border-border">
      <div aria-hidden="true" className="flex flex-1 flex-col justify-center">{children}</div>
      <p className="font-heading text-sm font-bold">{caption}</p>
    </li>
  );
}

/** The four dates the illustration prints, from the sample case's window. */
export function previewDates(today: Date) {
  const window = sampleCaseFilingWindow(today);
  // The sample case always has a window; the fallback keeps the step drawable.
  const opens = window ? parseISO(window.opens) : today;
  const closes = window ? parseISO(window.closes) : today;
  return {
    opensInDays: differenceInCalendarDays(opens, today),
    opensMonth: format(opens, "MMM"),
    opensDay: format(opens, "d"),
    closesShort: format(closes, "MMM d"),
    closesLong: format(closes, "MMM d, yyyy"),
    closesInDays: differenceInCalendarDays(closes, today),
  };
}
