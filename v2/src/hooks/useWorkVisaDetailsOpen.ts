"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/**
 * Whether an H-1B or H-2 case may keep the facts the Privacy Policy doesn't name yet (convex/lib/workVisaDetails.ts).
 * False while the answer is on its way.
 */
export function useWorkVisaDetailsOpen(): boolean {
  return useQuery(api.myRoad.workVisaDetailsOpen, {}) ?? false;
}
