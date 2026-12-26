"use client";

import type { ReactNode } from "react";
import type { DeadlineItem } from "@convex/lib/dashboardTypes";
import { formatDeadlineDate } from "@/components/cases/case-card.utils";
import { usePrintSheet } from "@/components/ui/print-sheet";
import { readerToday } from "@/lib/readerToday";
import { DeadlinesPrintSheet } from "./DeadlinesPrintSheet";

/** What's late and what's due within seven days, on paper; nothing to press when there's neither. */
export function PrintWeek({ items }: { items: readonly DeadlineItem[] }): ReactNode {
  const printer = usePrintSheet(() => <DeadlinesPrintSheet items={items} printedOn={formatDeadlineDate(readerToday())} />);
  if (items.length === 0) return null;
  return (
    <>
      <button type="button" onClick={printer.print} className="link inline-flex min-h-11 items-center text-sm">
        Print this week
      </button>
      {printer.sheet}
    </>
  );
}
