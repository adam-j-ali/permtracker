
"use client";

import { shownWorker } from "@convex/lib/caseLabel";
import { ClipboardTextIcon } from "@phosphor-icons/react";

import { useRouter } from "next/navigation";
import { useState, useCallback, useMemo } from "react";
import { useMutation, useConvex } from "convex/react";
import { analytics } from "@/lib/analytics";
import { dropDraft, draftKey } from "@/lib/forms/caseDraft";
import { toast } from "@/lib/toast";
import { captureError } from "@/lib/sentry";
import { api } from "@convex/_generated/api";
import { CarriedCaseCard } from "@/components/dashboard/CarriedCaseCard";
import { CaseForm } from "@/components/forms/CaseForm";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { NewCaseHeading } from "./NewCaseHeading";
import { CarriedDatesNote } from "./CarriedDatesNote";
import { useCarriedDates } from "@/hooks/useCarriedDates";
import { forgetCarried } from "@/lib/carriedCase";
import { carriedCaseFields } from "@/lib/carriedCaseFields";
import { dolCarriedFields } from "@/lib/dolCarried";
import { useDolCarry } from "@/hooks/useDolCarry";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import type { Id } from "@convex/_generated/dataModel";
import { pushWithProgress } from "@/lib/navigationProgress";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import NewCaseLoading from "./loading";
import { AddToMyRoad } from "@/components/dashboard/AddToMyRoad";

// ============================================================================
// COMPONENT
// ============================================================================

export function AddCasePageClient() {
  // Someone waiting on their own green card has one road: a new number goes on it, never into a second case made with
  // the case form, which the green card home, calendar and timeline wouldn't read as theirs.
  const onboarding = useOnboardingOptional();
  const side = onboarding?.side ?? null;
  if (side === "waiting") return <WaitingAddCase />;
  // Until the account says which side it's on, the form's outline: a case form drawn first took typing it then threw away.
  if (onboarding && side === null) return <NewCaseLoading />;
  return <ManagingAddCase />;
}

/** The waiting side's "Add a case": the road's own number box, a number brought from a lookup already in it, and the dates brought from the deadline calculator above it. */
function WaitingAddCase() {
  const { record: dolRecord } = useDolCarry();
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <NewCaseHeading waiting />{" "}
      <CarriedCaseCard />{" "}
      <AddToMyRoad initialNumber={dolRecord?.caseNumber ?? ""} offerOpen />
    </div>
  );
}

function ManagingAddCase() {
  const router = useRouter();
  const convex = useConvex();

  // ============================================================================
  // STATE
  // ============================================================================

  const [pendingFormData, setPendingFormData] = useState<CaseFormData | null>(null);
  const [showDuplicateDialog, setShowDuplicateDialog] = useState(false);
  const [duplicateCaseId, setDuplicateCaseId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [showCheckFailedDialog, setShowCheckFailedDialog] = useState(false);

  // ============================================================================
  // CONVEX MUTATIONS
  // ============================================================================

  const createMutation = useMutation(api.cases.create);

  // Dates brought from the public deadline calculator (src/lib/carriedCase.ts)
  // fill the form; `key` remounts it once they're read after hydration.
  const { dates: carried, key: carriedKey } = useCarriedDates();
  // A public case page's "Add to my cases" (src/lib/dolCarried.ts): DOL's public record of the case.
  const { record: dolRecord, key: dolKey } = useDolCarry();
  const carriedInitial = useMemo(() => {
    const fromCalculator = carried ? carriedCaseFields(carried) : undefined;
    const fromDol = dolRecord ? dolCarriedFields(dolRecord) : undefined;
    return fromCalculator || fromDol ? { ...fromDol, ...fromCalculator } : undefined;
  }, [carried, dolRecord]);

  // ============================================================================
  // HANDLERS
  // ============================================================================

  /**
   * Create the case (called after duplicate check passes or user confirms override)
   * @param formData - The form data to create the case with
   * @param duplicateOf - Optional: if creating despite duplicate warning, this is the existing case ID
   */
  const createCase = useCallback(
    async (formData: CaseFormData, duplicateOf?: Id<"cases">) => {
      setIsCreating(true);
      try {
        const caseId = await createMutation({
          ...formData,
          // Ensure all required Convex fields are present
          employerName: formData.employerName,
          beneficiaryIdentifier: formData.beneficiaryIdentifier,
          positionTitle: formData.positionTitle,
          caseStatus: formData.caseStatus,
          progressStatus: formData.progressStatus,
          // Track duplicate relationship if user chose to create anyway
          duplicateOf,
        });

        analytics.capture("case_created", {
          case_id: caseId,
          is_duplicate_override: !!duplicateOf,
          from_calculator: Boolean(carried),
          from_public_case: Boolean(dolRecord),
        });
        if (carried) forgetCarried();
        dropDraft(draftKey(undefined));
        toast.success("Case created");
        await pushWithProgress(router, `/cases/${caseId}`);
      } catch (error) {
        console.error("Failed to create case:", error);
        captureError(error);
        const errorMessage = error instanceof Error ? error.message : "Unknown error";
        if (errorMessage.includes("network") || errorMessage.includes("Network")) {
          toast.error("Couldn’t reach us. Check your connection and try again.");
        } else if (errorMessage.includes("permission") || errorMessage.includes("Permission") || errorMessage.includes("unauthorized")) {
          toast.error("You don’t have permission to create cases.");
        } else if (errorMessage.includes("validation") || errorMessage.includes("Validation")) {
          toast.error("Something you typed couldn’t be saved. Check the form and try again.");
        } else {
          toast.error("Couldn’t create the case. Try again.");
        }
      } finally {
        setIsCreating(false);
      }
    },
    [createMutation, router, carried, dolRecord]
  );

  /**
   * Check for duplicates before creating the case.
   * In add mode, CaseForm passes the full form data (not just case ID).
   */
  const handleFormSuccess = useCallback(
    async (formDataOrId: CaseFormData | Id<"cases">) => {
      // In add mode, we receive CaseFormData (not Id<"cases">)
      // The CaseForm component passes formData for add mode, caseId for edit mode
      const formData = formDataOrId as CaseFormData;
      // Check for duplicate (same employer + beneficiary)
      try {
        const result = await convex.query(api.cases.checkDuplicates, {
          cases: [
            {
              employerName: formData.employerName,
              beneficiaryIdentifier: formData.beneficiaryIdentifier,
            },
          ],
        });

        if (result.duplicates.length > 0) {
          // Duplicate found - show warning dialog
          setPendingFormData(formData);
          setDuplicateCaseId(result.duplicates[0]!.existingCaseId);
          setShowDuplicateDialog(true);
          analytics.capture("case_duplicate_detected", {
            existing_case_id: result.duplicates[0]!.existingCaseId,
          });
        } else {
          // No duplicate - proceed with create
          await createCase(formData);
        }
      } catch (error) {
        console.error("Failed to check for duplicates:", error);
        captureError(error);
        // On error checking duplicates, warn user and ask for confirmation
        toast.warning("Couldn’t check whether you already have this case");
        setPendingFormData(formData);
        setShowCheckFailedDialog(true);
      }
    },
    [convex, createCase]
  );

  /**
   * User confirmed to create anyway despite duplicate
   */
  const handleConfirmDuplicate = useCallback(async () => {
    if (!pendingFormData) return;

    setShowDuplicateDialog(false);
    analytics.capture("case_created_despite_duplicate", {
      existing_case_id: duplicateCaseId,
    });
    // Pass the existing case ID so we can track the duplicate relationship
    await createCase(pendingFormData, duplicateCaseId as Id<"cases"> | undefined);
    setPendingFormData(null);
    setDuplicateCaseId(null);
  }, [pendingFormData, createCase, duplicateCaseId]);

  /**
   * User canceled duplicate creation
   */
  const handleCancelDuplicate = useCallback(() => {
    setShowDuplicateDialog(false);
    setPendingFormData(null);
    setDuplicateCaseId(null);
  }, []);

  /**
   * User confirmed to create despite duplicate check failure
   */
  const handleConfirmCheckFailed = useCallback(async () => {
    if (!pendingFormData) return;

    setShowCheckFailedDialog(false);
    await createCase(pendingFormData);
    setPendingFormData(null);
  }, [pendingFormData, createCase]);

  /**
   * User canceled creation after duplicate check failure
   */
  const handleCancelCheckFailed = useCallback(() => {
    setShowCheckFailedDialog(false);
    setPendingFormData(null);
  }, []);

  /**
   * Cancel form - navigate back to cases list
   */
  const handleCancel = useCallback(() => {
    pushWithProgress(router, "/cases");
  }, [router]);

  // ============================================================================
  // RENDER
  // ============================================================================

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <NewCaseHeading />

      {carried ? <CarriedDatesNote dates={carried} /> : null}
      {dolRecord ? (
        <div className="mb-4 flex items-start gap-3 border-2 border-border bg-tint p-4" role="note">
          <ClipboardTextIcon className="mt-0.5 size-5 shrink-0 text-primary-text" aria-hidden="true" />{" "}
          <p className="text-sm leading-relaxed">
            Filled from DOL&apos;s public record of <span data-private>{dolRecord.caseNumber}</span>. Check each field, add
            what DOL&apos;s record doesn&apos;t hold, and save.
          </p>
        </div>
      ) : null}

      {/* Case Form */}
      <CaseForm
        key={`${carriedKey}${dolKey}`}
        mode="add"
        initialData={carriedInitial}
        onSuccess={handleFormSuccess}
        onCancel={handleCancel}
      />

      {/* Duplicate Warning Dialog */}
      <Dialog open={showDuplicateDialog} onOpenChange={setShowDuplicateDialog}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Duplicate case detected</DialogTitle>
            <DialogDescription>
              A case already exists for{" "}
              <strong data-private>{pendingFormData?.employerName}</strong> /{" "}
              <strong data-private>{shownWorker(pendingFormData?.beneficiaryIdentifier)}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <p className="text-sm text-muted-foreground">
              Two copies of one case are easy to mix up.
              {duplicateCaseId && (
                <>
                  {" "}
                  You can{" "}
                  {/* A new tab, so the case typed here stays on screen (an in-tab move would lose it). */}
                  <a
                    href={`/cases/${duplicateCaseId}`}
                    target="_blank"
                    rel="noopener"
                    className="text-primary-text underline font-medium"
                  >
                    view the existing case (opens in a new tab)
                  </a>{" "}
                  or create a new one anyway.
                </>
              )}
            </p>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={handleCancelDuplicate}
              disabled={isCreating}
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirmDuplicate}
              loading={isCreating}
              loadingText="Creating..."
              disabled={isCreating}
            >
              Create anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Duplicate Check Failed Warning Dialog */}
      <Dialog open={showCheckFailedDialog} onOpenChange={setShowCheckFailedDialog}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Couldn’t check for duplicates</DialogTitle>
            <DialogDescription>
              We couldn’t check whether you already have a case for{" "}
              <strong data-private>{pendingFormData?.employerName}</strong> /{" "}
              <strong data-private>{shownWorker(pendingFormData?.beneficiaryIdentifier)}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <p className="text-sm text-muted-foreground">
              This could be due to a network issue. Proceeding may create a duplicate case
              if one already exists. Do you want to continue?
            </p>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={handleCancelCheckFailed}
              disabled={isCreating}
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirmCheckFailed}
              loading={isCreating}
              loadingText="Creating..."
              disabled={isCreating}
            >
              Create anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
