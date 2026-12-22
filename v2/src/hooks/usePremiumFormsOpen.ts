"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/**
 * Whether an O-1, H-1B, H-2B or OPT case may keep the day its premium processing started yet (PREMIUM_FORMS_OPEN,
 * convex/lib/premiumForms.ts): false until the server says it's on, so nothing offers it while it loads or while it's off.
 */
export function usePremiumFormsOpen(): boolean {
  return useQuery(api.myRoad.premiumFormsOpen, {}) ?? false;
}
