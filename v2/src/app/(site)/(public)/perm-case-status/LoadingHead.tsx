"use client";

import { useSearchParams } from "next/navigation";
import { CaseStatusHead } from "./CaseStatusShell";

/**
 * The page's own heading (and form, with nothing typed), from the number in the URL, for the
 * loading state. A client component because loading.tsx gets no searchParams;
 * loading.tsx wraps it in a boundary, because Next prerenders the loading state.
 */
export function LoadingHead() {
  const typed = useSearchParams().get("case") ?? "";
  return <CaseStatusHead typed={typed} loading />;
}

/** The same head before the number is known: the boundary's fallback, which must not read the URL. */
export function LoadingHeadBlank() {
  return <CaseStatusHead typed="" loading withBox={false} />;
}
