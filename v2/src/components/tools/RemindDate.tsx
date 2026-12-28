"use client";

import { usePathname } from "next/navigation";
import { CalendarPlusIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { analytics } from "@/lib/analytics";
import { dateReminderIcs, downloadIcs, icsStamp } from "@/lib/deadlineExport";
import { formatAsOf } from "@/lib/dolFormat";

/**
 * A calculator's next step: put the date it worked out on the reader's own calendar, with a reminder a week before.
 * Drawn by DateRuler under its answer (`remind`), so every calculator that shows a date offers the same one tap.
 */
export function RemindDate({ date, label }: { date: string; label: string }) {
  const pathname = usePathname() ?? "";
  function add() {
    downloadIcs(dateReminderIcs({ date, label, pathname }, icsStamp()), "perm-tracker-date.ics");
    analytics.capture("deadline_calculator_export", { kind: "calendar", dates: 1, tool: pathname });
  }
  return (
    <div data-embed-hide className="mt-4 print:hidden">
      <Button type="button" onClick={add} className="h-auto min-h-11 w-full whitespace-normal py-2 text-center sm:w-auto">
        <CalendarPlusIcon aria-hidden="true" />
        Add {formatAsOf(date)} to my calendar
      </Button>{" "}
      <p className="mt-2 text-sm text-muted-foreground">{label}, with a reminder a week before.</p>
    </div>
  );
}
