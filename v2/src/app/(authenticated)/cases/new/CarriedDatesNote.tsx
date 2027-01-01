"use client";

import { CarriedDatesLine } from "@/components/cases/CarriedDatesLine";
import { Button } from "@/components/ui/button";
import { forgetCarried, type CarriedDates } from "@/lib/carriedCase";

/**
 * Above the new-case form when it opens with dates from the deadline
 * calculator: what was filled in, and where the recruitment dates went.
 */
export function CarriedDatesNote({ dates }: { dates: CarriedDates }) {
  return (
    <div className="flex flex-col gap-3 border-2 border-border bg-tint p-4 sm:flex-row sm:items-start sm:justify-between">
      <CarriedDatesLine dates={dates} className="text-sm">
        The wage determination and the day it expires are filled in.
        {dates.first
          ? " The recruitment dates are in the recruitment notes: enter each step's own dates and the filing window follows."
          : ""}
      </CarriedDatesLine>{" "}
      <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => forgetCarried()}>
        Start without them
      </Button>
    </div>
  );
}
