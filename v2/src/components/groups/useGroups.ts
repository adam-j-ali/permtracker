"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { handleOperationError } from "@/lib/errors";

/** Groups are the managing side's: an account for a person's own case shows none. */
export function useGroupsShown(): boolean {
  return useOnboardingOptional()?.side !== "waiting";
}

/** The account's groups with their counts (convex/groups.ts): with a case, that case's account. */
export function useGroupNames(caseId?: Id<"cases">): readonly { name: string; count: number }[] {
  return useQuery(api.groups.names, caseId ? { caseId } : {}) ?? [];
}

/** Put cases into a group or take them out of one, saying why when it can't. Answers null on a failure. */
export function useChangeGroups() {
  const change = useMutation(api.groups.change);
  const [busy, setBusy] = useState(false);
  const run = async (ids: Id<"cases">[], what: { add: string } | { remove: string }) => {
    setBusy(true);
    try {
      return await change({ ids, ...what });
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn't change the groups. Try again." });
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { change: run, busy };
}
