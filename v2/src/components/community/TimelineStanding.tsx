"use client";

import { ChartBarIcon } from "@phosphor-icons/react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { useStepFigures } from "@/hooks/useStepFigures";
import { basisOf } from "@/lib/communityTimeline";
import { readerToday } from "@/lib/readerToday";
import { timelineStanding } from "@/lib/timelineStanding";

/** Right after a timeline is saved: where its own spans stand among everyone's reports (timelineStanding). */
export function TimelineStanding({ form }: { form: Readonly<Record<string, unknown>> }) {
  // A family timeline is set against family reports, any other against employment ones (the form's category).
  const { figures } = useStepFigures(true, null, basisOf(typeof form.category === "string" ? form.category : null) === "family" ? "family" : null);
  const lines = figures ? timelineStanding(form, figures, readerToday()) : [];
  if (lines.length === 0) return null;
  return (
    <section aria-label="Where your dates stand" className="mt-4 border-l-4 border-primary bg-card px-4 py-3">
      <p className="flex items-center gap-2 font-heading text-lg font-bold">
        <ChartBarIcon size={20} weight="bold" aria-hidden="true" /> Where your dates stand
      </p>{" "}
      <ul className="mt-2 space-y-1.5 text-base leading-relaxed">
        {lines.map((l) => (
          <li key={l}>
            <KeepWhole>{l}</KeepWhole>{" "}
          </li>
        ))}
      </ul>
    </section>
  );
}
