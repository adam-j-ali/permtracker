"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect } from "react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import type { RoadWindow } from "@/lib/caseRoadView";
import { readerToday } from "@/lib/readerToday";

/**
 * Keep the window a person's own case shows for its step, once a week from this browser, to score it when the step is
 * decided (convex/estimateRecords.ts). Nothing while scoring is off (ESTIMATE_SCORING), and the server keeps only the
 * week's first per case and step; a failed save is let go, the page never waits on it.
 */
export function useNoteEstimate(caseId: string | null | undefined, w: RoadWindow | null): void {
  const open = useQuery(api.estimateRecords.scoringIsOpen, {}) === true;
  const note = useMutation(api.estimateRecords.note);
  const key = open && caseId && w ? `${caseId}|${w.step}|${w.basis ?? w.source}|${w.from}|${w.to}` : null;
  useEffect(() => {
    if (!key || !caseId || !w) return;
    const today = readerToday();
    const store = `pt:est:${caseId}:${w.step}`;
    try {
      if (window.localStorage.getItem(store) === weekOf(today)) return;
      window.localStorage.setItem(store, weekOf(today));
    } catch {
      // Storage refused (a private window): the server's once-a-week rule still holds.
    }
    void note({ caseId: caseId as Id<"cases">, step: w.step, basis: w.basis ?? w.source, from: w.from, to: w.to }).catch(() => undefined);
    // The key holds every value the save sends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/** The Monday of a day's week, as the server counts weeks. */
function weekOf(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
