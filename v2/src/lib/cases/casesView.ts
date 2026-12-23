"use client";

import { useSearchParams } from "next/navigation";
import { useMemo } from "react";

import { ALL_CASES_PARAM } from "./caseListAddress";

/**
 * Which view of Your cases the waiting side last showed: its own cases, or every case in the list (?all=1). The full
 * list is its own address so Back returns to it, and the case page's breadcrumb goes back to the view the person came
 * from (Dec 10 2026: every way back from a case opened in the full list landed on their own cases).
 */
const KEY = "pt:cases-view";

/** Kept in this tab only; a browser that refuses storage keeps the default way back. */
export function rememberCasesView(view: "all" | "mine"): void {
  try {
    window.sessionStorage.setItem(KEY, view);
  } catch {
    // Private windows and blocked storage: the breadcrumb goes to the person's own cases.
  }
}

/** Where the case page's way back to Your cases goes: the full list when that's where the person came from. */
export function casesViewHref(): string {
  try {
    return window.sessionStorage.getItem(KEY) === "all" ? `/cases?${ALL_CASES_PARAM}=1` : "/cases";
  } catch {
    return "/cases";
  }
}

/** The list's own query (filters, sort, page), without the view's mark: the mark alone leaves the saved filters in
 * charge, as an address with no query does. */
export function useListParams(): URLSearchParams {
  const params = useSearchParams();
  const text = params.toString();
  return useMemo(() => {
    const p = new URLSearchParams(text);
    p.delete(ALL_CASES_PARAM);
    return p;
  }, [text]);
}
