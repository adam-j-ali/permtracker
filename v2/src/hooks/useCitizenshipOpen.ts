"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/**
 * Whether a case may keep the person's country of citizenship yet (CITIZENSHIP_OPEN, convex/lib/citizenship.ts):
 * false until the server says it's on, so nothing offers it while it loads or while it's off.
 */
export function useCitizenshipOpen(): boolean {
  return useQuery(api.citizenship.isOpen, {}) ?? false;
}
