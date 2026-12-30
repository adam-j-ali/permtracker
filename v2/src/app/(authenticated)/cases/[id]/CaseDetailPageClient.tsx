"use client";

import { groupsOf } from "@convex/lib/groups";
import { formatCaseStatus, formatProgressStatus } from "@convex/lib/notificationHelpers";
import { use, useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import { casesViewHref } from "@/lib/cases/casesView";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useMutation } from "convex/react";
import Link from "next/link";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { ArchiveIcon, ArrowCounterClockwiseIcon, ArrowLeftIcon, BookmarkSimpleIcon, CalendarBlankIcon, CalendarCheckIcon, CalendarSlashIcon, ChartBarHorizontalIcon, DotsThreeVerticalIcon, PencilSimpleIcon, PrinterIcon, TrashIcon } from "@phosphor-icons/react";
import { Badge, ToneBadge } from "@/components/ui/badge";
import { keepWhole } from "@/components/ui/keep-whole";
import { caseRoadView, nowStepLabel } from "@/lib/caseRoadView";
import { CaseNameEditor } from "@/components/cases/detail/CaseNameEditor";
import { Button, buttonVariants } from "@/components/ui/button";
import { AppBreadcrumb } from "../../components/AppBreadcrumb";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CaseStageBadge } from "@/components/status/case-stage-badge";
import { normaliseCaseNumber } from "@/lib/caseNumberShape";
import { LiveStatusChip } from "@/components/cases/LiveStatusChip";
import { ProgressStatusBadge } from "@/components/status/progress-status-badge";
import { CaseDetailTabs, TabPanel, tabsHiddenFor } from "@/components/cases/detail/CaseDetailTabs";
import { caseTabPath, isTabId, type TabId } from "@/lib/cases/caseTabs";
import { OverviewTab } from "@/components/cases/detail/OverviewTab";
import { PersonCasesCard } from "@/components/cases/detail/PersonCasesCard";
import { ClientRoad } from "@/components/cases/detail/ClientRoad";
import { UnsavedEdits, useLeaveTab } from "@/components/cases/detail/UnsavedEdits";
import { MyCaseDetails } from "@/components/cases/detail/MyCaseDetails";
import { SavedAccountSection } from "@/components/cases/detail/SavedAccountSection";
import { CaseEstimateSection } from "@/components/cases/detail/CaseEstimateSection";
import { HouseholdCard } from "@/components/cases/detail/HouseholdCard";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { CaseEmployerLine, useEmployerPage } from "@/components/cases/detail/CaseEmployerLine";
import { onTimeline } from "@convex/lib/timelineShow";
import { CaseTodos } from "@/components/todos/CaseTodos";
import { permNumberOf } from "@/lib/cases/dolFilingDay";
import { CertificationDayHint } from "@/components/cases/detail/CertificationDayHint";
import { AppointmentCalendarAsk } from "@/components/cases/detail/AppointmentCalendarAsk";
import { FilingDayOffer } from "@/components/cases/detail/FilingDayOffer";
import { ClosureHint, caseClosureHint } from "@/components/cases/detail/ClosureHint";
import { NotLegalAdviceNotice } from "@/components/legal/NotLegalAdviceNotice";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import { handleOperationError } from "@/lib/errors";
import { validateDocumentFile } from "@/lib/documents/validation";
import { useDerivedDates } from "@/hooks/useDerivedDates";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import { usePageContextUpdater } from "@/lib/ai/page-context";
import { useIsMobile } from "@/hooks/useIsMobile";
import { usePremiumFormsOpen } from "@/hooks/usePremiumFormsOpen";
import { usePetitionKindOpen } from "@/hooks/usePetitionKindOpen";
import { useStepDetailsOpen } from "@/hooks/useStepDetailsOpen";
import { useH2AppealOpen, useWorkVisaDetailsOpen } from "@/hooks/useWorkVisaDetailsOpen";
import { eta9089Filed } from "@convex/lib/perm/filed";
import { familyFollowsCase, PERSONAL_ONLY_BASES } from "@convex/lib/perm/greenCard";
import { caseBasisOf, caseRoadOf, caseTypeOf, isRecruitmentComplete, petitionFormOf, shownProgress } from "@/lib/perm";
import { CaseReceiptsCard } from "@/components/cases/detail/CaseReceiptsCard";
import { WorkVisaOverview } from "@/components/cases/detail/WorkVisaOverview";
import { Ac21Card } from "@/components/cases/detail/Ac21Card";
import { EmployerRecordCard } from "@/components/cases/detail/EmployerRecordCard";
import { readerToday } from "@/lib/readerToday";
import type { CaseDetailData } from "@/components/cases/detail/case-detail-types";
import { formatDeadlineDate } from "@/components/cases/case-card.utils";
import { caseWriteErrorMessage } from "@/lib/caseWriteErrors";
import { DeleteCaseDialog } from "@/components/cases/DeleteCaseDialog";
import {
  MAX_DOCUMENTS_PER_CASE,
  MAX_DOCUMENT_NAME_LENGTH,
  DOCUMENT_CAP_MESSAGE,
  type DocumentCategory,
} from "@/lib/documents";
import { caseSubtitle, caseTitle } from "@convex/lib/caseLabel";
import { WhoHasItMenu } from "@/components/team/WhoHasIt";
import { CaseGroups } from "@/components/groups/CaseGroups";
import { caseNameAlone, isOwnCaseMarked, ownTitleAlone } from "@convex/lib/caseWhose";
import { CasePrintSheet } from "@/components/cases/detail/CasePrintSheet";
import { usePrintSheet } from "@/components/ui/print-sheet";
import { pushWithProgress } from "@/lib/navigationProgress";
import { APP_PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { useCaseDeletedToast } from "@/hooks/useCaseDeletedToast";
import { holdClearance } from "@/lib/net/clearance";
import { whenIdle } from "@/lib/whenIdle";

// ============================================================================
// THE OTHER SECTIONS
// ============================================================================

// The overview is the page's first screen. The other sections' scripts are fetched once the case has drawn (and at once
// for the section the address names), so a tap finds them here.
const TAB_SCRIPTS = {
  recruitment: () => import("@/components/cases/detail/RecruitmentTab"),
  eta9089: () => import("@/components/cases/detail/ETA9089Tab"),
  i140: () => import("@/components/cases/detail/I140Tab"),
  greenCard: () => import("@/components/cases/detail/GreenCardTab"),
  documents: () => import("@/components/cases/detail/DocumentsTab"),
  notes: () => import("@/components/cases/detail/NotesTab"),
} satisfies Partial<Record<TabId, () => Promise<unknown>>>;

const tabLoading = () => <Skeleton variant="block" className="h-72" />;
const RecruitmentTab = dynamic(() => TAB_SCRIPTS.recruitment().then((m) => m.RecruitmentTab), { ssr: false, loading: tabLoading });
const ETA9089Tab = dynamic(() => TAB_SCRIPTS.eta9089().then((m) => m.ETA9089Tab), { ssr: false, loading: tabLoading });
const I140Tab = dynamic(() => TAB_SCRIPTS.i140().then((m) => m.I140Tab), { ssr: false, loading: tabLoading });
const GreenCardTab = dynamic(() => TAB_SCRIPTS.greenCard().then((m) => m.GreenCardTab), { ssr: false, loading: tabLoading });
const DocumentsTab = dynamic(() => TAB_SCRIPTS.documents().then((m) => m.DocumentsTab), { ssr: false, loading: tabLoading });
const NotesTab = dynamic(() => TAB_SCRIPTS.notes().then((m) => m.NotesTab), { ssr: false, loading: tabLoading });

const loadTabScripts = () => {
  for (const load of Object.values(TAB_SCRIPTS)) void load();
};

// ============================================================================
// TYPES
// ============================================================================

interface CaseDetailPageProps {
  params: Promise<{ id: string }>;
}

// ============================================================================
// LOADING SKELETON
// ============================================================================

export function CaseDetailSkeleton() {
  return (
    <div className="space-y-8" aria-busy={true}>
      <div className="space-y-4">
        <Skeleton variant="line" className="h-5 w-40" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-[1_1_16rem]">
            <Skeleton variant="line" className="h-9 w-72 max-w-full" />
            <Skeleton variant="line" className="mt-2 h-5 w-56" />
          </div>
          <div className="flex items-center gap-1">
            <Skeleton variant="block" className="size-11" />
            <Skeleton variant="block" className="size-11" />
            <Skeleton variant="block" className="h-11 w-32" />
            <Skeleton variant="block" className="size-11" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Skeleton variant="line" className="h-7 w-40" />
          <Skeleton variant="line" className="h-7 w-24" />
          <Skeleton variant="line" className="h-7 w-28" />
        </div>
      </div>
      <div className="flex gap-2 border-b border-border pb-2">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Skeleton key={i} variant="line" className="h-7 w-24" />
        ))}
      </div>
      <Skeleton variant="block" className="h-24" />
      <Skeleton variant="block" className="h-72" />
      <div className="grid grid-cols-1 gap-6 md:grid-cols-[1.8fr_1fr]">
        <Skeleton variant="block" className="h-56" />
        <Skeleton variant="block" className="h-56" />
      </div>
    </div>
  );
}

// ============================================================================
// NOT FOUND STATE
// ============================================================================

function NotFoundState() {
  const router = useRouter();

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-4">
      <div className="text-center space-y-2">
        <h2 className={SECTION_TITLE}>Case not found</h2>{" "}
        <p className="text-muted-foreground">
          The case you&apos;re looking for doesn&apos;t exist or has been deleted.
        </p>
      </div>
      <Button onClick={() => pushWithProgress(router, "/cases")} className="gap-2">
        <ArrowLeftIcon className="h-4 w-4" />
        Back to cases
      </Button>
    </div>
  );
}

// ============================================================================
// MAIN CASE DETAIL COMPONENT
// ============================================================================

interface CaseDetailProps {
  caseId: Id<"cases">;
  caseData: CaseDetailData;
}

function CaseDetail({ caseId, caseData }: CaseDetailProps) {
  const router = useRouter();
  const onboardingSide = useOnboardingOptional()?.side ?? null;
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  // The way back to Your cases goes to the view the person came from (the full list or their own), read after mount.
  const [casesHref, setCasesHref] = useState("/cases");
  useEffect(() => setCasesHref(casesViewHref()), []);

  useEffect(() => whenIdle(loadTabScripts), []);

  // On mobile (<768px), only first section is open by default
  const isMobile = useIsMobile();

  // Get user profile to check Google Calendar connection status
  const userProfile = useQuery(api.users.currentUserProfile);
  const premiumOpen = usePremiumFormsOpen();
  const kindOpen = usePetitionKindOpen();
  const stepDetailsOpen = useStepDetailsOpen();
  const workVisaDetailsOpen = useWorkVisaDetailsOpen();
  const h2AppealOpen = useH2AppealOpen();
  const isGoogleConnected = userProfile?.googleCalendarConnected ?? false;
  // Until the profile loads the connection is unknown: the button says it's checking rather than flashing "not
  // connected" at a synced case (owner, Nov 2 2026).
  const checkingCalendar = userProfile === undefined;

  // Mutations
  const removeMutation = useMutation(api.cases.remove);
  const sayDeleted = useCaseDeletedToast();
  const updateMutation = useMutation(api.cases.update);
  const reopenCaseMutation = useMutation(api.cases.reopenCase);
  const toggleFavoriteMutation = useMutation(api.cases.toggleFavorite);
  const toggleCalendarSyncMutation = useMutation(api.cases.toggleCalendarSync);
  const addToTimelineMutation = useMutation(api.timeline.addCaseToTimeline);
  const removeFromTimelineMutation = useMutation(api.timeline.removeCaseFromTimeline);
  const clearJobDescriptionMutation = useMutation(api.cases.clearJobDescription);
  // Toggle loading states
  const [isTogglingFavorite, setIsTogglingFavorite] = useState(false);
  const [isTogglingCalendarSync, setIsTogglingCalendarSync] = useState(false);

  // On the timeline: the case's own switch, the same one the form shows (convex/lib/timelineShow.ts)
  const isOnTimeline = onTimeline(caseData);

  // Get derived dates with fallback calculation (fixes filing window showing "-")
  const derivedDates = useDerivedDates(caseData);

  // Gate filing window: only show when recruitment is actually complete (or ETA already filed)
  const recruitDone = isRecruitmentComplete(caseData);
  const etaFiled = eta9089Filed(caseData);
  const gatedFilingWindowOpens = (recruitDone || etaFiled) ? derivedDates.filingWindowOpens : undefined;
  const gatedFilingWindowCloses = (recruitDone || etaFiled) ? derivedDates.filingWindowCloses : undefined;

  // Update page context for chat AI awareness
  const { setPageData } = usePageContextUpdater();
  useEffect(() => {
    setPageData({
      currentCaseId: caseId,
      currentCaseData: {
        employerName: caseData.employerName,
        beneficiaryIdentifier: caseData.beneficiaryIdentifier,
        caseStatus: caseData.caseStatus,
        progressStatus: caseData.progressStatus,
      },
    });
  }, [caseId, caseData, setPageData]);

  // Handlers
  const editPath = `/cases/${caseId}/edit`;

  // A failed save says so and throws again: the notes tab keeps the words in its box only when this rejects.
  const handleUpdateNotes = useCallback(async (updatedNotes: import("@/lib/forms/case-form-schema").NoteEntry[]) => {
    try {
      await updateMutation({ id: caseId, notes: updatedNotes });
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t save the note. Try again." });
      throw error;
    }
  }, [updateMutation, caseId]);

  const handleSaveRecruitmentText = useCallback(async (text: string | null) => {
    try {
      await updateMutation({ id: caseId, recruitmentSummaryCustom: text });
      toast.success(text ? "Recruitment summary saved" : "Back to the automatic text");
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t save the recruitment summary. Try again." });
    }
  }, [updateMutation, caseId]);

  // The employer's public page and record, when DOL's files hold an employer by exactly this name.
  const employerPage = useEmployerPage(caseData.employerName);
  // The visa bulletin read for the case's line, so the header's step is the road's (the visa step ticks only once read).
  const withVisa = useVisaCurrent(onboardingSide === "waiting" && caseData.isSample !== true ? [caseData] : null);

  // Document mutations
  const generateUploadUrlMutation = useMutation(api.documents.generateUploadUrl);
  const saveDocumentMutation = useMutation(api.documents.saveDocument);
  const removeDocumentMutation = useMutation(api.documents.removeDocument);
  const setDocumentCategoryMutation = useMutation(api.documents.setDocumentCategory);

  // Resolves to null when the file is saved, or to the reason it wasn't, which
  // the documents tab shows beside the file (and keeps the file to try again).
  const handleUploadDocument = useCallback(async (file: File, category?: DocumentCategory, step?: string): Promise<string | null> => {
    // Client-side validation
    const validation = await validateDocumentFile(file);
    if (!validation.valid) return validation.error;
    // The server refuses the 51st document; say so before uploading anything.
    if ((caseData.documents?.length ?? 0) >= MAX_DOCUMENTS_PER_CASE) return DOCUMENT_CAP_MESSAGE;

    try {
      // 1. Get upload URL (server validates too)
      const uploadUrl = await generateUploadUrlMutation({
        caseId,
        fileName: file.name,
        contentType: file.type,
        fileSize: file.size,
      });

      // 2. Upload file directly to Convex storage
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });

      if (!response.ok) {
        throw new Error("Upload failed");
      }

      const json = (await response.json()) as { storageId?: string };
      if (!json.storageId) throw new Error("Missing storageId in upload response");
      const storageId = json.storageId;

      // 3. Save document metadata
      await saveDocumentMutation({
        caseId,
        storageId,
        fileName: file.name,
        contentType: file.type,
        fileSize: file.size,
        category,
        // A file dropped into a recruitment step's slot proves that step.
        ...(step ? { step } : {}),
      });

      // The server keeps the first 255 characters of a name; say so when it did.
      toast.success(
        file.name.length > MAX_DOCUMENT_NAME_LENGTH
          ? `Document uploaded. Its name was shortened to ${MAX_DOCUMENT_NAME_LENGTH} characters, the most a document name holds.`
          : "Document uploaded"
      );
      return null;
    } catch (error) {
      const message = caseWriteErrorMessage(error, "Couldn’t upload it. Try again.");
      handleOperationError(error, { userMessage: message, silent: true });
      return message;
    }
  }, [generateUploadUrlMutation, saveDocumentMutation, caseId, caseData.documents?.length]);

  const handleDocumentCategory = useCallback(async (documentId: string, category: DocumentCategory) => {
    try {
      await setDocumentCategoryMutation({ caseId, documentId, category });
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t change the category. Try again." });
    }
  }, [setDocumentCategoryMutation, caseId]);

  const handleDeleteDocument = useCallback(async (documentId: string) => {
    try {
      await removeDocumentMutation({ caseId, documentId });
      toast.success("Document deleted");
    } catch (error) {
      handleOperationError(error, {
        userMessage: "Couldn’t delete the document. Try again.",
      });
    }
  }, [removeDocumentMutation, caseId]);

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await removeMutation({ id: caseId });
      sayDeleted([caseId]);
      pushWithProgress(router, "/cases");
    } catch (error) {
      handleOperationError(error, {
        userMessage: "Couldn’t delete the case. Try again.",
      });
      setIsDeleting(false);
    }
  };

  const handleArchive = async () => {
    setIsUpdating(true);
    try {
      await updateMutation({ id: caseId, caseStatus: "closed" });
      toast.success("Case closed");
    } catch (error) {
      handleOperationError(error, {
        userMessage: "Couldn’t close the case. Try again.",
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleReopen = async () => {
    setIsUpdating(true);
    try {
      const result = await reopenCaseMutation({ id: caseId });
      toast.success(`Case reopened: ${formatCaseStatus(result.newCaseStatus, caseData ? petitionFormOf(caseData) : undefined)} (${formatProgressStatus(result.newProgressStatus)})`);
    } catch (error) {
      handleOperationError(error, {
        userMessage: "Couldn’t reopen the case. Try again.",
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleToggleTimeline = async () => {
    setIsUpdating(true);
    try {
      if (isOnTimeline) {
        await removeFromTimelineMutation({ caseId });
        toast.success("Case removed from timeline");
      } else {
        await addToTimelineMutation({ caseId });
        toast.success("Case added to timeline");
      }
    } catch (error) {
      handleOperationError(error, {
        userMessage: "Couldn’t update the timeline. Try again.",
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleToggleFavorite = async () => {
    if (isTogglingFavorite) return;
    setIsTogglingFavorite(true);
    try {
      await toggleFavoriteMutation({ id: caseId });
    } catch (error) {
      handleOperationError(error, {
        userMessage: "Couldn’t update the bookmark. Try again.",
      });
    } finally {
      setIsTogglingFavorite(false);
    }
  };

  const handleToggleCalendarSync = async () => {
    if (isTogglingCalendarSync) return;

    // Sync is on but Google isn't connected: the fix is in Settings, which is
    // what the button says it does in this state.
    if (caseData.calendarSyncEnabled && !isGoogleConnected) {
      pushWithProgress(router, "/settings?tab=calendar-sync");
      return;
    }

    // Check if Google Calendar is connected before enabling sync
    if (!caseData.calendarSyncEnabled && !isGoogleConnected) {
      toast.error("Connect Google Calendar first", {
        description: "Go to Settings to connect your Google Calendar account.",
        action: {
          label: "Go to settings",
          onClick: () => pushWithProgress(router, "/settings?tab=calendar-sync"),
        },
      });
      return;
    }

    setIsTogglingCalendarSync(true);
    try {
      await toggleCalendarSyncMutation({ id: caseId });
    } catch (error) {
      handleOperationError(error, {
        userMessage: "Couldn’t update calendar sync. Try again.",
      });
    } finally {
      setIsTogglingCalendarSync(false);
    }
  };

  // The job description's save and clear throw on failure: the card keeps its editor open with the words.
  const handleJobDescSave = async (positionTitle: string, description: string, templateId?: Id<"jobDescriptionTemplates">) => {
    await updateMutation({
      id: caseId,
      jobDescriptionPositionTitle: positionTitle,
      jobDescription: description,
      ...(templateId ? { jobDescriptionTemplateId: templateId } : {}),
    });
    toast.success("Job description updated");
  };

  const handleJobDescClear = async () => {
    await clearJobDescriptionMutation({ id: caseId });
    toast.success("Job description cleared");
  };

  // Which detail tab is open
  // The open tab is in the address (?tab=), so a reload, Back or a link lands on it.
  const searchParams = useSearchParams();
  const tabInAddress = searchParams.get("tab");
  // A family case has no PERM tabs, and a case whose category needs no labor certification only its I-140's, so an
  // address naming a tab the case doesn't have opens the overview.
  const road = caseRoadOf(caseData);
  // An H-1B or H-2 case (convex/lib/perm/workVisa.ts) has its own overview and none of the green card's tabs.
  const kind = caseTypeOf(caseData);
  // Someone waiting on their own green card reads and edits their own case here (MyCaseDetails), titled as theirs;
  // the recruitment and filing tabs are the employer's work and stay with the case manager's side.
  const mine = onboardingSide === "waiting" && caseData.isSample !== true;
  const hiddenTabs: readonly TabId[] | undefined = mine
    ? ["recruitment", "eta9089", "i140", "greenCard"]
    : tabsHiddenFor(road, kind);
  const [activeTab, setActiveTabState] = useState<TabId>(
    isTabId(tabInAddress) && !hiddenTabs?.includes(tabInAddress) ? tabInAddress : "overview",
  );
  const leaveTab = useLeaveTab();
  const setActiveTab = useCallback(
    (tab: TabId) => {
      setActiveTabState(tab);
      router.replace(caseTabPath(caseId, tab), { scroll: false });
    },
    [router, caseId],
  );

  // How often Edit was pressed on the person's own case: here, or on a card or link that brought them (editOwnCaseHref).
  const [editing, setEditing] = useState(searchParams.get("edit") === "1" ? 1 : 0);
  const editOwn = () => {
    if (activeTab === "overview") return setEditing((n) => n + 1);
    leaveTab(() => {
      setActiveTab("overview");
      setEditing((n) => n + 1);
    });
  };

  const isClosed = caseData.caseStatus === "closed";
  // What the calendar switch does next, in the menu's words.
  const calendarWords = checkingCalendar ? "Checking your calendar" : !isGoogleConnected ? "Connect Google Calendar" : caseData.calendarSyncEnabled ? "Stop syncing to Google Calendar" : "Sync to Google Calendar";
  // A person's own case may carry no employer or job title: its name falls back (convex/lib/caseLabel.ts).
  // Whether DOL still has the case (the wage request, recruitment or PERM under way, or a PERM denial under review).
  const atDol = caseRoadView(caseData as never).some((s) => (s.id === "pwd" || s.id === "recruitment" || s.id === "perm") && s.state !== "done" && s.state !== "ahead");
  // A person's own case is named as its card names it, by whose it is and its kind.
  const ownName = mine ? caseNameAlone(caseData) : null;
  const caseTitleText = ownName ? ownName.title : (ownTitleAlone(caseData) ?? caseTitle(caseData));
  // The heading names a person's own case, so the trail above it doesn't say the kind again.
  const crumb = ownName && !ownName.named ? "This case" : caseTitleText;
  const caseName = caseData.positionTitle ? `${caseTitleText} - ${caseData.positionTitle}` : caseTitleText;
  const isProfessionalOccupation = caseData.isProfessionalOccupation;
  const isSample = caseData.isSample;
  const printer = usePrintSheet(() => <CasePrintSheet caseData={caseData as unknown as Record<string, unknown>} today={readerToday()} />);
  // After recruitment, the 30 days before filing read "Waiting period" with the days left, counted from the reader's day.
  const shownStatus = shownProgress(caseData, readerToday());
  // With auto-close off, an open case whose wage determination expired says it can be closed (ClosureHint).
  const closableReason = caseClosureHint(caseData, userProfile, mine);
  const permNumber = permNumberOf(caseData);

  return (
    <div className="space-y-8">
      {printer.sheet}
      <DeleteCaseDialog
        open={deleteDialogOpen}
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={handleDelete}
        isDeleting={isDeleting}
        caseName={caseName}
      />

      <header className="space-y-4">
        <AppBreadcrumb steps={[{ href: casesHref, label: onboardingSide === "waiting" ? "Your cases" : "Cases" }]} current={crumb} currentIsPrivate />

        {/* The name starts at 16rem, so on a phone the buttons wrap below it; at a
            basis of 0 the name squeezed to a letter a line beside them. */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-[1_1_16rem]">
            <h1 className={`${APP_PAGE_TITLE} [overflow-wrap:anywhere]`} data-private>
              {keepWhole(caseTitleText)}
            </h1>{" "}
            {mine ? <CaseNameEditor caseId={caseData._id} name={typeof caseData.roadName === "string" ? caseData.roadName : null} /> : null}{" "}
            <p className="mt-1 text-base text-muted-foreground [overflow-wrap:anywhere]" data-private>
              {caseSubtitle(caseData)}
            </p>{" "}
            <CaseEmployerLine employer={employerPage} />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {/* On a person's own case these three are named in the menu, so the page's own question keeps the one lime button. */}
            {mine ? null : (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleToggleFavorite}
                  disabled={isTogglingFavorite}
                  aria-label="Bookmark"
                  aria-pressed={caseData.isFavorite}
                  title={caseData.isFavorite ? "Bookmarked" : "Bookmark"}
                >
                  <BookmarkSimpleIcon weight={caseData.isFavorite ? "fill" : "regular"} className={cn("size-5", caseData.isFavorite && "text-data-warn-ink")} />
                </Button>
                {/* The calendar it syncs to is the account holder's own. */}
                {caseData.colleague ? null : (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={handleToggleCalendarSync}
                    disabled={isTogglingCalendarSync || checkingCalendar}
                    title={
                      checkingCalendar
                        ? "Checking your Google Calendar connection"
                        : caseData.calendarSyncEnabled && isGoogleConnected
                        ? "Synced to Google Calendar"
                        : caseData.calendarSyncEnabled
                          ? "Calendar not connected: open settings to connect it"
                          : "Not synced to Google Calendar"
                    }
                    aria-label={
                      checkingCalendar
                        ? "Checking your Google Calendar connection"
                        : caseData.calendarSyncEnabled && !isGoogleConnected
                        ? "Calendar not connected: open settings"
                        : caseData.calendarSyncEnabled
                          ? "Stop syncing to Google Calendar"
                          : "Sync to Google Calendar"
                    }
                    aria-pressed={caseData.calendarSyncEnabled && isGoogleConnected}
                  >
                    {checkingCalendar ? (
                      <CalendarBlankIcon className="size-5 text-muted-foreground" />
                    ) : caseData.calendarSyncEnabled && isGoogleConnected ? (
                      <CalendarCheckIcon className="size-5 text-primary-text" />
                    ) : caseData.calendarSyncEnabled ? (
                      <CalendarSlashIcon className="size-5 text-data-warn-ink" />
                    ) : (
                      <CalendarBlankIcon className="size-5 text-muted-foreground" />
                    )}
                  </Button>
                )}
                {/* The timeline switch lives here; deleting has its own button after the tabs as well as in the menu. */}
                <Button variant="outline" className="sm:ml-1" onClick={handleToggleTimeline} disabled={isUpdating}>
                  <ChartBarHorizontalIcon aria-hidden="true" />
                  {isOnTimeline ? "Remove from timeline" : "Show on timeline"}
                </Button>
              </>
            )}
            {mine ? (
              <Button variant="outline" className="max-sm:order-first sm:ml-1" onClick={editOwn}>
                <PencilSimpleIcon aria-hidden="true" />
                Edit case
              </Button>
            ) : (
              <Link href={editPath} className={buttonVariants({ className: "max-sm:order-first sm:ml-1" })}>
                <PencilSimpleIcon aria-hidden="true" />
                Edit case
              </Link>
            )}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" disabled={isUpdating} aria-label="More actions">
                  <DotsThreeVerticalIcon className="size-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" collisionPadding={16} className="w-56 border-2 shadow-hard-sm p-1 border-border" onCloseAutoFocus={(e) => e.preventDefault()}>
                {mine ? (
                  <>
                    <DropdownMenuItem onSelect={() => (isGoogleConnected ? void handleToggleCalendarSync() : pushWithProgress(router, "/settings?tab=calendar-sync"))} disabled={isTogglingCalendarSync || checkingCalendar}>
                      {caseData.calendarSyncEnabled && isGoogleConnected ? <CalendarCheckIcon className="size-4" /> : <CalendarBlankIcon className="size-4" />}
                      {calendarWords}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void handleToggleTimeline()}>
                      <ChartBarHorizontalIcon className="size-4" />
                      {isOnTimeline ? "Remove from timeline" : "Show on timeline"}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void handleToggleFavorite()} disabled={isTogglingFavorite}>
                      <BookmarkSimpleIcon className="size-4" weight={caseData.isFavorite ? "fill" : "regular"} />
                      {caseData.isFavorite ? "Remove bookmark" : "Bookmark"}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                ) : null}
                {PERSONAL_ONLY_BASES.has(caseBasisOf(caseData)) ? null : (
                  <DropdownMenuItem onSelect={printer.print}>
                    <PrinterIcon className="size-4" />
                    Print on one page
                  </DropdownMenuItem>
                )}
                {isClosed ? (
                  <DropdownMenuItem onSelect={handleReopen} disabled={isUpdating}>
                    <ArrowCounterClockwiseIcon className="size-4" />
                    Reopen case
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onSelect={handleArchive} disabled={isUpdating}>
                    <ArchiveIcon className="size-4" />
                    Close case
                  </DropdownMenuItem>
                )}
                {caseData.colleague ? null : (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => setDeleteDialogOpen(true)}>
                      <TrashIcon className="size-4" />
                      Delete case
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mine || isSample || isOwnCaseMarked(caseData) ? null : <WhoHasItMenu caseId={caseId} assignedTo={caseData.assignedTo} />}
          {mine || isSample ? null : <CaseGroups caseId={caseId} groups={groupsOf(caseData)} />}
          {caseData.caseNumber ? (
            normaliseCaseNumber(caseData.caseNumber) ? (
              /* A well-formed DOL case number links to its live federal
                 record on the public lookup page, in a new tab so the
                 working context stays put. */
              <a
                href={`/perm-case-status?case=${encodeURIComponent(normaliseCaseNumber(caseData.caseNumber)!)}`}
                target="_blank"
                rel="noopener"
                title={`${caseData.caseNumber}: check DOL's live status`}
                className="link inline-block max-w-[220px] truncate font-mono text-sm leading-10 border-2 hover:bg-primary px-3 border-border"
                data-private
              >
                {caseData.caseNumber}
              </a>
            ) : (
              <span className="max-w-[200px] truncate font-mono text-sm" title={caseData.caseNumber} data-private>
                {caseData.caseNumber}
              </span>
            )
          ) : null}
          {kind !== "green-card" ? null : mine ? (
            // The person's own case: the step their road is on, never the case manager's stored stage (nowStepLabel).
            (() => {
              const label = nowStepLabel(withVisa(caseData) as never);
              if (!label) return null;
              // Lime marks where the person is now; a road at rest takes its outcome's colour (the card received is
              // good, a TPS denial bad).
              if (label.startsWith("Now:")) return <Badge variant="now" className="font-normal">{label}</Badge>;
              return (
                <ToneBadge tone={/denied/i.test(label) ? "bad" : "good"} className="font-normal">
                  {label}
                </ToneBadge>
              );
            })()
          ) : (
            <>
              <CaseStageBadge stage={caseData.caseStatus} petitionForm={petitionFormOf(caseData)} of={caseData} now />
              {/* A closed case isn't being worked on: its stage says it all, as on its card. */}
              {isClosed ? null : <ProgressStatusBadge status={shownStatus.progressStatus} waitingDaysLeft={shownStatus.waitingDaysLeft} underAudit={shownStatus.underAudit} />}
            </>
          )}
          {/* While DOL has a person's own case, its status and the day it was read lead the card just under this. */}
          {caseData.liveStatus && !(mine && road === "perm" && atDol) ? <LiveStatusChip status={caseData.liveStatus} /> : null}
          {isProfessionalOccupation && road === "perm" && kind === "green-card" && !mine ? (
            <Badge className="font-normal" title="Professional occupation: the extra recruitment steps apply">
              Professional
            </Badge>
          ) : null}
          {isSample ? (
            <Badge className="border-dashed font-normal" title="Sample case. Delete it anytime">
              Sample
            </Badge>
          ) : null}
        </div>
      </header>

      {closableReason ? <ClosureHint caseId={caseId} reason={closableReason} own={mine} /> : null}
      {!isClosed && !isSample ? <AppointmentCalendarAsk caseId={caseId} caseData={caseData as unknown as Record<string, unknown>} profile={userProfile} /> : null}
      {!isClosed && !isSample && permNumber && caseData.eta9089FilingDate ? (
        <FilingDayOffer caseId={caseId} caseNumber={permNumber} saved={caseData.eta9089FilingDate} />
      ) : null}
      {!isClosed && !caseData.colleague ? <CertificationDayHint caseId={caseId} saved={caseData.eta9089CertificationDate} dol={caseData.dolCertificationDate} /> : null}

      <CaseDetailTabs
        activeTab={activeTab}
        onTabChange={(tab) => (tab === activeTab ? undefined : leaveTab(() => setActiveTab(tab)))}
        hidden={hiddenTabs}
        petitionForm={petitionFormOf(caseData)}
        // A person's own road sits on the page, not in the case manager's folder.
        className={mine ? "[--folder:var(--background)] [&_.section-tab-content]:border-x-0! [&_.section-tab-content]:border-b-0! [&_.section-tab-content]:bg-transparent! [&_.section-tab-content]:px-0! [&_.section-tab-content]:pb-0!" : undefined}
      >
        <TabPanel id="overview" activeTab={activeTab}>
          {kind !== "green-card" ? (
            <div className="space-y-6">
              <WorkVisaOverview caseId={caseId} kind={kind} caseData={caseData} today={readerToday()} premiumOpen={premiumOpen} detailsOpen={workVisaDetailsOpen} appealOpen={h2AppealOpen} stepDetailsOpen={stepDetailsOpen} kindOpen={kindOpen} editing={editing} mine={mine}>
                {kind === "h1b" ? <Ac21Card caseId={caseId} today={readerToday()} h1b={caseData} /> : null}
              </WorkVisaOverview>{" "}
              {/* The petition's receipt, once it's saved: its status, its email alert and its block. */}
              <CaseReceiptsCard caseId={caseId} />{" "}
              {kind === "h1b" && !isSample ? <HouseholdCard caseId={caseId} own={mine} h1b /> : null}{" "}
              <EmployerRecordCard caseId={caseId} kind={kind} />
            </div>
          ) : mine ? (
            <div className="space-y-10">
              {/* While DOL still has the case, when it likely decides comes first; once DOL is done, its record sits under
                  the road. */}
              <MyCaseDetails
                caseId={caseId}
                caseData={caseData as unknown as Record<string, unknown>}
                editing={editing}
                employer={employerPage}
                answer={road === "perm" && atDol ? <CaseEstimateSection caseData={caseData} /> : null}
                after={
                  <>
                    {road === "perm" && !atDol ? <CaseEstimateSection caseData={caseData} /> : null}
                    <HouseholdCard
                      caseId={caseId}
                      own
                      k1={caseBasisOf(caseData) === "k1"}
                      worker={caseBasisOf(caseData) === "employment" && !caseData.i485ApprovalDate && !caseData.cardReceivedDate}
                      follows={familyFollowsCase(caseData)}
                    />
                  </>
                }
              />
            </div>
          ) : PERSONAL_ONLY_BASES.has(caseBasisOf(caseData)) ? (
            <div className="space-y-6">
              <ClientRoad caseId={caseId} caseData={caseData as unknown as Record<string, unknown>} />
              {/* Each saved receipt: its status, its email alert and its block. */}
              <CaseReceiptsCard caseId={caseId} />{" "}
              {/* A spouse's H-4 case, a K-1 with its K-2 children, or any linked to a main applicant's: the way back to it. */}
              {caseData.householdOf || ["h4", "k1"].includes(caseBasisOf(caseData)) ? <HouseholdCard caseId={caseId} k1={caseBasisOf(caseData) === "k1"} /> : null}
            </div>
          ) : (
          <OverviewTab
            caseData={caseData}
            caseId={caseId}
            isMobile={isMobile}
            onSaveRecruitmentText={handleSaveRecruitmentText}
            jobDescProps={{ onSave: handleJobDescSave, onClear: handleJobDescClear }}
            kindOpen={kindOpen}
          />
          )}
          {/* The case's to-dos, both sides: what the person set themselves, with a day. */}
          <div className="mt-6 empty:hidden">
            <CaseTodos caseId={caseId} caseData={caseData as unknown as Parameters<typeof CaseTodos>[0]["caseData"]} mine={mine} colleague={caseData.colleague} onUpdateNotes={handleUpdateNotes} />
          </div>
          {/* A firm's other cases for possibly the same person, and the groups this one waits in. */}
          {mine || isSample || caseData.colleague || isOwnCaseMarked(caseData) ? null : (
            <div className="mt-6 empty:hidden">
              <PersonCasesCard caseId={caseId} caseData={caseData} />
            </div>
          )}
          {mine ? null : (
            <div className="mt-6 empty:hidden">
              <SavedAccountSection caseData={caseData as unknown as Record<string, unknown>} today={readerToday()} />
            </div>
          )}
        </TabPanel>
        {road !== "perm" ? null : (
          <>
            <TabPanel id="recruitment" activeTab={activeTab}>
              <RecruitmentTab caseData={caseData} onUpload={handleUploadDocument} />
            </TabPanel>
            <TabPanel id="eta9089" activeTab={activeTab}>
              <ETA9089Tab
                caseData={caseData}
                filingWindowOpens={gatedFilingWindowOpens}
                filingWindowCloses={gatedFilingWindowCloses}
                employer={employerPage}
              />
            </TabPanel>
          </>
        )}
        {road === "family" ? null : (
          <TabPanel id="i140" activeTab={activeTab}>
            <I140Tab caseData={caseData} kindOpen={kindOpen} />
          </TabPanel>
        )}
        <TabPanel id="greenCard" activeTab={activeTab}>
          <GreenCardTab caseData={caseData} />
        </TabPanel>
        <TabPanel id="documents" activeTab={activeTab}>
          <DocumentsTab documents={caseData.documents || []} onUpload={handleUploadDocument} onDelete={handleDeleteDocument} onCategory={handleDocumentCategory} petitionForm={petitionFormOf(caseData)} />
        </TabPanel>
        <TabPanel id="notes" activeTab={activeTab}>
          <NotesTab notes={caseData.notes || []} onUpdateNotes={handleUpdateNotes} />
        </TabPanel>
      </CaseDetailTabs>

      {caseData.colleague ? null : (
        <div className="flex justify-end">
          <Button variant="outline" className="text-data-bad-ink" onClick={() => setDeleteDialogOpen(true)} disabled={isUpdating}>
            <TrashIcon aria-hidden="true" />
            Delete case
          </Button>
        </div>
      )}

      <footer className="space-y-3 border-t border-border pt-4">
        <NotLegalAdviceNotice variant="deadline" className="border-t-0 pt-0" />
        <p className="text-sm text-muted-foreground">
          Created {formatDeadlineDate(new Date(caseData.createdAt).toISOString())}, Updated{" "}
          {formatDeadlineDate(new Date(caseData.updatedAt).toISOString())}
        </p>
      </footer>
    </div>
  );
}

// ============================================================================
// PAGE COMPONENT
// ============================================================================

export function CaseDetailPageClient({ params }: CaseDetailPageProps) {
  // React 19 pattern for async params
  const resolvedParams = use(params);
  const caseId = resolvedParams.id as Id<"cases">;

  // Fetch case data
  const caseData = useQuery(api.cases.get, { id: caseId });

  // The step figures sit behind Cloudflare's browser check: run it beside the case's read, not after it.
  useEffect(() => holdClearance(), []);

  // A link that names a section fetches its script beside the case's read.
  const tab = useSearchParams().get("tab");
  useEffect(() => {
    if (tab && tab in TAB_SCRIPTS) void TAB_SCRIPTS[tab as keyof typeof TAB_SCRIPTS]();
  }, [tab]);

  // Loading state
  if (caseData === undefined) {
    return <CaseDetailSkeleton />;
  }

  // Not found state
  if (caseData === null) {
    return <NotFoundState />;
  }

  // Main content
  return (
    <UnsavedEdits>
      <CaseDetail caseId={caseId} caseData={caseData} />
    </UnsavedEdits>
  );
}
