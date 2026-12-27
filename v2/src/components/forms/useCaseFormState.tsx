"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { FormProvider, useForm } from "react-hook-form";

import type { Id } from "@convex/_generated/dataModel";
import { useDateFieldValidation } from "@/hooks/useDateFieldValidation";
import { useFormCalculations } from "@/hooks/useFormCalculations";
import { useFormErrors } from "@/hooks/useFormErrors";
import { useFormSubmission } from "@/hooks/useFormSubmission";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { caseFormSchema, validateStatusSelection, type CaseFormData } from "@/lib/forms/case-form-schema";
import { getAllDateConstraints } from "@/lib/forms/date-constraints";
import { zod4Resolver } from "@/lib/forms/zod4-resolver";
import { toast } from "@/lib/toast";

import { initializeFormData } from "./case-form.helpers";
import { RequestArraysProvider } from "./CaseFormContext";
import { useCaseDraft } from "./useCaseDraft";
import { FormSectionProvider, type FormSectionContextValue } from "./useCaseFormSection";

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

/** A stored case as a form opens on it: Convex's whole numbers become plain ones, and the form picks out its own fields. */
export function storedCaseValues(caseData: Readonly<Record<string, unknown>>): CaseFormInitialData {
  return {
    ...caseData,
    recruitmentApplicantsCount: Number(caseData.recruitmentApplicantsCount || 0),
    pwdWageAmount: caseData.pwdWageAmount == null ? undefined : Number(caseData.pwdWageAmount),
  } as CaseFormInitialData;
}

/** A form that stays open after a save has nowhere to go. */
const stay = () => {};

export interface CaseFormStateOptions {
  mode: "add" | "edit";
  /** Whose words the fields use: a case manager's, or the person's whose case it is. */
  side?: FormSectionContextValue["side"];
  caseId?: Id<"cases">;
  initialData?: CaseFormInitialData;
  onSuccess: (formDataOrCaseId: CaseFormData | Id<"cases">) => void | Promise<void>;
  /** A save that was refused, once what's wrong is on the form. */
  onRefused: (fields: readonly string[]) => void;
  savedMessage?: string;
  /** Whether a save leaves the page. One that stays keeps asking about unsaved changes after it, and doesn't hold Back. */
  leavesOnSave?: boolean;
}

/**
 * The state of a case being filled in: its values, the dates worked out from them, what's wrong with them, the draft
 * kept in this tab, and the save. The case form and the recruitment guide (RecruitmentGuide.tsx) are two ways to draw
 * it, so both keep every rule and send only what changed.
 */
export function useCaseFormState({ mode, side = "firm", caseId, initialData, onSuccess, onRefused, savedMessage, leavesOnSave = true }: CaseFormStateOptions) {
  const { isSigningOut } = useAuthContext();

  // ============================================================================
  // REACT HOOK FORM SETUP
  // ============================================================================

  const defaultValues = useMemo(
    () => initializeFormData(mode, initialData),
    [mode, initialData]
  );
  // What the form opened with. The page keeps reading the case, so `defaultValues` follows a change made elsewhere;
  // the boxes don't, and a save compares them with this (changedCasePayload).
  const [opened, setOpened] = useState(defaultValues);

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

  const [startJson, setStartJson] = useState<string | null>(null);
  const [trackDirty, setTrackDirty] = useState(false);
  // Track the real submission state from useFormSubmission (synced via effect below).
  // rhfIsSubmitting alone is insufficient — the form bypasses RHF's handleSubmit.
  const [formSubmitting, setFormSubmitting] = useState(false);
  const { isDirty, setDirty, shouldShowDialog, requestNavigation, confirmNavigation, cancelNavigation, markNavigating } = useUnsavedChanges({
    isSubmitting: rhfIsSubmitting || formSubmitting,
    disabled: isSigningOut,
    holdBack: leavesOnSave,
  });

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
        toast.info((side === "own" && cleared.ownReason) || cleared.reason, { duration: 4000 });
      }
      // Validation happens on blur (handleFieldBlur) to prevent error flash while typing
    },
    [handleChange, side, triggerCalculation]
  );

  const handleFieldBlur = useCallback(
    (field: string, value: string | undefined) => {
      validateField(field, value);
    },
    [validateField]
  );

  /** What's on the form now is what's saved: the next save sends only what changes from here. */
  const markSaved = useCallback(() => {
    const now = getValues();
    setOpened(now);
    setStartJson(JSON.stringify(now));
    draft.drop();
  }, [getValues, draft]);

  // ============================================================================
  // SUBMISSION
  // ============================================================================

  const { isSubmitting, handleSubmit: submitHandler } = useFormSubmission({
    mode,
    caseId,
    opened,
    latest: defaultValues,
    onSuccess: async (saved) => {
      if (!leavesOnSave) markSaved();
      await onSuccess(saved);
    },
    markNavigating: leavesOnSave ? markNavigating : stay,
    setDateServerErrors,
    setLegacyErrors,
    setWarnings,
    setShowErrorSummary,
    onRefused,
    savedMessage,
    clearAllErrors,
    onAuthError: () => setDirty(false),
  });

  // Sync real submission state to unsaved changes hook (declared above useUnsavedChanges)
  useEffect(() => {
    setFormSubmitting(isSubmitting);
  }, [isSubmitting]);

  const handleSubmit = useCallback(
    (event: FormEvent) => submitHandler(event, getValues),
    [submitHandler, getValues]
  );

  /** Back to what was last saved. */
  const undoUnsaved = useCallback(() => {
    if (startJson === null) return;
    // A field that held nothing isn't in the saved copy, so what was typed in one is cleared by name.
    const typed = Object.fromEntries(Object.keys(getValues()).map((field) => [field, undefined]));
    setFormData({ ...typed, ...(JSON.parse(startJson) as CaseFormData) });
    clearAllErrors();
    rhfClearErrors();
  }, [startJson, getValues, setFormData, clearAllErrors, rhfClearErrors]);

  const fields: FormSectionContextValue = {
    mode,
    side,
    formData,
    errors: mergedErrors,
    warnings,
    autoCalculatedFields,
    dateConstraints,
    validationStates: fieldStates,
    fieldDisabledStates: allFieldDisabledStates,
    onChange: handleChange,
    onDateChange: handleDateChange,
    onBlur: handleFieldBlur,
    isAutoStatusEnabled,
    onAutoStatusToggle: handleAutoStatusToggle,
    onCaseStatusChange: handleCaseStatusChange,
    onProgressStatusChange: handleProgressStatusChange,
    suggestedCaseStatus,
    suggestedProgressStatus,
  };

  return {
    form,
    fields,
    problems: { count: mergedErrorCount, warningCount, shown: showErrorSummary, show: setShowErrorSummary, clear: clearAllErrors },
    draft: { ...draft, take: takeDraft },
    unsaved: { isDirty, asking: shouldShowDialog, leave: requestNavigation, confirm: confirmNavigation, cancel: cancelNavigation },
    save: { isSubmitting: isSubmitting || rhfIsSubmitting, submit: handleSubmit, undoUnsaved },
  };
}

export type CaseFormState = ReturnType<typeof useCaseFormState>;

/** Around whatever draws a case's fields: each part reads the state from here. */
export function CaseFormStateProvider({ state, children }: { state: CaseFormState; children: ReactNode }) {
  return (
    <FormProvider {...state.form}>
      {/* The RFI and RFE arrays, one field array each for the whole form: the I-140's and the I-485's RFE lists share it */}
      <RequestArraysProvider>
        <FormSectionProvider {...state.fields}>{children}</FormSectionProvider>
      </RequestArraysProvider>
    </FormProvider>
  );
}
