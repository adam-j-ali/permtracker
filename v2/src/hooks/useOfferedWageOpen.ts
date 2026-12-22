"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/** Whether a case may keep the offered wage yet (OFFERED_WAGE_OPEN, convex/lib/offeredWage.ts): false until the server says so. */
export function useOfferedWageOpen(): boolean {
  return useQuery(api.myRoad.offeredWageOpen, {}) ?? false;
}
