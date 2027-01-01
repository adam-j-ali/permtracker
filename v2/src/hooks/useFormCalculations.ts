"use client";

import { dolNumberKey } from "@convex/lib/dolCaseNumber";
import { useState, useCallback, useMemo } from "react";
import { captureError } from "@/lib/sentry";
import { auditFieldsOf } from "@convex/lib/perm/deadlines/auditAnswer";
import {
  calculatePWDExpiration,
  noticeOfFilingEndAfterStartChange,
  jobOrderEndAfterStartChange,
  determinationAfterFilingChange,
  calculateI140FilingDeadline,
  calculateAutoStatus as calculateAutoStatusFromPerm,
  pickGreenCardFields,
  secondAdInJournal,
} from "@/lib/perm";
import type { CaseFormData } from "@/lib/forms";
import type { CaseStatus, ProgressStatus } from "@/lib/perm";

/** Field dependencies for auto-calculation cascade. Only fields with dependencies are listed. */
const FIELD_DEPENDENCIES: Partial<Record<keyof CaseFormData, (keyof CaseFormData)[]>> = {
  // The determination stays while it's after the filing date, and is cleared otherwise (cascade.ts)
  pwdFilingDate: ["pwdDeterminationDate"],
  // Clear-only: clearing parent clears user-entered child (prevents soft-lock on disabled fields)
  sundayAdFirstDate: ["sundayAdSecondDate"],
  eta9089FilingDate: ["eta9089AuditDate", "eta9089CertificationDate", "eta9089DenialDate"],
  eta9089DenialDate: ["eta9089ReconsiderationDate", "eta9089BalcaRequestDate"],
  eta9089ReconsiderationDate: ["eta9089ReconsiderationDeniedDate"],
  i140FilingDate: ["i140ReceiptDate", "i140ApprovalDate", "i140DenialDate"],
  // Auto-calculated: changing parent recalculates child
  pwdDeterminationDate: ["pwdExpirationDate"],
  noticeOfFilingStartDate: ["noticeOfFilingEndDate"],
  jobOrderStartDate: ["jobOrderEndDate"],
  eta9089CertificationDate: ["eta9089ExpirationDate"],
  // Mutual exclusivity
  i140ApprovalDate: ["i140DenialDate"],
  i140DenialDate: ["i140ApprovalDate"],
};

export interface AutoStatusResult {
  caseStatus: CaseStatus;
  progressStatus: ProgressStatus;
}

/** DOL's status on the case as saved, and the number it was read for: a number typed over that one has no status yet. */
export interface SavedDolStatus {
  caseNumber?: string | null;
  liveStatus?: string | null;
}

/**
 * Calculate the appropriate case and progress status based on current form data.
 * Checks stages in reverse order (I-140 → ETA9089 → Recruitment → PWD).
 *
 * This is a wrapper around the central PERM module's calculateAutoStatus function.
 * The central function is the single source of truth for status calculation.
 */
export function calculateAutoStatus(formData: Partial<CaseFormData>, dol?: SavedDolStatus): AutoStatusResult {
  return calculateAutoStatusFromPerm({
    liveStatus: dol?.liveStatus && dolNumberKey(formData.caseNumber) === dolNumberKey(dol.caseNumber) ? dol.liveStatus : undefined,
    // A step's own number starts the step (convex/lib/perm/statusCalculation.ts, stepsBegun)
    caseNumber: formData.caseNumber,
    eta9089CaseNumber: formData.eta9089CaseNumber,
    pwdCaseNumber: formData.pwdCaseNumber,
    i130ReceiptNumber: formData.i130ReceiptNumber,
    i140ReceiptNumber: formData.i140ReceiptNumber,
    i485ReceiptNumber: formData.i485ReceiptNumber,
    i485jReceiptNumber: formData.i485jReceiptNumber,
    eadReceiptNumber: formData.eadReceiptNumber,
    apReceiptNumber: formData.apReceiptNumber,
    // RFI/RFE entries
    rfiEntries: formData.rfiEntries,
    rfeEntries: formData.rfeEntries,
    // I-140 dates
    i140ApprovalDate: formData.i140ApprovalDate,
    i140DenialDate: formData.i140DenialDate,
    i140FilingDate: formData.i140FilingDate,
    i140ReceiptDate: formData.i140ReceiptDate,
    // ETA 9089 dates
    eta9089CertificationDate: formData.eta9089CertificationDate,
    eta9089FilingDate: formData.eta9089FilingDate,
    eta9089DenialDate: formData.eta9089DenialDate,
    ...auditFieldsOf(formData),
    eta9089ReconsiderationDate: formData.eta9089ReconsiderationDate,
    eta9089ReconsiderationDeniedDate: formData.eta9089ReconsiderationDeniedDate,
    eta9089BalcaRequestDate: formData.eta9089BalcaRequestDate,
    // PWD dates
    pwdDeterminationDate: formData.pwdDeterminationDate,
    pwdFilingDate: formData.pwdFilingDate,
    // Recruitment dates
    jobOrderStartDate: formData.jobOrderStartDate,
    jobOrderEndDate: formData.jobOrderEndDate,
    sundayAdFirstDate: formData.sundayAdFirstDate,
    sundayAdSecondDate: formData.sundayAdSecondDate,
    noticeOfFilingStartDate: formData.noticeOfFilingStartDate,
    noticeOfFilingEndDate: formData.noticeOfFilingEndDate,
    // Professional occupation
    isProfessionalOccupation: formData.isProfessionalOccupation,
    additionalRecruitmentMethods: formData.additionalRecruitmentMethods,
    additionalRecruitmentEndDate: formData.additionalRecruitmentEndDate,
    // Past the I-140: the choice, the I-485 or consular processing dates, the card
    ...pickGreenCardFields(formData),
  });
}

/** Legacy wrapper for backward compatibility */
export function detectProgressStatus(formData: Partial<CaseFormData>, dol?: SavedDolStatus): ProgressStatus {
  return calculateAutoStatus(formData, dol).progressStatus;
}

/** Legacy wrapper for backward compatibility */
export function detectCaseStatusAdvancement(formData: Partial<CaseFormData>, dol?: SavedDolStatus): CaseStatus | null {
  const currentStatus = formData.caseStatus || "pwd";
  const autoStatus = calculateAutoStatus(formData, dol);
  return autoStatus.caseStatus !== currentStatus ? autoStatus.caseStatus : null;
}

/**
 * Calculate the new value for a dependent field based on source field change.
 * Returns undefined on calculation failure (with logging).
 */
function calculateDependentValue(
  sourceField: keyof CaseFormData,
  dependentField: keyof CaseFormData,
  formData: CaseFormData
): string | undefined {
  try {
    // PWD expiration calculation
    if (sourceField === "pwdDeterminationDate" && dependentField === "pwdExpirationDate") {
      if (!formData.pwdDeterminationDate) {
        return undefined;
      }
      return calculatePWDExpiration(formData.pwdDeterminationDate);
    }

    // The determination: kept while it's after the filing date, cleared when it no longer is or the filing is gone
    if (sourceField === "pwdFilingDate" && dependentField === "pwdDeterminationDate") {
      return determinationAfterFilingChange(formData.pwdFilingDate, formData.pwdDeterminationDate) ?? undefined;
    }

    // Notice of Filing end: an end still 10 business days on stays, otherwise the 10th business day
    if (sourceField === "noticeOfFilingStartDate" && dependentField === "noticeOfFilingEndDate") {
      if (!formData.noticeOfFilingStartDate) {
        return undefined;
      }
      return noticeOfFilingEndAfterStartChange(formData.noticeOfFilingStartDate, formData.noticeOfFilingEndDate);
    }

    // Job order end: an end still 30 days on stays, otherwise the 30th day
    if (sourceField === "jobOrderStartDate" && dependentField === "jobOrderEndDate") {
      if (!formData.jobOrderStartDate) {
        return undefined;
      }
      return jobOrderEndAfterStartChange(formData.jobOrderStartDate, formData.jobOrderEndDate);
    }

    // ETA 9089 expiration: certification + 179 days, the date DOL prints
    if (sourceField === "eta9089CertificationDate" && dependentField === "eta9089ExpirationDate") {
      if (!formData.eta9089CertificationDate) {
        return undefined;
      }
      // On the day's own string: a Date at local midnight lost a day where the 179 days cross the November clock change.
      return calculateI140FilingDeadline(formData.eta9089CertificationDate);
    }

    // The RFI due date (+30 days) is calculated per entry in RequestEntry,
    // when its received date changes.

    // I-140 approval/denial mutual exclusivity
    // When approval date is set, clear denial date
    if (sourceField === "i140ApprovalDate" && dependentField === "i140DenialDate") {
      return formData.i140ApprovalDate ? undefined : formData.i140DenialDate;
    }
    // When denial date is set, clear approval date
    if (sourceField === "i140DenialDate" && dependentField === "i140ApprovalDate") {
      return formData.i140DenialDate ? undefined : formData.i140ApprovalDate;
    }

    // A professional journal ad stands without the Sunday ad's date
    if (sourceField === "sundayAdFirstDate" && secondAdInJournal(formData)) {
      return formData.sundayAdSecondDate;
    }

    // Default clear-only behavior: clear dependent when source is cleared, keep value otherwise
    const sourceValue = formData[sourceField];
    if (!sourceValue) {
      return undefined;
    }
    return formData[dependentField] as string | undefined;
  } catch (error) {
    console.error(
      `[useFormCalculations] Failed to calculate ${String(dependentField)} from ${String(sourceField)}:`,
      { sourceValue: formData[sourceField], error }
    );
    captureError(error, { operation: 'calculateDependentValue' });
    return undefined;
  }
}

export interface ClearedFieldInfo {
  field: keyof CaseFormData;
  reason: string;
  /** The same on a person's own case, when the case manager's words name what it calls something else. */
  ownReason?: string;
}

/**
 * What changing one field changes with it: the dates worked out from it, and the ones it clears, a step further down for
 * each cleared one. The case form and a fact edited on the case page (src/lib/cases/factEdit.ts) both use it.
 */
export function cascadeFieldChange(
  before: CaseFormData,
  after: CaseFormData,
  fieldName: keyof CaseFormData,
  auto: ReadonlySet<keyof CaseFormData> = new Set(),
  manual: ReadonlySet<keyof CaseFormData> = new Set(),
): { updates: Partial<CaseFormData>; autoFields: Set<keyof CaseFormData>; clearedFields: ClearedFieldInfo[] } {
  const dependentFields = FIELD_DEPENDENCIES[fieldName] ?? [];
  const updates: Partial<CaseFormData> = {};
  const autoFields = new Set(auto);
  const clearedFields: ClearedFieldInfo[] = [];

  // Process dependents and collect fields that were cleared for recursive cascade
  const fieldsToRecurse: (keyof CaseFormData)[] = [];

  for (const dependentField of dependentFields) {
    if (manual.has(dependentField)) continue;

    const oldValue = before[dependentField];
    const newValue = calculateDependentValue(fieldName, dependentField, after);
    (updates as Record<string, unknown>)[dependentField] = newValue;

    if (newValue !== undefined) {
      // A value the rule kept as it was (a determination still after the filing, a longer end) is the
      // person's own, so it's marked auto-calculated only when the rule changed it or it already was.
      if (newValue !== oldValue || auto.has(dependentField)) autoFields.add(dependentField);
    } else {
      autoFields.delete(dependentField);
      if (oldValue) {
        // Track for recursive cascade (e.g., filing→determination→expiration)
        fieldsToRecurse.push(dependentField);
        // Say why a date the person entered went away
        const clearReasons: Record<string, Pick<ClearedFieldInfo, "reason" | "ownReason">> = {
          "i140ApprovalDate:i140DenialDate": { reason: "I-140 Denial date cleared because approval date was entered" },
          "i140DenialDate:i140ApprovalDate": { reason: "I-140 Approval date cleared because denial date was entered" },
        };
        if (after.pwdFilingDate) {
          clearReasons["pwdFilingDate:pwdDeterminationDate"] = {
            reason: "PWD determination date cleared: it has to come after the filing date",
            ownReason: "The day DOL set the wage is empty again: it has to come after the day the request was filed.",
          };
        }
        const key = `${fieldName}:${dependentField}`;
        if (clearReasons[key]) {
          clearedFields.push({ field: dependentField, ...clearReasons[key] });
        }
      }
    }
  }

  // Recursive cascade: process dependents of cleared fields
  // e.g., clearing pwdFilingDate clears pwdDeterminationDate, which then clears pwdExpirationDate
  const cascaded = { ...after, ...updates };
  for (const clearedField of fieldsToRecurse) {
    const childDeps = FIELD_DEPENDENCIES[clearedField] ?? [];
    for (const childDep of childDeps) {
      if (manual.has(childDep)) continue;
      if (childDep in updates) continue; // Already processed

      const oldChildValue = before[childDep];
      const newChildValue = calculateDependentValue(clearedField, childDep, cascaded);
      (updates as Record<string, unknown>)[childDep] = newChildValue;

      if (newChildValue !== undefined) {
        autoFields.add(childDep);
      } else {
        autoFields.delete(childDep);
      }

      if (newChildValue !== oldChildValue) {
        (cascaded as Record<string, unknown>)[childDep] = newChildValue;
      }
    }
  }

  return { updates, autoFields, clearedFields };
}

export interface UseFormCalculationsResult {
  autoCalculatedFields: Set<keyof CaseFormData>;
  triggerCalculation: (fieldName: keyof CaseFormData, updatedValue?: string) => ClearedFieldInfo[];
  markAsManual: (fieldName: keyof CaseFormData) => void;
  clearManualOverride: (fieldName: keyof CaseFormData) => void;
  suggestedProgressStatus: ProgressStatus | null;
  suggestedCaseStatus: CaseStatus | null;
  isProgressStatusOverridden: boolean;
  markProgressStatusOverridden: () => void;
  clearProgressStatusOverride: () => void;
  isCaseStatusOverridden: boolean;
  markCaseStatusOverridden: () => void;
  clearCaseStatusOverride: () => void;
}

/** Hook for managing boolean override state with mark/clear functions */
function useBooleanOverride(initial: boolean): [boolean, () => void, () => void] {
  const [value, setValue] = useState(initial);
  const mark = useCallback(() => setValue(true), []);
  const clear = useCallback(() => setValue(false), []);
  return [value, mark, clear];
}

/**
 * Hook for managing auto-calculation cascade in case forms.
 * Handles date dependencies (PWD → expiration, etc.) and status suggestions.
 */
export function useFormCalculations(
  formData: CaseFormData,
  setFormData: (data: CaseFormData) => void,
  initialStatusOverride?: boolean,
  dol?: SavedDolStatus
): UseFormCalculationsResult {
  const savedNumber = dol?.caseNumber;
  const savedStatus = dol?.liveStatus;
  const [autoCalculatedFields, setAutoCalculatedFields] = useState<Set<keyof CaseFormData>>(
    new Set()
  );
  const [manualOverrides, setManualOverrides] = useState<Set<keyof CaseFormData>>(new Set());

  const [isProgressStatusOverridden, markProgressStatusOverridden, clearProgressStatusOverride] =
    useBooleanOverride(initialStatusOverride ?? false);
  const [isCaseStatusOverridden, markCaseStatusOverridden, clearCaseStatusOverride] =
    useBooleanOverride(initialStatusOverride ?? false);

  const suggestedProgressStatus = useMemo(() => {
    if (isProgressStatusOverridden) return null;
    const detected = detectProgressStatus(formData, { caseNumber: savedNumber, liveStatus: savedStatus });
    return detected !== formData.progressStatus ? detected : null;
  }, [formData, isProgressStatusOverridden, savedNumber, savedStatus]);

  const suggestedCaseStatus = useMemo(() => {
    if (isCaseStatusOverridden) return null;
    const detected = detectCaseStatusAdvancement(formData, { caseNumber: savedNumber, liveStatus: savedStatus });
    return detected !== formData.caseStatus ? detected : null;
  }, [formData, isCaseStatusOverridden, savedNumber, savedStatus]);

  const triggerCalculation = useCallback(
    (fieldName: keyof CaseFormData, updatedValue?: string): ClearedFieldInfo[] => {
      const effective = updatedValue !== undefined ? { ...formData, [fieldName]: updatedValue } : formData;
      const { updates, autoFields, clearedFields } = cascadeFieldChange(formData, effective, fieldName, autoCalculatedFields, manualOverrides);
      if (Object.keys(updates).length > 0) {
        // Convert undefined → "" so cleared values persist through save.
        // Convex strips undefined from mutation args, causing ?? fallback to old DB value.
        // Empty strings pass through as real values: "" ?? oldValue === ""
        const persistableUpdates: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(updates)) {
          // A field that held nothing has nothing to clear: marked cleared, it read as a change nobody made.
          if (value === undefined && !formData[key as keyof CaseFormData]) continue;
          persistableUpdates[key] = value === undefined ? "" : value;
        }
        setFormData({ ...effective, ...persistableUpdates } as CaseFormData);
        setAutoCalculatedFields(autoFields);
      }
      return clearedFields;
    },
    [formData, setFormData, autoCalculatedFields, manualOverrides]
  );

  const markAsManual = useCallback((fieldName: keyof CaseFormData) => {
    setManualOverrides((prev) => new Set([...prev, fieldName]));
    setAutoCalculatedFields((prev) => {
      const next = new Set(prev);
      next.delete(fieldName);
      return next;
    });
  }, []);

  const clearManualOverride = useCallback((fieldName: keyof CaseFormData) => {
    setManualOverrides((prev) => {
      const next = new Set(prev);
      next.delete(fieldName);
      return next;
    });
  }, []);

  return useMemo(
    () => ({
      autoCalculatedFields,
      triggerCalculation,
      markAsManual,
      clearManualOverride,
      suggestedProgressStatus,
      suggestedCaseStatus,
      isProgressStatusOverridden,
      markProgressStatusOverridden,
      clearProgressStatusOverride,
      isCaseStatusOverridden,
      markCaseStatusOverridden,
      clearCaseStatusOverride,
    }),
    [
      autoCalculatedFields,
      triggerCalculation,
      markAsManual,
      clearManualOverride,
      suggestedProgressStatus,
      suggestedCaseStatus,
      isProgressStatusOverridden,
      markProgressStatusOverridden,
      clearProgressStatusOverride,
      isCaseStatusOverridden,
      markCaseStatusOverridden,
      clearCaseStatusOverride,
    ]
  );
}
