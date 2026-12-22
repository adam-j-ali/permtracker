"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/**
 * Whether an asylum case may keep how each court hearing ended, the judge's decision and a remand, and count the work
 * permit clock from them (convex/lib/asylumCourt.ts). False while the answer is on its way.
 */
export function useAsylumCourtClockOpen(): boolean {
  return useQuery(api.myRoad.asylumCourtClockOpen, {}) ?? false;
}
