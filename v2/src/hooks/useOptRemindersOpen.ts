"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/**
 * Whether an OPT case's days ahead may be reminded and sent to an outside calendar (convex/lib/optRoad.ts
 * optRemindersOpen). False while the answer is on its way.
 */
export function useOptRemindersOpen(): boolean {
  return useQuery(api.myRoad.optRemindersOpen, {}) ?? false;
}
