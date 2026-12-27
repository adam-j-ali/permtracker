/**
 * The cases page with no cases at all. When filters match nothing, the page itself shows CaseListEmptyState in the
 * list's place, under the same filter bar, so a search that empties the list keeps the box and its focus.
 */

import type { ReactNode } from "react";

import { CaseListEmptyState } from "@/components/cases/CaseListEmptyState";
import { PageHeading } from "../../components/PageHeading";

interface NewUserEmptyStateProps {
  /** Cases shared with this account, between the title and the invitation. */
  children?: ReactNode;
  onAddCase: () => void;
  isAddingCase: boolean;
  /** Opens the import: cases from a .csv or .json file. */
  onImport?: () => void;
  /** Opens adding cases by pasting their PERM or wage request numbers: the fastest way to a full list. */
  onAddByNumber?: () => void;
}

/**
 * The page's own title, as the full list draws it, then one panel holding every way to start: adding by number first
 * (the one lime button), then one case by hand and the import. The three sat in the header beside the title and the
 * panel held a fourth, so a phone squeezed "Cases" against the buttons and broke "0 total cases" over two lines.
 */
export function NewUserEmptyState({ onAddCase, isAddingCase, onImport, onAddByNumber, children }: NewUserEmptyStateProps) {
  return (
    <div className="space-y-6">
      <PageHeading title="Cases" />
      {children}
      <CaseListEmptyState
        type="new-user"
        onAddCase={onAddCase}
        isAddingCase={isAddingCase}
        onImport={onImport}
        onAddByNumber={onAddByNumber}
      />
    </div>
  );
}
