"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/**
 * Whether a case may keep how it was decided and the date on a Notice to Appear (convex/lib/caseOutcomes.ts). False while
 * the answer is on its way.
 */
export function useCaseOutcomesOpen(): boolean {
  return useQuery(api.myRoad.caseOutcomesOpen, {}) ?? false;
}
