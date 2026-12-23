"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/** Whether a case may keep the three facts of convex/lib/stepDetails.ts. False while the answer is on its way. */
export function useStepDetailsOpen(): boolean {
  return useQuery(api.myRoad.stepDetailsOpen, {}) ?? false;
}
