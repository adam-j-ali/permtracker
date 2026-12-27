import type { ReactNode } from "react";
import { CalendarCheckIcon } from "@phosphor-icons/react/ssr";

import { cn } from "@/lib/utils";
import { carriedSummary, type CarriedDates } from "@/lib/carriedCase";

/** The deadline calculator's dates (src/lib/carriedCase.ts) named on the page they're put on, and what became of them. */
export function CarriedDatesLine({ dates, className, children }: { dates: CarriedDates; className?: string; children?: ReactNode }) {
  return (
    <div className={cn("flex items-start gap-3", className)}>
      <CalendarCheckIcon className="mt-0.5 size-5 shrink-0 text-primary-text" aria-hidden="true" />{" "}
      <p className="leading-relaxed">
        From the deadline calculator: {carriedSummary(dates)}. {children}
      </p>
    </div>
  );
}
