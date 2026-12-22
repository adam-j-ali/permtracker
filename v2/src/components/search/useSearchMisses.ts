"use client";

import { useEffect, useRef } from "react";

import type { FetchFailure } from "@/lib/fetchFailure";
import { trackCaseSearchMiss } from "@/lib/funnelEvents";
import type { SearchQuery } from "@/lib/search/query";
import { searchShape, type SearchPart } from "@/lib/search/searchMiss";

/** Counts a search that failed or matched nothing, once per search: a redraw or a turned page adds nothing. */
export function useSearchMisses(
  query: SearchQuery,
  part: SearchPart,
  asked: boolean,
  answer: { failed: boolean; failure: FetchFailure | null },
  found: number | undefined,
): void {
  const last = useRef("");
  const why = !asked ? null : answer.failed ? "failed" : found === 0 ? "empty" : null;
  const failure = why === "failed" ? (answer.failure?.kind ?? "unknown") : null;
  useEffect(() => {
    if (!why) return;
    const key = `${why}|${JSON.stringify({ ...query, page: 1 })}`;
    if (last.current === key) return;
    last.current = key;
    trackCaseSearchMiss(why, searchShape(query, part), failure);
  }, [why, failure, query, part]);
}
