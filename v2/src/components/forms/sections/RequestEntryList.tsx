"use client";

import { useMemo, useCallback } from "react";
import { useWatch } from "react-hook-form";
import { PlusIcon, WarningCircleIcon as AlertCircle } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { RequestEntry, requestCopy } from "./RequestEntry";
import { useFormSectionContextOptional } from "@/components/forms/useCaseFormSection";
import { useRequestEntryArray, useRequestFacts, type RequestKind, type RequestListEntry } from "@/components/forms/CaseFormContext";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import { LATER_DECISIONS_OPEN } from "@convex/lib/laterDecisions";
import { dolRequestsLeft, requestsLeft, rfeFormOf, type ISODateString, type RfeEntryForm } from "@/lib/perm";

/** The most entries of one kind a case holds; the add button says so when it stops. */
const REQUEST_ENTRIES_MAX = 50;

// ============================================================================
// TYPES
// ============================================================================

export interface RequestEntryListProps {
  /**
   * Which kind of request the list holds
   */
  kind: RequestKind;

  /**
   * For an RFE list, the form whose requests it holds (rfeForms.ts): it shows, adds and removes that form's only.
   */
  form?: RfeEntryForm;

  /**
   * Min date for received dates (the day after the filing the requests follow)
   */
  minReceivedDate?: string;

  /**
   * Max date for received dates
   */
  maxReceivedDate?: string;

  /**
   * Whether received date field is disabled (missing filing date)
   */
  receivedDisabled?: {
    disabled: boolean;
    reason?: string;
  };

  /**
   * With nothing recorded, only the "Add" button shows: for a list most cases never use.
   */
  quietWhenEmpty?: boolean;
}

// ============================================================================
// HELPERS
// ============================================================================

/**
 * Check if an entry is active (does not have a submitted date).
 * An entry without responseSubmittedDate blocks adding new entries,
 * regardless of whether other fields are filled.
 */
function isActiveEntry(entry: RequestListEntry): boolean {
  return !entry.responseSubmittedDate;
}

/**
 * Compute the sorted order of entries (returns their indices in the case's whole array).
 * Only changes when sorting-relevant data changes (count, completion, createdAt).
 */
function computeSortOrder(entries: RequestListEntry[]): number[] {
  return [...entries]
    .sort((a, b) => {
      const aActive = isActiveEntry(a);
      const bActive = isActiveEntry(b);

      // Active entries first
      if (aActive && !bActive) return -1;
      if (!aActive && bActive) return 1;

      // Then by createdAt descending (newest first)
      return b.createdAt - a.createdAt;
    })
    .map((entry) => entry.index);
}

/**
 * Generate a sort key based on entry count, places and completion states.
 * Only changes when entries are added/removed, move in the whole array (the other form's list removed one before
 * them), or completion status changes.
 */
function getSortKey(entries: RequestListEntry[]): string {
  const completionStates = entries
    .map((e) => `${e.key}@${e.index}:${e.responseSubmittedDate ? "1" : "0"}`)
    .join(",");
  return `${entries.length}|${completionStates}`;
}

// ============================================================================
// COMPONENT
// ============================================================================

/**
 * RequestEntryList Component
 *
 * Manages a case's RFI or RFE entries using react-hook-form's useFieldArray.
 * An RFE list names its form: the I-140 section's holds the I-140's requests, the green card section's the I-485's,
 * and neither shows, edits or removes the other's.
 *
 * Features:
 * - Add button (disabled while an entry of the list has no submitted date)
 * - Active entries first, then newest first
 *
 * Each RequestEntry uses useWatch internally for field subscriptions,
 * so the list only re-renders when entries are added or removed, or when an
 * entry's completion changes.
 *
 * @example
 * ```tsx
 * <RequestEntryList
 *   kind="rfi"
 *   minReceivedDate={formData.eta9089FilingDate}
 *   maxReceivedDate={formData.pwdExpirationDate}
 * />
 * ```
 */
export function RequestEntryList({
  kind,
  form,
  minReceivedDate,
  maxReceivedDate,
  receivedDisabled,
  quietWhenEmpty = false,
}: RequestEntryListProps) {
  const { label, name, agency } = requestCopy(kind, form);
  const own = useFormSectionContextOptional()?.side === "own";
  const adds = `${label}${kind === "rfe" && LATER_DECISIONS_OPEN ? " or notice" : ""}`;
  const words = own
    ? { add: `Add a question from ${agency}`, wait: "Add the day this one was answered before you add another." }
    : { add: `Add ${adds}`, wait: `Submit or remove existing ${label} first` };
  const { entries, total, addEntry, removeEntry } = useRequestEntryArray(kind, form);
  const onForm = kind === "rfe" && form ? form : null;

  // Watch live form values to detect completion status changes.
  // useFieldArray's `fields` only contains default/initial values and doesn’t update
  // when setValue is called on individual fields (like responseSubmittedDate).
  const watchedEntries = useWatch<CaseFormData, `${RequestKind}Entries`>({ name: `${kind}Entries` });

  // An active entry of this list's own, from the LIVE watched values: one open request per form.
  // One its form's decision ended doesn't hold up the next (openRequests.ts).
  const facts = useRequestFacts();
  const ofForm = (watchedEntries ?? []).filter((e) => !!e && (!onForm || rfeFormOf(e as { form?: string }) === onForm));
  const hasActiveEntry = (kind === "rfi" ? dolRequestsLeft(facts, ofForm) : requestsLeft(facts, ofForm)).some((e) => !e.responseSubmittedDate);

  // Generate a sort key that only changes when sorting-relevant data changes
  // This prevents re-sorting on every keystroke
  const sortKey = useMemo(() => getSortKey(entries), [entries]);

  // Compute sort order (array of indices) - only recomputes when sortKey changes
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sortedIndices = useMemo(() => computeSortOrder(entries), [sortKey]);

  /**
   * Add a new entry
   */
  const handleAdd = useCallback(() => {
    addEntry({
      receivedDate: "" as ISODateString,
      responseDueDate: "" as ISODateString,
      responseSubmittedDate: undefined,
    });
  }, [addEntry]);

  /**
   * Remove an entry by its index in the whole array
   * Note: useFieldArray automatically clears errors for removed entries!
   */
  const handleRemove = useCallback(
    (index: number) => {
      removeEntry(index);
    },
    [removeEntry]
  );

  return (
    <div className="space-y-4">
      {/* Add Button */}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAdd}
          disabled={hasActiveEntry || total >= REQUEST_ENTRIES_MAX}
          className="gap-1.5"
        >
          <PlusIcon className="h-4 w-4" />
          <KeepWhole>{words.add}</KeepWhole>
        </Button>

        {hasActiveEntry && (
          <div className="flex items-center gap-1.5 text-sm text-muted-foreground" title={own ? undefined : `Add a response submitted date to the existing ${label} before adding another`}>
            <AlertCircle className="h-4 w-4" />
            <span>{keepWhole(words.wait)}</span>
          </div>
        )}

        {!hasActiveEntry && total >= REQUEST_ENTRIES_MAX && (
          <p className="text-sm font-semibold text-foreground" role="status">
            {REQUEST_ENTRIES_MAX}{` ${requestCopy(kind).label}s is the most a case can hold. Remove one to add another.`}
          </p>
        )}
      </div>

      {/* Entry List: each entry reads and writes at its own index in the whole array */}
      <>
        {sortedIndices.map((originalIndex) => {
          const entry = entries.find((e) => e.index === originalIndex);
          if (!entry) return null;

          return (
            <div
              key={entry.key}
            >
              <RequestEntry
                kind={kind}
                form={form}
                index={originalIndex}
                minReceivedDate={minReceivedDate}
                maxReceivedDate={maxReceivedDate}
                receivedDisabled={receivedDisabled}
                onRemove={handleRemove}
              />
            </div>
          );
        })}
      </>

      {/* Empty State */}
      {entries.length === 0 && !quietWhenEmpty && (
        <div className="border-2 border-dashed border-border p-6 text-center">
          <p className="text-sm text-muted-foreground">
            {keepWhole(`No ${label}s recorded. Click "Add ${adds}" to track a ${name} from ${agency}.`)}
          </p>
        </div>
      )}
    </div>
  );
}
