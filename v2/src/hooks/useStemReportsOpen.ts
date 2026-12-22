"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/**
 * Whether a STEM OPT case may keep the days its reports went to the school (convex/lib/stemReports.ts stemReportsOpen).
 * False while the answer is on its way.
 */
export function useStemReportsOpen(): boolean {
  return useQuery(api.myRoad.stemReportsOpen, {}) ?? false;
}
