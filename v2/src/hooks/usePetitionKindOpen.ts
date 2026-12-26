"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/** Whether an EB-4 or H-1B case may keep its kind of petition (convex/lib/petitionKind.ts). False while the answer is on its way. */
export function usePetitionKindOpen(): boolean {
  return useQuery(api.myRoad.petitionKindOpen, {}) ?? false;
}
