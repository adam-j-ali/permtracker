"use client";

/**
 * The cases page of an account that keeps no case itself: any shared with it first, then the invitation. When filters match nothing, the page itself shows CaseListEmptyState in the
 * list's place, under the same filter bar, so a search that empties the list keeps the box and its focus.
 */

import { CaseListEmptyState } from "@/components/cases/CaseListEmptyState";
import { SharedWithYouView, useSharedCases } from "@/components/cases/shared/SharedWithYouList";
import { PageHeading } from "../../components/PageHeading";

interface NewUserEmptyStateProps {
  onAddCase: () => void;
  isAddingCase: boolean;
  /** Opens the import: cases from a .csv or .json file. */
  onImport?: () => void;
  /** Opens adding cases by pasting their PERM or wage request numbers: the fastest way to a full list. */
  onAddByNumber?: () => void;
  /** Working on a firm's cases as its colleague: their reminders go to the account holder. */
  colleague?: boolean;
  /** Someone waiting on their own case, whose menu calls this page "Your cases". */
  waiting?: boolean;
}

/**
 * The page's own title, as the full list draws it, then one panel holding every way to start: adding by number first
 * (the one lime button), then one case by hand and the import. The three sat in the header beside the title and the
 * panel held a fourth, so a phone squeezed "Cases" against the buttons and broke "0 total cases" over two lines.
 */
export function NewUserEmptyState({ onAddCase, isAddingCase, onImport, onAddByNumber, colleague = false, waiting = false }: NewUserEmptyStateProps) {
  const own = useSharedCases() ?? [];
  const shared = colleague ? [] : own;
  return (
    <div className="space-y-6">
      <PageHeading title={waiting ? "Your cases" : "Cases"} />
      {shared.length > 0 ? <SharedWithYouView items={shared} /> : null}
      <CaseListEmptyState
        type="new-user"
        onAddCase={onAddCase}
        isAddingCase={isAddingCase}
        onImport={onImport}
        onAddByNumber={onAddByNumber}
        besideShared={shared.length > 0}
        colleague={colleague}
        waiting={waiting}
      />
    </div>
  );
}
