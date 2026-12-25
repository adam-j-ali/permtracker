/**
 * CaseListEmptyState Component
 * Empty state for case list with different messages.
 *
 * Variants:
 * - new-user: No cases at all. With `onAddByNumber` it leads with adding cases by number (the one lime button), then
 *   one case by hand and, with `onImport`, the import; without it, one "Add your first case".
 * - no-results: Filtered results empty (shows "No cases match your filters")
 *
 * Design: a title, one sentence, the ways in. A new account's empty list also shows a small drawing (an empty desk
 * tray), decorative above the title.
 */

import { ListNumbersIcon, PlusIcon, UploadSimpleIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@/components/ui/button";
import { BoldPicture } from "@/components/ui/bold-picture";
import { SECTION_TITLE } from "@/lib/pageTitle";

// ============================================================================
// TYPES
// ============================================================================

interface CaseListEmptyStateProps {
  /** The Closed tab is open, which sets the stage itself. */
  closedTab?: boolean;
  type: "new-user" | "no-results";
  onAddCase?: () => void;
  /** The add-a-case button shows its spinner while the form opens. */
  isAddingCase?: boolean;
  /** Opens adding cases by pasting PERM or wage request numbers: the panel leads with it. */
  onAddByNumber?: () => void;
  /** Opens the import: cases from a .csv or .json file. */
  onImport?: () => void;
  onClearFilters?: () => void;
}

// ============================================================================
// COMPONENT
// ============================================================================

export function CaseListEmptyState({
  type,
  onAddCase,
  isAddingCase = false,
  onAddByNumber,
  onImport,
  onClearFilters,
  closedTab = false,
}: CaseListEmptyStateProps) {
  if (type === "new-user") {
    return (
      <div
        data-testid="empty-state-new-user"
        className="flex flex-col items-center justify-center bg-tint px-5 py-12 text-center border-2 shadow-hard border-border sm:px-6 sm:py-16"
      >
        <BoldPicture name="folder" framed className="mb-4 w-40" />{" "}
        <h2 className={`mb-2 ${SECTION_TITLE}`}>No cases yet</h2>{" "}
        <p className="text-muted-foreground max-w-md mb-6">
          {onAddByNumber
            ? "Paste their DOL case numbers and each case fills in from DOL’s record. Its deadlines then show here, on your calendar and in your reminders."
            : "Add a case and its deadlines appear here, on your calendar and in your reminders."}
        </p>{" "}
        {/* Full width and stacked on a phone, one row from sm up. */}
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-center">
          {onAddByNumber ? (
            <Button className="h-11" onClick={onAddByNumber}>
              <ListNumbersIcon className="size-4" aria-hidden="true" />
              Add cases by number
            </Button>
          ) : null}{" "}
          <Button
            variant={onAddByNumber ? "outline" : "default"}
            className="h-11"
            onClick={onAddCase}
            loading={isAddingCase}
            loadingText="Adding..."
          >
            {onAddByNumber ? (
              <>
                <PlusIcon className="size-4" aria-hidden="true" />
                Add a case
              </>
            ) : (
              "Add your first case"
            )}
          </Button>{" "}
          {onImport ? (
            <Button variant="outline" className="h-11" onClick={onImport}>
              <UploadSimpleIcon className="size-4" aria-hidden="true" />
              Import cases
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  // type === "no-results"
  return (
    <div
      data-testid="empty-state-no-results"
      className="flex flex-col items-center justify-center bg-tint px-6 py-16 border-2 shadow-hard border-border"
    >
      <h2 className={`mb-2 ${SECTION_TITLE}`}>
        {closedTab ? "No closed cases to show" : "No cases match these filters"}
      </h2>{" "}
      <p className="text-muted-foreground text-center max-w-md mb-6">
        {closedTab
          ? "The Closed tab lists closed cases only, so a stage picked on another tab doesn't apply here. Pick All to filter by stage, or clear the filters."
          : "Clear them to see every case again."}
      </p>

      <Button onClick={onClearFilters} variant="outline">
        Clear filters
      </Button>
    </div>
  );
}
