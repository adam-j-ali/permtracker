"use client";

/**
 * The filing month a reader picked in a page's own tool (a calculator's date, a wage request's month), shared with the
 * month alert under it, which then names it and asks only for the email. Nothing is saved or sent. Outside a provider
 * a tool's pick goes nowhere and the alert asks for the month itself.
 */

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

interface Picked {
  /** "YYYY-MM", or null until the reader picks one. */
  month: string | null;
  setMonth: (month: string) => void;
}

const PickedMonth = createContext<Picked | null>(null);

export function PickedFilingMonthProvider({ children }: { children: ReactNode }) {
  const [month, setMonth] = useState<string | null>(null);
  const value = useMemo(() => ({ month, setMonth }), [month]);
  return <PickedMonth.Provider value={value}>{children}</PickedMonth.Provider>;
}

export function usePickedFilingMonth(): string | null {
  return useContext(PickedMonth)?.month ?? null;
}

/** Shares the month the reader picked; null while they haven't, which leaves the last pick standing. */
export function useShareFilingMonth(month: string | null): void {
  const setMonth = useContext(PickedMonth)?.setMonth;
  useEffect(() => {
    if (month) setMonth?.(month);
  }, [month, setMonth]);
}
