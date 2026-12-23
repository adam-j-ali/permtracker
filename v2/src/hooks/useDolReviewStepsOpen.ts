"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/** Whether a case may keep a wage review and supervised recruitment yet (DOL_REVIEW_STEPS_OPEN, convex/lib/dolReviewSteps.ts): false until the server says so. */
export function useDolReviewStepsOpen(): boolean {
  return useQuery(api.myRoad.dolReviewStepsOpen, {}) ?? false;
}
