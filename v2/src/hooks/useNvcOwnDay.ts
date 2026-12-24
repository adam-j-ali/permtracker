"use client";

import { usePublicQuery } from "@/hooks/usePublicQuery";
import type { NvcReading } from "@/lib/db/planFigures";
import { nvcOwnDay, nvcWaitOf, type NvcOwnDay } from "@/lib/nvcOwnDay";

/**
 * When the National Visa Center should reach a saved case's own day (src/lib/nvcOwnDay.ts). State's weekly dates are
 * read only while the case waits on NVC with a day to go by, and the case's day stays in the page. `waiting` says it
 * does; `failed` that the dates couldn't be read.
 */
export function useNvcOwnDay(caseData: object | null, today: string): { waiting: boolean; own: NvcOwnDay | null; readings: readonly NvcReading[] | null; failed: boolean } {
  const waiting = !!caseData && nvcWaitOf(caseData, today) !== null;
  const { data, failed } = usePublicQuery<{ readings: NvcReading[] }>(waiting ? "/api/nvc-times" : "skip");
  const readings = data?.readings ?? null;
  return { waiting, own: waiting && readings ? nvcOwnDay(caseData, readings, today) : null, readings, failed };
}
