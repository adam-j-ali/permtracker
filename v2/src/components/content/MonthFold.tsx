import type { ReactNode } from "react";

import { PhoneFold } from "@/components/ui/phone-fold";

/** One month of a long dated log, folded shut on a phone and simply part of the page from 640px up. */
export function MonthFold({ month, children }: { month: string; children: ReactNode }) {
  return (
    <PhoneFold
      phoneOnly
      title={<span className="font-heading text-lg font-bold">{month}</span>}
      className="border-t-2 border-border py-1 sm:border-t-0 sm:py-0"
    >
      {children}
    </PhoneFold>
  );
}
