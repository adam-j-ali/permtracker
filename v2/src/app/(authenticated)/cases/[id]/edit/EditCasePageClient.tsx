"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect } from "react";
import { useQuery } from "convex/react";
import { dropDraft, draftKey } from "@/lib/forms/caseDraft";
import Link from "next/link";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { CaseForm, type CaseFormInitialData } from "@/components/forms/CaseForm";
import { CaseFormSkeleton } from "@/components/forms/CaseFormSkeleton";
import { BreadcrumbSkeleton } from "@/components/skeletons";
import { Skeleton } from "@/components/ui/skeleton";
import { AppBreadcrumb } from "../../../components/AppBreadcrumb";
import { PageHeading } from "../../../components/PageHeading";
import { buttonVariants } from "@/components/ui/button";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import type { SectionName } from "@/hooks/useSectionState";
import { caseSubtitle, caseTitle } from "@convex/lib/caseLabel";
import { ownTitleAlone } from "@convex/lib/caseWhose";
import { editOwnCaseHref } from "@/components/cases/CaseActions";
import { pushWithProgress } from "@/lib/navigationProgress";
import { APP_PAGE_TITLE } from "@/lib/pageTitle";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";

// ============================================================================
// COMPONENTS
// ============================================================================

/**
 * Loading skeleton matching form layout
 */
/**
 * The edit page while the case loads, in the page's own frame. Shared with
 * edit/loading.tsx. Its padding, form shapes and footer match the page's, or
 * the form jumps on arrival and the footer vanishes before the real sticky
 * one slides in.
 */
export function EditPageSkeleton() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6" data-testid="edit-page-skeleton">
      <BreadcrumbSkeleton items={3} />

      {/* The title block: employer, then the position and worker line */}
      <div className="min-w-0">
        <div className="flex h-[2.025rem] items-center sm:h-[2.43rem]">
          <Skeleton variant="line" className="h-7 w-2/3 sm:h-8" />
        </div>
        <div className="mt-2 flex h-6 items-center">
          <Skeleton variant="line" className="h-4 w-1/3" />
        </div>
      </div>

      <CaseFormSkeleton />
    </div>
  );
}

/**
 * Not found state component
 */
function NotFoundState() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16">
      <div className="text-center space-y-6">
        <div className="space-y-2">
          <h1 className={APP_PAGE_TITLE}>Case not found</h1>{" "}
          <p className="text-base leading-relaxed text-muted-foreground">
            The case you&apos;re looking for doesn&apos;t exist or you don&apos;t have access.
          </p>
        </div>
        <Link href="/cases" className={buttonVariants()}>
          Back to cases
        </Link>
      </div>
    </div>
  );
}

// ============================================================================
// PAGE COMPONENT
// ============================================================================

export function EditCasePageClient() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const caseId = params.id as string;
  const initialField = (searchParams.get("field") || undefined) as keyof CaseFormData | undefined;
  const initialSection = (searchParams.get("section") || undefined) as SectionName | undefined;

  // ============================================================================
  // DATA FETCHING
  // ============================================================================

  const caseData = useQuery(api.cases.get, { id: caseId as Id<"cases"> });

  // ============================================================================
  // HANDLERS
  // ============================================================================

  /** The form has saved the case itself (useFormSubmission, edit mode) and passes back its id: go to the case. */
  const handleFormSuccess = useCallback(async () => {
    dropDraft(draftKey(caseId));
    await pushWithProgress(router, `/cases/${caseId}`);
  }, [router, caseId]);

  /**
   * Cancel handler - navigate back to case detail page
   */
  const handleCancel = useCallback(async () => {
    await pushWithProgress(router, `/cases/${caseId}`);
  }, [router, caseId]);

  // ============================================================================
  // RENDER
  // ============================================================================

  // Someone waiting on their own case edits it on the case page, in their own editor (MyCaseDetails), never in the case
  // manager's form: any link here (a card's Edit, an email, an old bookmark) opens that instead. The sample stays here.
  const onboardingSide = useOnboardingOptional()?.side ?? null;
  const ownEditor = onboardingSide === "waiting" && !!caseData && caseData.isSample !== true;
  useEffect(() => {
    if (ownEditor) router.replace(editOwnCaseHref(caseId));
  }, [ownEditor, router, caseId]);

  // Loading state
  if (caseData === undefined || ownEditor) {
    return <EditPageSkeleton />;
  }

  // Not found state
  if (caseData === null) {
    return <NotFoundState />;
  }

  // Convert Convex case data to form data (handle BigInt conversion)
  // Cast via unknown since Convex documents include extra fields (_id, _creationTime, documents)
  // that aren’t in CaseFormData. The initializeFormData helper extracts only relevant fields.
  const formData = {
    ...caseData,
    recruitmentApplicantsCount: Number(caseData.recruitmentApplicantsCount || 0),
    pwdWageAmount: caseData.pwdWageAmount !== undefined ? Number(caseData.pwdWageAmount) : undefined,
  } as unknown as CaseFormInitialData;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <AppBreadcrumb
        steps={[
          { href: "/cases", label: "Cases" },
          { href: `/cases/${caseData._id}`, label: ownTitleAlone(caseData) ?? caseTitle(caseData), isPrivate: true },
        ]}
        current="Edit"
      />

      {/* The case's names: the privacy mask blurs them. */}
      <PageHeading
        title={<span data-private>{ownTitleAlone(caseData) ?? caseTitle(caseData)}</span>}
        meta={<span data-private>{caseSubtitle(caseData)}</span>}
      />

      {/* Case Form */}
      <CaseForm
        mode="edit"
        caseId={caseId as Id<"cases">}
        initialData={formData}
        onSuccess={handleFormSuccess}
        onCancel={handleCancel}
        initialField={initialField}
        initialSection={initialSection}
      />
    </div>
  );
}
