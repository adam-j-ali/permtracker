"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/**
 * Whether a person may share their own case yet (OWN_CASE_SHARING_OPEN, convex/lib/clientCaseLinks.ts): false until
 * the server says it's on, so nothing offers it while it loads or while it's off.
 */
export function useOwnCaseSharingOpen(): boolean {
  return useQuery(api.clientCaseLinks.ownSharingOpen, {}) ?? false;
}
