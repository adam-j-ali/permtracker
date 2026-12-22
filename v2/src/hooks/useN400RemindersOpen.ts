"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/**
 * Whether a naturalization case's first day to file may be reminded and sent to an outside calendar
 * (convex/lib/naturalization.ts n400RemindersOpen). False while the answer is on its way.
 */
export function useN400RemindersOpen(): boolean {
  return useQuery(api.myRoad.n400RemindersOpen, {}) ?? false;
}
