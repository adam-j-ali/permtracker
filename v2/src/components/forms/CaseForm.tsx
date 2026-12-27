"use client";

// `convex/react` is a CLIENT-ONLY module: its hooks reach `React.createContext`,
// which exists only in React's client build. Declared here rather
// than inherited from whichever importer happened to cross a boundary first.
// Without it this module works until the chunk graph shifts, then fails with
// `TypeError: (0 , d.createContext) is not a function` naming webpack bootstrap
// and no source file. See components/layout/Footer.tsx.

/**
 * CaseForm Component
 *
 * Container component for case add/edit forms.
 * Orchestrates all form sections and handles validation, submission, and auto-calculation.
 *
 * Architecture (v2 with react-hook-form):
 * - Uses react-hook-form for centralized form state
 * - useFieldArray for RFI/RFE entries with automatic error cleanup
 * - useFormErrors for consolidated error management
 * - useFormSubmission for submission logic
 * - Preserves existing auto-calculation and inline validation hooks
 *
 * Features:
 * - Single form for both add and edit modes
 * - All sections in one scrollable view (not wizard)
 * - Live validation with cross-field dependency checking
 * - Auto-fill cascade for calculated fields
 * - RFI/RFE dynamic entries (useFieldArray)
 * - Sticky footer with action buttons
 * - Loading states and error handling
 * - Success/cancel callbacks
 *
 * Refactored: 2026-01 (simplified with custom hooks)
 */

"use client";

import * as React from "react";
import {
  CASE_TYPE_LABELS,
  WORK_VISA_CASES_OPEN,
  caseTypeOf,
  fieldsOutsideKind,
  type CaseType,
  FAMILY_CASES_OPEN,
  GREEN_CARD_TEXT_FIELDS,
  I130_DATE_FIELDS,
  caseRoadOf,
  fieldsOutsideBasis,
  type CaseBasis,
  type CaseRoad,
  rfeFormOf,
  caseBasisOf,
  petitionFormOf,
} from "@/lib/perm";
import { hasNoGreenCard } from "@convex/lib/perm/greenCard";
import { PERSONAL_ONLY_BASES } from "@convex/lib/perm/greenCard";
import { useCallback, useEffect, useRef, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { useForm, FormProvider } from "react-hook-form";
import { zod4Resolver } from "@/lib/forms/zod4-resolver";
import { api } from "@convex/_generated/api";
import { TrashIcon as Trash2, WarningIcon as AlertTriangle, XCircleIcon } from "@phosphor-icons/react/ssr";
import { toast } from "@/lib/toast";
import type { Id } from "@convex/_generated/dataModel";
import { ASYLUM_COURT_FIELDS } from "@convex/lib/asylumCourt";
import { CASE_OUTCOME_FIELDS } from "@convex/lib/caseOutcomes";
import { VISA_REFUSAL_FIELDS } from "@convex/lib/visaRefusal";
import { COURT_FORM_BASES, HEARING_DATES_OPEN } from "@convex/lib/courtHearings";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { UnsavedChangesDialog } from "@/components/ui/unsaved-changes-dialog";
import { BasicInfoSection } from "./sections/BasicInfoSection";
import { PWDSection } from "./sections/PWDSection";
import { RecruitmentSection } from "./sections/RecruitmentSection";
import { ETA9089Section } from "./sections/ETA9089Section";
import { I140Section } from "./sections/I140Section";
import { GreenCardSection } from "./sections/GreenCardSection";
import { useI485jReceiptsOpen } from "@/hooks/useI485jReceiptsOpen";
import { useCitizenshipOpen } from "@/hooks/useCitizenshipOpen";
import { usePremiumFormsOpen } from "@/hooks/usePremiumFormsOpen";
import { useH2AppealOpen, useWorkVisaDetailsOpen } from "@/hooks/useWorkVisaDetailsOpen";
import { I130Section } from "./sections/I130Section";
import { CaseBasisChoice } from "./sections/CaseBasisChoice";
import { FormRoad } from "@/components/forms/FormRoad";
import { holdsValue, laterHeading, LaterSections, laterSections } from "@/components/forms/LaterSections";
import { useFocusNext } from "@/components/ui/use-focus-next";
import { useFirmRoads } from "@/hooks/useFirmRoads";
import { useCw1CasesOpen } from "@/hooks/useCw1CasesOpen";
import { useAsylumCourtClockOpen } from "@/hooks/useAsylumCourtClockOpen";
import { useCaseOutcomesOpen } from "@/hooks/useCaseOutcomesOpen";
import { useVisaRefusalOpen } from "@/hooks/useVisaRefusalOpen";
import { usePetitionKindOpen } from "@/hooks/usePetitionKindOpen";
import { AsylumCourtSection } from "./sections/AsylumCourtSection";
import { CaseKindChoice } from "./sections/CaseKindChoice";
import { keepWhole } from "@/components/ui/keep-whole";
import { WorkVisaSection } from "./sections/WorkVisaSection";
import { NotesJournal } from "./NotesJournal";
import { CollapsibleSection } from "./CollapsibleSection";
import { FormSectionProvider } from "./useCaseFormSection";
import { RequestArraysProvider } from "./CaseFormContext";
import { useFormCalculations } from "@/hooks/useFormCalculations";
import { useCaseDeletedToast } from "@/hooks/useCaseDeletedToast";
import { pushWithProgress } from "@/lib/navigationProgress";
import { useDateFieldValidation } from "@/hooks/useDateFieldValidation";
import { useFormErrors } from "@/hooks/useFormErrors";
import { useFormSubmission } from "@/hooks/useFormSubmission";
import { useSectionState, type SectionName } from "@/hooks/useSectionState";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { useDolReviewStepsOpen } from "@/hooks/useDolReviewStepsOpen";
import { useStepDetailsOpen } from "@/hooks/useStepDetailsOpen";
import { useOfferedWageOpen } from "@/hooks/useOfferedWageOpen";
import { DraftOffer } from "./DraftOffer";
import { useCaseDraft } from "./useCaseDraft";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import {
  caseFormSchema,
  validateStatusSelection,
  type CaseFormData,
  type NoteEntry,
  getFieldLabel,
} from "@/lib/forms/case-form-schema";
import { getAllDateConstraints } from "@/lib/forms/date-constraints";
import { initializeFormData, mapFieldToInputName } from "./case-form.helpers";
import { JobDescriptionField } from "@/components/job-description";
import { usePublishBottomBar } from "@/hooks/usePublishBottomBar";
import { handleOperationError } from "@/lib/errors";
import { DeleteCaseDialog } from "@/components/cases/DeleteCaseDialog";
import { FormHelpPanel } from "./FormHelpPopover";
import { caseTitle } from "@convex/lib/caseLabel";

// Re-export helpers for consumers
export { DEFAULT_FORM_DATA, initializeFormData, errorsToFieldMap } from "./case-form.helpers";

// ============================================================================
// TYPES
// ============================================================================

/**
 * Loose type for initial data that accepts plain strings for date fields.
 * Convex returns plain strings, not branded ISODateString types.
 * The form initialization handles the conversion.
 */
type LooseDateFields<T> = {
  [K in keyof T]: T[K] extends string & { readonly [key: symbol]: true }
    ? string | T[K]
    : T[K] extends (infer U)[]
      ? U extends { date: string & { readonly [key: symbol]: true } }
        ? Array<Omit<U, 'date'> & { date: string }>
        : T[K]
      : T[K];
};

/**
 * Loose input type for initialData that accepts Convex case documents.
 * Convex returns plain strings for dates and includes extra fields (_id, _creationTime, etc.).
 * The initializeFormData function extracts only the relevant form fields.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type CaseFormInitialData = Partial<LooseDateFields<CaseFormData>> & Record<string, any>;

export interface CaseFormProps {
  mode: "add" | "edit";
  caseId?: Id<"cases">;
  initialData?: CaseFormInitialData;
  onSuccess: (formDataOrCaseId: CaseFormData | Id<"cases">) => void | Promise<void>;
  onCancel: () => void;
  initialField?: keyof CaseFormData;
  initialSection?: SectionName;
}

const VALID_SECTIONS: ReadonlySet<string> = new Set<SectionName>(["pwd", "recruitment", "professional", "eta9089", "i140", "i130", "greenCard", "notes"]);

// ============================================================================
// COMPONENT
// ============================================================================

/**
 * The stages a case moves through, in order: the form's progress counts these. The green card counts once its
 * section opens, so a case tracked to its I-140 isn't shown one section short forever.
 */
const PERM_FORM_STAGES = ["pwd", "recruitment", "eta9089", "i140"] as const;

/** A family-based case's stages: the relative's I-130, then the green card once its section opens. */
const FAMILY_FORM_STAGES = ["i130"] as const;

/** Each road's stages (convex/lib/perm/greenCard.ts): a case whose category needs no labor certification starts at its I-140. */
const FORM_STAGES_BY_ROAD: Record<CaseRoad, readonly SectionName[]> = {
  perm: PERM_FORM_STAGES,
  petition: ["i140"],
  family: FAMILY_FORM_STAGES,
  // Asylum is the person's own road (the case page), never a form a case manager makes; its green card steps follow.
  asylum: ["greenCard"],
  // So are TPS, DACA, naturalization, the person's own O-1 and OPT, and the I-751 (convex/lib/tps.ts, daca.ts,
  // naturalization.ts, o1Road.ts, optRoad.ts, i751Road.ts): their steps are edited on the person's own case page alone.
  tps: ["greenCard"],
  daca: ["greenCard"],
  n400: ["greenCard"],
  o1: ["greenCard"],
  opt: ["greenCard"],
  i751: ["greenCard"],
  h4: ["greenCard"],
  k1: ["greenCard"],
};

/** How the "What comes later" line names each section. */
const LATER_TITLE: Partial<Record<SectionName, string>> = {
  recruitment: "Recruitment",
  eta9089: "ETA 9089",
  i140: "I-140",
  greenCard: "Green card",
};

/** The section each road opens at. */
const FIRST_SECTION: Record<CaseRoad, SectionName> = {
  perm: "pwd",
  petition: "i140",
  family: "i130",
  asylum: "greenCard",
  tps: "greenCard",
  daca: "greenCard",
  n400: "greenCard",
  o1: "greenCard",
  opt: "greenCard",
  i751: "greenCard",
  h4: "greenCard",
  k1: "greenCard",
};

/** The I-130 section's fields, so an error on one opens it. */
const I130_FORM_FIELDS: ReadonlySet<string> = new Set([...I130_DATE_FIELDS, "i130InterviewDate", "i130ReceiptNumber", "familyCategory"]);

/** The green card section's fields, so an error on one opens it. */
const GREEN_CARD_FORM_FIELDS: ReadonlySet<string> = new Set([...GREEN_CARD_TEXT_FIELDS, "greenCardPath", "nvcCaseNumber", "citizenshipCountry", ...ASYLUM_COURT_FIELDS, ...CASE_OUTCOME_FIELDS, ...VISA_REFUSAL_FIELDS, "eadDenialDate", "apDenialDate"]);

export function CaseForm({ mode, caseId, initialData, onSuccess, onCancel, initialField, initialSection }: CaseFormProps) {
  const router = useRouter();
  const { isSigningOut } = useAuthContext();
  const [startJson, setStartJson] = useState<string | null>(null);
  const [trackDirty, setTrackDirty] = useState(false);

  // ============================================================================
  // REACT HOOK FORM SETUP
  // ============================================================================

  const defaultValues = useMemo(
    () => initializeFormData(mode, initialData),
    [mode, initialData]
  );
  // What the form opened with. The page keeps reading the case, so `defaultValues` follows a change made elsewhere;
  // the boxes don't, and a save compares them with this (changedCasePayload).
  const [opened] = useState(defaultValues);

  const form = useForm<CaseFormData>({
    resolver: zod4Resolver(caseFormSchema as unknown as Parameters<typeof zod4Resolver<CaseFormData>>[0]),
    defaultValues,
    mode: "onBlur",
    reValidateMode: "onChange",
  });

  const { setValue, getValues, watch, formState: { errors: rhfErrors, isSubmitting: rhfIsSubmitting }, clearErrors: rhfClearErrors } = form;
  const formData = watch();

  // ============================================================================
  // DATE FIELD VALIDATION
  // ============================================================================

  const {
    validateField,
    fieldStates,
    fieldErrors: dateFieldErrors,
    allFieldDisabledStates,
    revalidateAllFields,
    setServerErrors: setDateServerErrors,
  } = useDateFieldValidation(formData);

  const dateConstraints = getAllDateConstraints(formData);

  // Revalidate when constraints change
  const prevConstraintsRef = useRef<string>("");
  useEffect(() => {
    const constraintsKey = JSON.stringify(dateConstraints);
    if (prevConstraintsRef.current && prevConstraintsRef.current !== constraintsKey) {
      revalidateAllFields();
    }
    prevConstraintsRef.current = constraintsKey;
  }, [dateConstraints, revalidateAllFields]);

  // ============================================================================
  // UNIFIED ERROR MANAGEMENT
  // ============================================================================

  const {
    mergedErrors,
    errorCount: mergedErrorCount,
    warnings,
    warningCount,
    showErrorSummary,
    setShowErrorSummary,
    setLegacyErrors,
    setWarnings,
    clearFieldError,
    clearAllErrors,
    clearProfessionalErrors,
  } = useFormErrors(rhfErrors, dateFieldErrors, formData);

  // ============================================================================
  // AUTO-CALCULATION
  // ============================================================================

  const setFormData = useCallback(
    (data: CaseFormData) => {
      const current = getValues();
      for (const key of Object.keys(data) as (keyof CaseFormData)[]) {
        if (data[key] !== current[key]) {
          setValue(key, data[key] as CaseFormData[typeof key], { shouldDirty: true, shouldValidate: false });
        }
      }
    },
    [getValues, setValue]
  );

  const {
    autoCalculatedFields,
    triggerCalculation,
    suggestedProgressStatus,
    suggestedCaseStatus,
    isProgressStatusOverridden,
    markProgressStatusOverridden,
    clearProgressStatusOverride,
    isCaseStatusOverridden,
    markCaseStatusOverridden,
    clearCaseStatusOverride,
  } = useFormCalculations(formData, setFormData, initialData?.progressStatusOverride);

  // ============================================================================
  // UNSAVED CHANGES
  // ============================================================================

  // Track the real submission state from useFormSubmission (synced via effect below).
  // rhfIsSubmitting alone is insufficient — the form bypasses RHF's handleSubmit.
  const [formSubmitting, setFormSubmitting] = useState(false);
  const { isDirty, setDirty, shouldShowDialog, requestNavigation, confirmNavigation, cancelNavigation, markNavigating } = useUnsavedChanges({ isSubmitting: rhfIsSubmitting || formSubmitting, disabled: isSigningOut });

  // Start dirty tracking after form state stabilizes (field registration, auto-calc, etc.)
  useEffect(() => {
    const timer = setTimeout(() => setTrackDirty(true), 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!trackDirty) return;
    const currentJson = JSON.stringify(formData);
    if (startJson === null) {
      setStartJson(currentJson);
      return;
    }
    setDirty(currentJson !== startJson);
  }, [formData, setDirty, trackDirty, startJson]);

  // The unsaved values kept in this tab, for the idle sign-out or a reload (convex/lib/caseDrafts.ts).
  const draft = useCaseDraft({ caseId, base: startJson, json: JSON.stringify(formData), isDirty, paused: rhfIsSubmitting || formSubmitting || isSigningOut });
  const takeDraft = () => {
    if (!draft.offer) return;
    draft.touch();
    setFormData({ ...getValues(), ...(JSON.parse(draft.offer.form) as CaseFormData) });
    draft.settle();
  };

  // Track cancel navigation loading state
  const [isCancelNavigating, setIsCancelNavigating] = useState(false);
  const handleCancelWithLoading = useCallback(() => {
    setIsCancelNavigating(true);
    onCancel();
  }, [onCancel]);

  // ============================================================================
  // SECTION STATE
  // ============================================================================

  const { sectionStates, toggleSection, openSection, closeSection } = useSectionState(formData, mode === "edit" ? initialData : undefined);
  // The case's road: a PERM, the petition alone (a category that needs no labor certification), or a relative's I-130.
  // A case that changes road keeps what it holds; the sections of the old road are only hidden.
  const road = caseRoadOf(formData);
  const family = road === "family";
  // An asylum, TPS, DACA, naturalization, O-1, OPT, I-751 or H-4 case: its steps are filled in on the case's page.
  const ownSteps = PERSONAL_ONLY_BASES.has(caseBasisOf(formData));
  // An H-1B or H-2 case (convex/lib/perm/workVisa.ts) has none of the green card's sections, only its own.
  const kind = caseTypeOf({ caseType: formData.caseType });
  const workVisa = kind !== "green-card";
  const baseStages: readonly SectionName[] = FORM_STAGES_BY_ROAD[road];
  const formStages: readonly SectionName[] = sectionStates.greenCard.isEnabled && !baseStages.includes("greenCard") ? [...baseStages, "greenCard"] : baseStages;
  // Which stage the reader is in, from the last section they touched or tabbed into; the first until then.
  const [touchedSection, setTouchedSection] = useState<string | null>(null);
  const noteSection = (target: EventTarget) => {
    const name = (target as HTMLElement).closest?.<HTMLElement>("[data-section]")?.dataset.section;
    if (name && (formStages as readonly string[]).includes(name)) setTouchedSection(name);
  };
  const atStage = Math.max(0, formStages.indexOf(touchedSection as SectionName));
  const atStageName = formStages[atStage];
  const where =
    !workVisa && formStages.length > 1 && atStageName
      ? { at: atStage + 1, total: formStages.length, name: atStageName === "i140" ? petitionFormOf(formData) : (STAGE_NAMES[atStageName] ?? atStageName) }
      : null;

  /**
   * A new case's basis: picking one clears what only the other basis holds (convex/lib/perm/greenCard.ts, the rule
   * cascade.ts applies), so the case is never half a PERM and half an I-130, and opens its first section.
   */
  const handleBasisPick = useCallback(
    (basis: CaseBasis) => {
      setValue("caseBasis", basis, { shouldDirty: true });
      for (const field of fieldsOutsideBasis(basis)) {
        setValue(field as keyof CaseFormData, undefined as never, { shouldDirty: true });
      }
      rhfClearErrors();
      clearAllErrors();
      if (PERSONAL_ONLY_BASES.has(basis)) {
        // Its steps are filled in on the case's own page (ClientRoad), so the form opens no section of another road.
        closeSection("pwd");
        closeSection("i130");
      } else if (basis === "family") {
        closeSection("pwd");
        openSection("i130");
      } else {
        closeSection("i130");
        openSection("pwd");
      }
    },
    [setValue, rhfClearErrors, clearAllErrors, openSection, closeSection]
  );

  /**
   * A new case's kind: picking one clears what only the other kinds hold (fieldsOutsideKind), so an H-1B case never
   * carries a PERM date, nor a green card case an LCA. A request (RFI or RFE) is on a form the other kinds don't have
   * (rfeForms.ts), so none is carried over. A green card case stores no kind, as every case did before.
   */
  const handleKindPick = useCallback(
    (next: CaseType) => {
      setValue("caseType", next === "green-card" ? undefined : next, { shouldDirty: true });
      for (const field of fieldsOutsideKind(next)) {
        setValue(field as keyof CaseFormData, undefined as never, { shouldDirty: true });
      }
      setValue("rfiEntries", [], { shouldDirty: true });
      setValue("rfeEntries", [], { shouldDirty: true });
      // The premium day and its I-907's receipt belong to the kind they were typed on: an H-2A can't have either.
      setValue("premiumStartDate", undefined, { shouldDirty: true });
      setValue("i907ReceiptNumber", undefined, { shouldDirty: true });
      rhfClearErrors();
      clearAllErrors();
    },
    [setValue, rhfClearErrors, clearAllErrors]
  );

  // A category that changes the road (EB-2 to a national interest waiver, say) opens the new road's first section.
  const lastRoad = useRef(road);
  useEffect(() => {
    if (lastRoad.current === road) return;
    closeSection(FIRST_SECTION[lastRoad.current]);
    openSection(FIRST_SECTION[road]);
    lastRoad.current = road;
  }, [road, openSection, closeSection]);

  // ============================================================================
  // AUTO STATUS
  // ============================================================================

  const isAutoStatusEnabled = !isProgressStatusOverridden && !isCaseStatusOverridden;

  useEffect(() => {
    if (suggestedProgressStatus && isAutoStatusEnabled) {
      setValue("progressStatus", suggestedProgressStatus, { shouldDirty: true });
    }
  }, [suggestedProgressStatus, isAutoStatusEnabled, setValue]);

  useEffect(() => {
    if (suggestedCaseStatus && isAutoStatusEnabled) {
      setValue("caseStatus", suggestedCaseStatus, { shouldDirty: true });
    }
  }, [suggestedCaseStatus, isAutoStatusEnabled, setValue]);

  const handleAutoStatusToggle = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        clearProgressStatusOverride();
        clearCaseStatusOverride();
        setValue("progressStatusOverride", false, { shouldDirty: true });
        if (suggestedCaseStatus) setValue("caseStatus", suggestedCaseStatus, { shouldDirty: true });
        if (suggestedProgressStatus) setValue("progressStatus", suggestedProgressStatus, { shouldDirty: true });
        toast.info("The status now follows the dates you enter.");
      } else {
        markProgressStatusOverridden();
        markCaseStatusOverridden();
        setValue("progressStatusOverride", true, { shouldDirty: true });
        toast.info("You set the status yourself now.");
      }
    },
    [clearProgressStatusOverride, clearCaseStatusOverride, markProgressStatusOverridden, markCaseStatusOverridden, suggestedCaseStatus, suggestedProgressStatus, setValue]
  );

  const handleProgressStatusChange = useCallback(
    (value: string) => {
      const newProgressStatus = value as CaseFormData["progressStatus"];
      const validation = validateStatusSelection(formData.caseStatus, newProgressStatus, formData);
      if (!validation.valid && validation.warning) {
        toast.warning(validation.warning, { duration: 5000, description: "You can still proceed, but the data may be incomplete." });
      }
      markProgressStatusOverridden();
      markCaseStatusOverridden();
      setValue("progressStatus", newProgressStatus, { shouldDirty: true });
      setValue("progressStatusOverride", true, { shouldDirty: true });
    },
    [formData, markProgressStatusOverridden, markCaseStatusOverridden, setValue]
  );

  const handleCaseStatusChange = useCallback(
    (value: string) => {
      const newCaseStatus = value as CaseFormData["caseStatus"];
      const validation = validateStatusSelection(newCaseStatus, formData.progressStatus, formData);
      if (!validation.valid && validation.warning) {
        toast.warning(validation.warning, { duration: 5000, description: "You can still proceed, but the data may be incomplete." });
      }
      markCaseStatusOverridden();
      markProgressStatusOverridden();
      setValue("caseStatus", newCaseStatus, { shouldDirty: true });
      setValue("progressStatusOverride", true, { shouldDirty: true });
    },
    [formData, setValue, markCaseStatusOverridden, markProgressStatusOverridden]
  );

  // ============================================================================
  // FIELD HANDLERS
  // ============================================================================

  const handleChange = useCallback(
    (field: string, value: CaseFormData[keyof CaseFormData]) => {
      setValue(field as keyof CaseFormData, value as CaseFormData[keyof CaseFormData], { shouldDirty: true });
      clearFieldError(field);
      rhfClearErrors(field as keyof CaseFormData);
      if (field === "isProfessionalOccupation" && value === false) {
        clearProfessionalErrors();
      }
    },
    [setValue, rhfClearErrors, clearFieldError, clearProfessionalErrors]
  );

  const handleDateChange = useCallback(
    (field: string, value: string) => {
      handleChange(field, value || undefined);
      const clearedFields = triggerCalculation(field as keyof CaseFormData, value);
      for (const cleared of clearedFields) {
        toast.info(cleared.reason, { duration: 4000 });
      }
      // Validation happens on blur (handleFieldBlur) to prevent error flash while typing
    },
    [handleChange, triggerCalculation]
  );

  const handleFieldBlur = useCallback(
    (field: string, value: string | undefined) => {
      validateField(field, value);
    },
    [validateField]
  );

  const handleNotesChange = useCallback(
    (notes: NoteEntry[]) => setValue("notes", notes, { shouldDirty: true }),
    [setValue]
  );

  // ============================================================================
  // JOB DESCRIPTION HANDLERS
  // ============================================================================

  const handleJobDescPositionTitleChange = useCallback(
    (value: string) => {
      setValue("jobDescriptionPositionTitle", value, { shouldDirty: true });
    },
    [setValue]
  );

  const handleJobDescriptionChange = useCallback(
    (value: string) => {
      setValue("jobDescription", value, { shouldDirty: true });
    },
    [setValue]
  );

  const handleJobDescTemplateChange = useCallback(
    (id: Id<"jobDescriptionTemplates"> | undefined) => {
      setValue("jobDescriptionTemplateId", id, { shouldDirty: true });
    },
    [setValue]
  );

  // ============================================================================
  // SUBMISSION
  // ============================================================================

  const { isSubmitting, handleSubmit: submitHandler } = useFormSubmission({
    mode,
    caseId,
    opened,
    latest: defaultValues,
    onSuccess,
    markNavigating,
    setDateServerErrors,
    setLegacyErrors,
    setWarnings,
    setShowErrorSummary,
    clearAllErrors,
    onAuthError: () => setDirty(false),
  });

  // Sync real submission state to unsaved changes hook (declared above useUnsavedChanges)
  useEffect(() => {
    setFormSubmitting(isSubmitting);
  }, [isSubmitting]);

  const handleSubmit = useCallback(
    (event: React.FormEvent) => submitHandler(event, getValues),
    [submitHandler, getValues]
  );

  // ============================================================================
  // DELETE (EDIT MODE)
  // ============================================================================

  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const removeMutation = useMutation(api.cases.remove);
  const sayDeleted = useCaseDeletedToast();
  // The I-485's Supplement J receipt, offered only while a case may keep one (convex/lib/i485jReceipts.ts).
  const i485jOpen = useI485jReceiptsOpen();
  // The person's country of citizenship, offered only while a case may keep it (convex/lib/citizenship.ts).
  const citizenshipOpen = useCitizenshipOpen();
  // The day premium processing started on an H-1B or H-2B petition, the same way (convex/lib/premiumForms.ts).
  const premiumOpen = usePremiumFormsOpen();
  // An H-1B or H-2 case's facts the Privacy Policy doesn't name yet, the same way (convex/lib/workVisaDetails.ts).
  const workVisaDetailsOpen = useWorkVisaDetailsOpen();
  const h2AppealOpen = useH2AppealOpen();
  const offeredOpen = useOfferedWageOpen();
  const reviewOpen = useDolReviewStepsOpen();
  const detailsOpen = useStepDetailsOpen();
  const cw1Open = useCw1CasesOpen();
  const asylumClockOpen = useAsylumCourtClockOpen();
  const outcomesOpen = useCaseOutcomesOpen();
  const refusalOpen = useVisaRefusalOpen();
  const kindOpen = usePetitionKindOpen();
  const firmRoads = useFirmRoads();

  const handleDeleteConfirm = useCallback(async () => {
    if (!caseId) return;
    setIsDeleting(true);
    try {
      await removeMutation({ id: caseId });
      sayDeleted([caseId]);
      setDeleteDialogOpen(false);
      pushWithProgress(router, "/cases");
    } catch (error) {
      handleOperationError(error, {
        userMessage: "Couldn’t delete the case. Try again.",
      });
      setIsDeleting(false);
    }
  }, [caseId, removeMutation, router, sayDeleted]);

  // ============================================================================
  // SCROLL TO FIELD
  // ============================================================================

  const getFieldSection = useCallback((fieldName: string): SectionName | null => {
    if (I130_FORM_FIELDS.has(fieldName)) return "i130";
    if (fieldName.startsWith("pwd")) return "pwd";
    if (fieldName.startsWith("sundayAd") || fieldName.startsWith("jobOrder") || fieldName.startsWith("noticeOfFiling") || fieldName.startsWith("additional") || fieldName.startsWith("recruitment")) return "recruitment";
    if (fieldName.startsWith("eta9089") || fieldName.startsWith("rfi")) return "eta9089";
    // An RFE sits with its own form: the I-140's in the I-140 section, an H-1B's or H-2's petition's in the work visa
    // section (always open, so nothing to open first), every other form's in the green card section (rfeForms.ts).
    const rfeAt = fieldName.match(/^rfeEntries\.(\d+)\./);
    const rfeForm = rfeAt ? rfeFormOf(getValues().rfeEntries?.[Number(rfeAt[1])]) : null;
    if (rfeForm === "I-129") return null;
    if (rfeForm && rfeForm !== "I-140") return "greenCard";
    if (fieldName.startsWith("i140") || fieldName.startsWith("rfe") || fieldName === "ebCategory" || fieldName === "i907ReceiptNumber") return "i140";
    if (GREEN_CARD_FORM_FIELDS.has(fieldName)) return "greenCard";
    // An immigration court case's court and hearings sit in the green card section (CourtHearingsField).
    if (fieldName === "immigrationCourt" || fieldName.startsWith("courtHearings")) return "greenCard";
    // A revoked approval sits with its petition; a work visa's section is always open.
    if (fieldName === "petitionRevokedDate") {
      const { caseType, caseBasis } = getValues();
      return caseType && caseType !== "green-card" ? null : caseBasis === "family" ? "i130" : "i140";
    }
    if (fieldName.startsWith("notes")) return "notes";
    return null;
  }, [getValues]);

  // The sections waiting their turn fold into one line, unless they hold a value or an error already.
  const held = new Set<SectionName>();
  for (const [field, value] of [...Object.entries(formData), ...Object.keys(mergedErrors).map((f) => [f, true] as const)]) {
    // The category is picked in the basic information, whatever section an error on it opens.
    const section = holdsValue(value) && field !== "ebCategory" ? getFieldSection(field) : null;
    if (section) held.add(section);
  }
  const roadSections: SectionName[] = [...baseStages, "greenCard"];
  const later = workVisa || ownSteps ? [] : laterSections(roadSections, sectionStates, held);
  // A section with an error in it never reads as done: no green check, and no summary of what needs fixing.
  const inError = new Set(Object.keys(mergedErrors).map((f) => getFieldSection(f)));
  const shownState = (name: SectionName) =>
    inError.has(name) ? { ...sectionStates[name], isComplete: false, summary: undefined, statusInfo: "Something here needs fixing", needsFixing: true } : sectionStates[name];
  // A section opens when an error first lands in it. One that folds itself once it's filled in (the wage's two dates,
  // the wrong way round) hid the fields the list of errors names.
  const errorSections = [...inError].filter((x): x is SectionName => x !== null).sort().join(",");
  const openedFor = useRef("");
  useEffect(() => {
    const before = openedFor.current.split(",");
    for (const x of errorSections.split(",")) if (x && !before.includes(x)) openSection(x as SectionName);
    openedFor.current = errorSections;
  }, [errorSections, openSection]);
  const focusNext = useFocusNext();

  const scrollToField = useCallback(
    (fieldName: string) => {
      const inputName = mapFieldToInputName(fieldName);
      const section = getFieldSection(fieldName);

      const doScroll = () => {
        const element = document.querySelector(`[name="${CSS.escape(inputName)}"]`);
        if (element) {
          element.scrollIntoView({ behavior: "smooth", block: "center" });
          if (element instanceof HTMLElement) setTimeout(() => element.focus(), 300);
        } else if (process.env.NODE_ENV === "development") {
          console.warn(`[CaseForm] scrollToField: element [name="${inputName}"] not found`);
        }
      };

      if (section && sectionStates[section] && !sectionStates[section].isOpen) {
        openSection(section);
        setTimeout(doScroll, 150);
        return;
      }
      doScroll();
    },
    [getFieldSection, sectionStates, openSection]
  );

  /** A stop on the road at the top: opens its section and goes to its heading. */
  const goToSection = useCallback(
    (name: SectionName) => {
      openSection(name);
      setTimeout(() => {
        const el = document.querySelector<HTMLElement>(`[data-section="${CSS.escape(name)}"]`);
        el?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
        el?.querySelector<HTMLElement>("h2 button")?.focus({ preventScroll: true });
      }, 50);
    },
    [openSection]
  );

  // Deep-link scroll: navigate to a specific field/section on mount (from case detail click)
  const hasScrolledRef = useRef(false);
  useEffect(() => {
    if (hasScrolledRef.current) return;
    if (initialField) {
      hasScrolledRef.current = true;
      setTimeout(() => scrollToField(initialField), 400);
    } else if (initialSection && VALID_SECTIONS.has(initialSection)) {
      hasScrolledRef.current = true;
      if (sectionStates[initialSection] && !sectionStates[initialSection].isOpen) {
        openSection(initialSection);
      }
      setTimeout(() => {
        const el = document.querySelector(`[data-section="${CSS.escape(initialSection)}"]`);
        el?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 400);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ============================================================================
  // RENDER
  // ============================================================================

  return (
    <FormProvider {...form}>
      {/* The RFI and RFE arrays, one field array each for the whole form: the I-140's and the I-485's RFE lists share it */}
      <RequestArraysProvider>
      <FormSectionProvider
        mode={mode}
        formData={formData}
        errors={mergedErrors}
        warnings={warnings}
        autoCalculatedFields={autoCalculatedFields}
        dateConstraints={dateConstraints}
        validationStates={fieldStates}
        fieldDisabledStates={allFieldDisabledStates}
        onChange={handleChange}
        onDateChange={handleDateChange}
        onBlur={handleFieldBlur}
        isAutoStatusEnabled={isAutoStatusEnabled}
        onAutoStatusToggle={handleAutoStatusToggle}
        onCaseStatusChange={handleCaseStatusChange}
        onProgressStatusChange={handleProgressStatusChange}
        suggestedCaseStatus={suggestedCaseStatus}
        suggestedProgressStatus={suggestedProgressStatus}
      >
      <form onSubmit={handleSubmit} onFocusCapture={(e) => noteSection(e.target)} onClickCapture={(e) => { draft.touch(); noteSection(e.target); }} onKeyDownCapture={draft.touch} className="space-y-8 pb-24" data-scroll-target="form-section">
        {draft.offer ? <DraftOffer at={draft.offer.at} onTake={takeDraft} onDiscard={draft.drop} /> : null}

        {/* Error Summary */}
        {showErrorSummary && mergedErrorCount > 0 && (
          <ErrorSummary errors={mergedErrors} errorCount={mergedErrorCount} rfeEntries={formData.rfeEntries} onDismiss={() => setShowErrorSummary(false)} onFieldClick={scrollToField} />
        )}

        {/* Warning Summary */}
        {warningCount > 0 && !showErrorSummary && (
          <WarningSummary warnings={warnings} warningCount={warningCount} />
        )}

        {/* The case's own road, filled as the form is (an H-1B or H-2 case has its own steps below) */}
        {workVisa ? null : <FormRoad values={formData} complete={formStages.filter((s) => sectionStates[s].isComplete).length} total={formStages.length} onSection={goToSection} />}

        {/* The form's help: a tab at the right edge on a computer, a button here on a phone */}
        <FormHelpPanel road={workVisa ? null : road} />

        {/* Green card, H-1B, H-2A or H-2B: chosen once, when the case is made, while WORK_VISA_CASES_OPEN is on.
            A saved O-1, TPS or other case with no green card in it is named by the line below alone. */}
        {/* Saved, each is one line that says what was picked, so the two share a row. */}
        <div className={mode === "edit" ? "flex flex-wrap items-center gap-x-6 gap-y-2 empty:hidden" : "space-y-8 empty:hidden"}>
          {(WORK_VISA_CASES_OPEN || workVisa) && !(mode === "edit" && !workVisa && hasNoGreenCard(formData)) ? <CaseKindChoice mode={mode} kind={kind} onPick={handleKindPick} cw1Open={cw1Open} short={!workVisa && (FAMILY_CASES_OPEN || family)} /> : null}

          {/* Employment or family: chosen once, when the case is made. Offered once family cases open (FAMILY_CASES_OPEN). */}
          {workVisa ? null : FAMILY_CASES_OPEN || family ? (
            <CaseBasisChoice mode={mode} basis={formData.caseBasis} onPick={handleBasisPick} others={firmRoads} />
          ) : null}
        </div>

        {/* Basic Info Section - uses context, no props needed */}
        <BasicInfoSection />

        {workVisa ? (
          /* An H-1B or H-2 case: its labor filing, its petition and its time in status */
          <section aria-labelledby="work-visa-heading" className="space-y-4 border-2 border-border bg-card p-4 md:p-6">
            <h2 id="work-visa-heading" className="font-heading text-lg font-semibold">
              {keepWhole(`The ${CASE_TYPE_LABELS[kind]} case`)}
            </h2>{" "}
            <WorkVisaSection kind={kind} premiumOpen={premiumOpen} detailsOpen={workVisaDetailsOpen} appealOpen={h2AppealOpen} stepDetailsOpen={detailsOpen} kindOpen={kindOpen} />
          </section>
        ) : ownSteps ? (
          <>
            <p className="border-2 border-border bg-tint p-4 text-base">
              {keepWhole(mode === "add" ? "Save the case, and its page opens with each step to fill in: its receipt number, its dates and its decision." : "This case's steps are filled in on its own page.")}
            </p>{" "}
            {/* Its court and hearings are a list, edited here: the court card on the case's page links to this block. */}
            {COURT_FORM_BASES.has(caseBasisOf(formData)) && mode === "edit" && HEARING_DATES_OPEN ? (
              <section data-section="greenCard" aria-label="Immigration court" className="border-2 border-border bg-card p-4 md:p-6">
                <AsylumCourtSection clockOpen={asylumClockOpen && road === "asylum"} outcomesOpen={outcomesOpen} />
              </section>
            ) : null}
          </>
        ) : family ? (
          /* A family case's petition: the relative's I-130 */
          <CollapsibleSection name="i130" picture="family" title="I-130 (Petition for Alien Relative)" state={shownState("i130")} onToggle={() => toggleSection("i130")} description="The family category, and the petition's filing, receipt, and decision">
            <I130Section detailsOpen={detailsOpen} />
          </CollapsibleSection>
        ) : road === "petition" ? (
          /* A category that needs no labor certification: the petition is the case's first step */
          <CollapsibleSection name="i140" picture="employer" title={`${petitionFormOf(formData)} (Immigrant Petition)`} state={shownState("i140")} onToggle={() => toggleSection("i140")} description={`${petitionFormOf(formData)} petition filing, receipt, and approval`}>
            <I140Section detailsOpen={detailsOpen} kindOpen={kindOpen} />
          </CollapsibleSection>
        ) : (
          <>
            {/* PWD Section */}
            <CollapsibleSection name="pwd" picture="coins" title="PWD (Prevailing Wage Determination)" state={shownState("pwd")} onToggle={() => toggleSection("pwd")} description="Prevailing wage filing and determination dates">
              <PWDSection offeredWageOpen={offeredOpen} reviewOpen={reviewOpen} />
            </CollapsibleSection>

            {/* Recruitment Section */}
            {later.includes("recruitment") ? null : (
            <CollapsibleSection name="recruitment" picture="news" title="Recruitment" state={shownState("recruitment")} onToggle={() => toggleSection("recruitment")} description="Sunday ads, job order, and notice of filing">
              <RecruitmentSection />
            </CollapsibleSection>
            )}

            {/* ETA 9089 Section */}
            {later.includes("eta9089") ? null : (
            <CollapsibleSection name="eta9089" picture="queue" title="ETA 9089 (PERM Application)" state={shownState("eta9089")} onToggle={() => toggleSection("eta9089")} description="PERM application filing, audit, and certification">
              <ETA9089Section reviewOpen={reviewOpen} />
            </CollapsibleSection>
            )}

            {/* I-140 Section */}
            {later.includes("i140") ? null : (
            <CollapsibleSection name="i140" picture="employer" title="I-140 (Immigrant Petition)" state={shownState("i140")} onToggle={() => toggleSection("i140")} description="I-140 petition filing, receipt, and approval">
              <I140Section detailsOpen={detailsOpen} kindOpen={kindOpen} />
            </CollapsibleSection>
            )}
          </>
        )}

        {/* Green card Section: the I-485 or the consulate, and the card */}
        {workVisa || ownSteps || later.includes("greenCard") ? null : (
        <CollapsibleSection name="greenCard" picture="card" title="Green card (I-485 or consulate)" state={shownState("greenCard")} onToggle={() => toggleSection("greenCard")} description={HEARING_DATES_OPEN ? "The path to the card, its dates and receipts, the visa bulletin line, and any immigration court hearings" : "The path to the card, its dates and receipts, and the visa bulletin line"}>
          <GreenCardSection i485jOpen={i485jOpen} citizenshipOpen={citizenshipOpen} outcomesOpen={outcomesOpen} refusalOpen={refusalOpen} />
        </CollapsibleSection>
        )}

        <LaterSections
          heading={laterHeading(roadSections, later, held)}
          sections={later.map((name) => ({ name, title: name === "i140" ? petitionFormOf(formData) : (LATER_TITLE[name] ?? name) }))}
          onOpen={(name) => {
            focusNext(() => document.querySelector<HTMLElement>(`[data-section="${name}"] h2 button`));
            openSection(name);
          }}
        />

        {/* Job Description Section: a PERM posting's, so only a PERM case has one */}
        {road !== "perm" || workVisa ? null : (
          <JobDescriptionField
            inheritedPositionTitle={formData.positionTitle || ""}
            positionTitle={formData.jobDescriptionPositionTitle || ""}
            description={formData.jobDescription || ""}
            socCode={formData.socCode}
            templateId={formData.jobDescriptionTemplateId}
            onPositionTitleChange={handleJobDescPositionTitleChange}
            onDescriptionChange={handleJobDescriptionChange}
            onTemplateChange={handleJobDescTemplateChange}
          />
        )}

        {/* Notes Section */}
        <CollapsibleSection name="notes" title="Notes and settings" state={sectionStates.notes} onToggle={() => toggleSection("notes")} description="Case notes, journal entries, and preferences">
          <div className="space-y-6">
            <div className="space-y-2">
              <Label>Notes</Label>
              <NotesJournal notes={formData.notes} onChange={handleNotesChange} />
            </div>
            <SettingsToggles formData={formData} onChange={handleChange} />
          </div>
        </CollapsibleSection>

        {/* Sticky Footer */}
        <StickyFooter where={where} mode={mode} caseId={caseId} isDirty={isDirty} isSubmitting={isSubmitting || rhfIsSubmitting} isDeleting={isDeleting} isCancelNavigating={isCancelNavigating} onCancel={() => requestNavigation(handleCancelWithLoading)} onDeleteClick={() => setDeleteDialogOpen(true)} />

        {/* Dialogs */}
        <UnsavedChangesDialog open={shouldShowDialog} onStay={cancelNavigation} onLeave={() => { draft.drop(); confirmNavigation(); }} />

        {mode === "edit" && caseId && (
          <DeleteCaseDialog open={deleteDialogOpen} isDeleting={isDeleting} caseName={formData.positionTitle ? `${caseTitle(formData)} - ${formData.positionTitle}` : caseTitle(formData)} onCancel={() => setDeleteDialogOpen(false)} onConfirm={handleDeleteConfirm} />
        )}
      </form>
      </FormSectionProvider>
      </RequestArraysProvider>
    </FormProvider>
  );
}

// ============================================================================
// SUB-COMPONENTS
// ============================================================================

function ErrorSummary({ errors, errorCount, rfeEntries, onDismiss, onFieldClick }: { errors: Record<string, string>; errorCount: number; rfeEntries: CaseFormData["rfeEntries"]; onDismiss: () => void; onFieldClick: (field: string) => void }) {
  return (
    <div className="border border-destructive p-4" role="alert">
      <div className="flex items-start gap-3">
        <XCircleIcon className="size-6 text-destructive shrink-0 mt-0.5" />
        <div className="flex-1">
          <div className="flex items-center justify-between">
            <h2 className="font-heading font-bold text-destructive-text">{errorCount} {errorCount > 1 ? "errors" : "error"} to fix</h2>
            <button type="button" onClick={onDismiss} className="min-h-11 px-2 text-sm text-muted-foreground hover:text-foreground">Dismiss</button>
          </div>
          <p className="mb-3 text-sm text-muted-foreground">Fix these before saving:</p>
          <ul className="space-y-1">
            {Object.entries(errors).map(([field, message]) => {
              // An RFE's date names its form, the I-140's or the I-485's (rfeForms.ts)
              const label = getFieldLabel(field, { rfeEntries });
              return (
                <li key={field} className="flex items-center gap-2">
                  <span aria-hidden="true" className="text-destructive font-bold shrink-0">-</span>
                  <button type="button" onClick={() => onFieldClick(field)} className="min-h-11 py-1 text-left text-sm underline underline-offset-2 hover:text-destructive-text md:pointer-fine:min-h-0 flex-1">
                    <span className="font-semibold">{keepWhole(label)}:</span> {keepWhole(message)}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}

function WarningSummary({ warnings, warningCount }: { warnings: Record<string, string>; warningCount: number }) {
  return (
    <div className="border-2 border-data-warn p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="size-5 text-data-warn-ink shrink-0 mt-0.5" />
        <div className="flex-1">
          <h2 className="text-sm font-semibold text-data-warn-ink">{warningCount} {warningCount > 1 ? "warnings" : "warning"}</h2>
          <ul className="mt-1 space-y-0.5">
            {Object.entries(warnings).map(([field, message]) => (
              <li key={field} className="text-sm text-data-warn-ink">{message}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function SettingsToggles({ formData, onChange }: { formData: CaseFormData; onChange: (field: string, value: boolean) => void }) {
  return (
    <div className="pt-4 border-t-2 border-border space-y-4">
      <SettingsToggle id="calendarSync" label="Calendar sync" description="Sync deadlines to your Google Calendar" checked={formData.calendarSyncEnabled} onChange={(checked) => onChange("calendarSyncEnabled", checked)} />
      <SettingsToggle id="favorite" label="Bookmark" description="Keep this case easy to find" checked={formData.isFavorite} onChange={(checked) => onChange("isFavorite", checked)} />
      <SettingsToggle id="showOnTimeline" label="Show on timeline" description="Display this case on the timeline view" checked={formData.showOnTimeline} onChange={(checked) => onChange("showOnTimeline", checked)} />
    </div>
  );
}

function SettingsToggle({ id, label, description, checked, onChange }: { id: string; label: string; description: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex-1">
        <Label htmlFor={id} className="cursor-pointer font-medium">{label}</Label>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

const STAGE_NAMES: Partial<Record<SectionName, string>> = {
  pwd: "Prevailing wage",
  recruitment: "Recruitment",
  professional: "Professional recruitment",
  eta9089: "ETA 9089",
  i140: "I-140",
  i130: "I-130",
  greenCard: "Green card",
};

function StickyFooter({ where, mode, caseId, isDirty, isSubmitting, isDeleting, isCancelNavigating, onCancel, onDeleteClick }: { where: { at: number; total: number; name: string } | null; mode: "add" | "edit"; caseId?: Id<"cases">; isDirty: boolean; isSubmitting: boolean; isDeleting: boolean; isCancelNavigating: boolean; onCancel: () => void; onDeleteClick: () => void }) {
  // The chat bubble sits above this bar, clear of the save button.
  const barRef = usePublishBottomBar<HTMLDivElement>();
  return (
    // No entrance animation: it slid in 350ms after the form had appeared, a
    // late second arrival of the page's main controls.
    // One row at every width: the bar is over the form the whole time, and two rows hid a field on a phone. There, the
    // section is its number alone, Delete is its icon and "Unsaved changes" its mark, each still named in full for a
    // screen reader.
    <div ref={barRef} className="sticky bottom-0 left-0 right-0 z-10 border-t-2 border-[var(--object-border)] bg-background px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] md:pt-3 md:pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] border-2 shadow-hard-sm sm:shadow-hard">
      <div className="mx-auto flex max-w-5xl items-center gap-2 md:gap-4">
        {where ? (
          <p className="min-w-0 shrink-0 text-sm text-muted-foreground max-[359px]:sr-only md:shrink" data-testid="form-where">
            <span className="max-md:sr-only">Section </span>
            {`${where.at} of ${where.total}`}
            <span className="max-md:sr-only">
              {": "}
              {keepWhole(where.name)}
            </span>
          </p>
        ) : null}
        <div className="flex min-w-0 flex-1 items-center gap-2 md:gap-4">
          {mode === "edit" && caseId && (
            <Button
              type="button"
              variant="ghost"
              onClick={onDeleteClick}
              disabled={isSubmitting || isDeleting || isCancelNavigating}
              className="text-destructive-text"
              aria-label="Delete case"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              <span className="max-sm:hidden">Delete</span>
            </Button>
          )}
          {isDirty && !isSubmitting && !isCancelNavigating && (
            <p className="flex items-center gap-2 text-sm text-data-warn-ink" role="status">
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              <span className="max-sm:sr-only">Unsaved changes</span>
            </p>
          )}
          <div className="ml-auto flex items-center gap-2 md:gap-3">
            {/* Narrower padding on a phone: at 320px the two large buttons ran 23px past the screen. */}
            <Button type="button" variant="outline" size="lg" className="max-sm:px-3" onClick={onCancel} disabled={isSubmitting || isDeleting || isCancelNavigating} loading={isCancelNavigating} loadingText="Cancelling...">Cancel</Button>
            <Button type="submit" size="lg" className="max-sm:px-3" loading={isSubmitting} loadingText="Saving..." disabled={isSubmitting || isDeleting || isCancelNavigating}>Save case</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
