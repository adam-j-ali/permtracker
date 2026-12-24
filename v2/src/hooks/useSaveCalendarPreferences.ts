"use client";

import { useCallback } from "react";
import { useMutation } from "convex/react";
import { api } from "@convex/_generated/api";
import { handleOperationError } from "@/lib/errors";

/**
 * Saves what the calendar shows: hidden cases and date kinds, completed and closed cases. The change shows at once; a save
 * that fails puts it back, says so, and rejects, so a caller with a dialog open can keep it open.
 */
export function useSaveCalendarPreferences() {
  const save = useMutation(api.calendar.updateCalendarPreferences).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.calendar.getCalendarPreferences, {});
    if (!current) return;
    store.setQuery(api.calendar.getCalendarPreferences, {}, {
      ...current,
      ...(args.hiddenCases !== undefined ? { hiddenCases: args.hiddenCases } : {}),
      ...(args.hiddenDeadlineTypes !== undefined ? { hiddenDeadlineTypes: args.hiddenDeadlineTypes } : {}),
      ...(args.showCompleted !== undefined ? { showCompleted: args.showCompleted } : {}),
      ...(args.showClosed !== undefined ? { showClosed: args.showClosed } : {}),
    });
  });
  return useCallback(
    async (args: Parameters<typeof save>[0]) => {
      try {
        await save(args);
      } catch (error) {
        handleOperationError(error, {
          userMessage: "Couldn’t save the calendar filter. Try again.",
          context: { operation: "updateCalendarPreferences" },
        });
        throw error;
      }
    },
    [save],
  );
}
