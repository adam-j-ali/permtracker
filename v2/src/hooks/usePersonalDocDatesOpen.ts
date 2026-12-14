"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/**
 * Whether the days a passport, an I-94 and a visa stamp end may be kept yet (PERSONAL_DOC_DATES_OPEN,
 * convex/lib/personalDocDates.ts): false until the server says it's on, so nothing offers them while it loads or while
 * it's off.
 */
export function usePersonalDocDatesOpen(): boolean {
  return useQuery(api.personalDocDates.isOpen, {}) ?? false;
}
