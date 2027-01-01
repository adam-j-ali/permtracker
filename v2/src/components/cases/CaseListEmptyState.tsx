/**
 * CaseListEmptyState Component
 * Empty state for case list with different messages.
 *
 * Variants:
 * - new-user: No cases at all. With `onAddByNumber` it leads with adding cases by number (the one lime button), then
 *   one case by hand and, with `onImport`, the import; without it, one "Add your first case".
 * - no-results: Filtered results empty (shows "No cases match your filters")
 *
 * Both are drawn by EmptyScreen, the calendar's and the timeline's empty screen too.
 */

import { ListNumbersIcon, PlusIcon, UploadSimpleIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@/components/ui/button";
import { EmptyScreen } from "@/components/ui/empty-screen";
import { GreenCardCollage } from "@/components/greenCard/GreenCardCollage";
import { CasesCollage } from "@/components/greenCard/PageCollages";

// ============================================================================
// TYPES
// ============================================================================

interface CaseListEmptyStateProps {
  /** The Closed tab is open, which sets the stage itself. */
  closedTab?: boolean;
  type: "new-user" | "no-results";
  /** Cases shared with this account are listed above, so "No cases yet" would be untrue. */
  besideShared?: boolean;
  /** On a firm's cases as its colleague: the reminders go to the account holder. */
  colleague?: boolean;
  /** Someone waiting on their own green card: the picture is their road, not a list of cases. */
  waiting?: boolean;
  onAddCase?: () => void;
  /** The add-a-case button shows its spinner while the form opens. */
  isAddingCase?: boolean;
  /** Opens adding cases by pasting PERM or wage request numbers: the panel leads with it. */
  onAddByNumber?: () => void;
  /** Opens the import: cases from a .csv or .json file. */
  onImport?: () => void;
  onClearFilters?: () => void;
  /** The list shows one person's cases on the team (`words`), or nobody's (null): the way back to everyone's. */
  whose?: { words: string | null; onShowAll: () => void };
}

/** The empty screen's title for someone whose only cases are shared with them. */
export const OWN_CASE_TOO = "Have a case of your own too?";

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
  besideShared = false,
  colleague = false,
  waiting = false,
  whose,
}: CaseListEmptyStateProps) {
  const where = colleague ? "here and on this calendar" : "here, on your calendar and in your reminders";
  if (type === "new-user") {
    return (
      <EmptyScreen
        testId="empty-state-new-user"
        picture="folder"
        preview={waiting ? <GreenCardCollage /> : <CasesCollage />}
        title={besideShared ? OWN_CASE_TOO : "No cases yet"}
        line={
          onAddByNumber
            ? `Paste their DOL case numbers and each case fills in from DOL’s record. The deadlines then show ${where}.`
            : besideShared
              ? "A case you add is yours to edit, with its deadlines on your calendar and in your reminders."
              : `Add a case and its deadlines appear ${where}.`
        }
      >
        {onAddByNumber ? (
          <Button onClick={onAddByNumber}>
            <ListNumbersIcon className="size-4" aria-hidden="true" />
            Add cases by number
          </Button>
        ) : null}{" "}
        <Button
          variant={onAddByNumber ? "outline" : "default"}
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
            besideShared ? "Add a case" : colleague ? "Add the first case" : "Add your first case"
          )}
        </Button>{" "}
        {onImport ? (
          <Button variant="outline" onClick={onImport}>
            <UploadSimpleIcon className="size-4" aria-hidden="true" />
            Import cases
          </Button>
        ) : null}
      </EmptyScreen>
    );
  }

  // type === "no-results"
  return (
    <EmptyScreen
      testId="empty-state-no-results"
      title={closedTab ? "No closed cases to show" : "No cases match these filters"}
      line={
        closedTab
          ? "The Closed tab lists closed cases only, so a stage picked on another tab doesn't apply here. Pick All to filter by stage, or clear the filters."
          : whose
            ? `This list shows only the cases ${whose.words === null ? "nobody has yet" : whose.words === "You" ? "you have" : `${whose.words} has`}.`
            : "Clear them to see every case again."
      }
    >
      {whose ? <Button onClick={whose.onShowAll}>Show everyone&rsquo;s</Button> : null}{" "}
      <Button onClick={onClearFilters} variant="outline">
        Clear filters
      </Button>
    </EmptyScreen>
  );
}
