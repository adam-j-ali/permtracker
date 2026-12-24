/**
 * useFormErrors Hook
 *
 * Consolidates three error sources into a single unified error system:
 * 1. React Hook Form errors (rhfErrors)
 * 2. Legacy useState errors (from validation)
 * 3. Date field validation errors (from useDateFieldValidation)
 *
 * Priority order: RHF errors > legacy errors > date field errors
 * This ensures the most specific error is displayed for each field.
 */

"use client";

import { useEffect, useMemo, useState, useCallback } from "react";
import type { FieldErrors } from "react-hook-form";
import { errorsToFieldMap } from "@/components/forms/case-form.helpers";
import { stripIncompleteRecruitmentEntries, validateCaseForm, type CaseFormData } from "@/lib/forms/case-form-schema";

/** Who refused the save: the form's own check, which can be asked again, or the server. */
type RefusedBy = "form" | "server";

interface SubmitErrors {
  errors: Record<string, string>;
  by: RefusedBy;
  /** The form as it was refused, as JSON. */
  at: string;
}

const NO_ERRORS: SubmitErrors = { errors: {}, by: "form", at: "{}" };

/** The form field an error is about: a request's error, in either spelling, is about its list. */
function fieldOf(key: string): string {
  if (/^rfi/i.test(key)) return "rfiEntries";
  if (/^(rfe|[in]\d{3}[df]?Rfe)/.test(key)) return "rfeEntries";
  return key.split(".")[0]!;
}

/** The entries of `held` that still stand by `now`, each in the words that fit now; the same object when none changed. */
function stillHeld(held: Record<string, string>, now: Record<string, string>): Record<string, string> {
  const next = Object.fromEntries(Object.keys(held).flatMap((f) => (now[f] ? [[f, now[f]] as const] : [])));
  return JSON.stringify(next) === JSON.stringify(held) ? held : next;
}

/**
 * A refused save's errors after the form changed. The form's own check is run again and only what it still refuses
 * stays, so fixing one date also settles the dates judged against it; nothing the change breaks is added until the
 * next save. The server's errors, which the form can't judge, go when their own field changes.
 */
function settle(submit: SubmitErrors, json: string): SubmitErrors {
  if (Object.keys(submit.errors).length === 0) return submit;
  const values = JSON.parse(json) as CaseFormData;
  let errors: Record<string, string>;
  if (submit.by === "form") {
    errors = stillHeld(submit.errors, errorsToFieldMap(validateCaseForm(stripIncompleteRecruitmentEntries(values)).errors));
  } else {
    const at = JSON.parse(submit.at) as Record<string, unknown>;
    const same = (f: string) => JSON.stringify(at[f]) === JSON.stringify((values as unknown as Record<string, unknown>)[f]);
    errors = Object.fromEntries(Object.entries(submit.errors).filter(([key]) => same(fieldOf(key))));
    if (Object.keys(errors).length === Object.keys(submit.errors).length) return submit;
  }
  return errors === submit.errors ? submit : { ...submit, errors };
}

export interface UseFormErrorsResult {
  /**
   * Merged errors from all sources (RHF, legacy, date validation)
   */
  mergedErrors: Record<string, string>;

  /**
   * Total count of merged errors
   */
  errorCount: number;

  /**
   * Warnings (soft errors that don't block submission)
   */
  warnings: Record<string, string>;

  /**
   * Count of warnings
   */
  warningCount: number;

  /**
   * Whether to show the error summary panel
   */
  showErrorSummary: boolean;

  /**
   * Set show error summary state
   */
  setShowErrorSummary: (show: boolean) => void;

  /**
   * Set a refused save's errors: the form's own check's (validateCaseForm), or the server's
   */
  setLegacyErrors: (errors: Record<string, string>, by?: RefusedBy) => void;

  /**
   * Set warnings
   */
  setWarnings: (warnings: Record<string, string>) => void;

  /**
   * Clear a specific field's legacy error
   */
  clearFieldError: (field: string) => void;

  /**
   * Clear all legacy errors
   */
  clearAllErrors: () => void;

  /**
   * Clear professional field errors (when isProfessionalOccupation is toggled off)
   */
  clearProfessionalErrors: () => void;
}

/**
 * Extract flat error messages from RHF nested error structure
 */
function extractRhfErrors(rhfErrors: FieldErrors<CaseFormData>): Record<string, string> {
  const result: Record<string, string> = {};

  function extractNested(errors: FieldErrors, prefix = ""): void {
    for (const [key, value] of Object.entries(errors)) {
      if (value && typeof value === "object") {
        if ("message" in value && typeof value.message === "string") {
          const fieldKey = prefix ? `${prefix}.${key}` : key;
          result[fieldKey] = value.message;
        } else if (!("ref" in value)) {
          // Nested object (array fields like rfiEntries[0].receivedDate)
          extractNested(value as FieldErrors, prefix ? `${prefix}.${key}` : key);
        }
      }
    }
  }

  extractNested(rhfErrors);
  return result;
}

/**
 * Hook for managing unified form errors from multiple sources
 *
 * @param rhfErrors - React Hook Form errors from formState
 * @param dateFieldErrors - Errors from useDateFieldValidation hook
 * @param formData - The form's values now, which a refused save's errors are checked against again
 */
export function useFormErrors(
  rhfErrors: FieldErrors<CaseFormData>,
  dateFieldErrors: Record<string, string | undefined>,
  formData: CaseFormData
): UseFormErrorsResult {
  const [submitErrors, setSubmitErrors] = useState<SubmitErrors>(NO_ERRORS);
  const legacyErrors = submitErrors.errors;
  const formJson = JSON.stringify(formData);
  const [warnings, setWarningsState] = useState<Record<string, string>>({});
  const [showErrorSummary, setShowErrorSummary] = useState(false);

  useEffect(() => {
    setSubmitErrors((prev) => settle(prev, formJson));
  }, [formJson]);

  // Merge all error sources with priority: RHF > legacy > date field
  const mergedErrors = useMemo(() => {
    const merged: Record<string, string> = { ...legacyErrors };

    // Add date field errors if not already present
    for (const [field, error] of Object.entries(dateFieldErrors)) {
      if (error && !merged[field]) {
        merged[field] = error;
      }
    }

    // Add RHF errors (highest priority, overwrites others)
    const rhfFlat = extractRhfErrors(rhfErrors);
    for (const [field, error] of Object.entries(rhfFlat)) {
      merged[field] = error;
    }

    return merged;
  }, [legacyErrors, dateFieldErrors, rhfErrors]);

  const errorCount = Object.keys(mergedErrors).length;
  const warningCount = Object.keys(warnings).length;

  const setLegacyErrors = useCallback(
    (errors: Record<string, string>, by: RefusedBy = "form") => setSubmitErrors({ errors, by, at: formJson }),
    [formJson]
  );

  const setWarnings = useCallback((newWarnings: Record<string, string>) => {
    setWarningsState(newWarnings);
  }, []);

  const clearFieldError = useCallback((field: string) => {
    setSubmitErrors((prev) => {
      if (!(field in prev.errors)) return prev;
      const errors = { ...prev.errors };
      delete errors[field];
      return { ...prev, errors };
    });
  }, []);

  const clearAllErrors = useCallback(() => {
    setSubmitErrors(NO_ERRORS);
    setWarningsState({});
    setShowErrorSummary(false);
  }, []);

  const clearProfessionalErrors = useCallback(() => {
    setSubmitErrors((prev) => {
      const next = { ...prev.errors };
      delete next["additionalRecruitmentStartDate"];
      delete next["additionalRecruitmentEndDate"];
      for (const key of Object.keys(next)) {
        if (key.startsWith("additionalRecruitmentMethods")) {
          delete next[key];
        }
      }
      return { ...prev, errors: next };
    });
    setWarningsState((prev) => {
      const next = { ...prev };
      delete next["additionalRecruitmentStartDate"];
      delete next["additionalRecruitmentEndDate"];
      for (const key of Object.keys(next)) {
        if (key.startsWith("additionalRecruitmentMethods")) {
          delete next[key];
        }
      }
      return next;
    });
  }, []);

  return {
    mergedErrors,
    errorCount,
    warnings,
    warningCount,
    showErrorSummary,
    setShowErrorSummary,
    setLegacyErrors,
    setWarnings,
    clearFieldError,
    clearAllErrors,
    clearProfessionalErrors,
  };
}
