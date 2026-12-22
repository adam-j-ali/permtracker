"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";

/** Whether the case form may keep a half-entered case in the tab yet (CASE_DRAFTS_OPEN, convex/lib/caseDrafts.ts): false until the server says so. */
export function useCaseDraftsOpen(): boolean {
  return useQuery(api.myRoad.caseDraftsOpen, {}) ?? false;
}
