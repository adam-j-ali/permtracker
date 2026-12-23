"use client";

import * as React from "react";
import { FormField } from "@/components/forms/FormField";
import { DateInput } from "@/components/forms/DateInput";
import { SelectInput } from "@/components/forms/SelectInput";
import { Input } from "@/components/ui/input";
import { usePWDSection } from "@/components/forms/useCaseFormSection";
import type { DateConstraint } from "@/lib/forms/date-constraints";
import type { ValidationState } from "@/hooks/useDateFieldValidation";
import { CharLimit } from "@/components/ui/char-limit";
import { DolNumberFinder } from "@/components/forms/DolNumberFinder";
import { DolRecordFill } from "@/components/forms/DolRecordFill";
import { WAGE_LEVEL_CHOICES } from "@/lib/caseChoices";
import { PwdReviewFields } from "./DolReviewFields";
import type { DolReviewField } from "@convex/lib/dolReviewSteps";
import { offeredWageWarning } from "@convex/lib/offeredWage";
import { easternDay } from "@/lib/time";
import { PWD_RFI_FIELDS, PWD_RFI_LABELS, type PwdRfiField } from "@convex/lib/perm/deadlines/pwdRfi";

// ============================================================================
// TYPES
// ============================================================================

export interface PWDSectionProps {
  /** Whether a case may keep the wage the employer offers yet (OFFERED_WAGE_OPEN); one already held always shows. */
  offeredWageOpen?: boolean;
  /** Whether a case may keep a wage review yet (DOL_REVIEW_STEPS_OPEN); one already held always shows. */
  reviewOpen?: boolean;
  /**
   * Form field values (optional when using FormSectionProvider context)
   */
  values?: {
    pwdFilingDate?: string;
    pwdDeterminationDate?: string;
    pwdExpirationDate?: string;
    pwdRfiReceivedDate?: string;
    pwdRfiDueDate?: string;
    pwdRfiSubmittedDate?: string;
    pwdCaseNumber?: string;
    pwdWageAmount?: number;
    offeredWageAmount?: number;
    pwdWageLevel?: string;
  } & Partial<Record<DolReviewField, string>>;

  /**
   * Validation errors keyed by field name (optional when using context)
   */
  errors?: Record<string, string>;

  /**
   * Set of field names that were auto-calculated (optional when using context)
   */
  autoCalculatedFields?: Set<string>;

  /**
   * Date constraints for each field (min/max dates) (optional when using context)
   */
  dateConstraints?: Record<string, DateConstraint>;

  /**
   * Validation states for each field (valid/warning/error) (optional when using context)
   */
  validationStates?: Record<string, ValidationState>;

  /**
   * Field disabled states based on missing dependencies (optional when using context)
   * e.g., determination date disabled until filing date is entered
   */
  fieldDisabledStates?: Record<string, { disabled: boolean; reason?: string }>;

  /**
   * Change handler for field updates (optional when using context)
   */
  onChange?: (field: string, value: string | number | undefined) => void;

  /**
   * Optional date change handler for triggering calculations
   */
  onDateChange?: (field: string, value: string) => void;

  /**
   * Optional blur handler for inline validation
   */
  onBlur?: (field: string, value: string | undefined) => void;
}

// ============================================================================
// CONSTANTS
// ============================================================================

/**
 * Wage level options (DOL PERM regulation)
 */
const WAGE_LEVEL_OPTIONS = [...WAGE_LEVEL_CHOICES];

const RFI_HINTS: Record<PwdRfiField, string> = {
  pwdRfiReceivedDate: "If DOL asked for more information",
  pwdRfiDueDate: "The day printed on DOL's notice. We'll remind you before it",
  pwdRfiSubmittedDate: "Stops the reminders",
};

// ============================================================================
// COMPONENT
// ============================================================================

/**
 * PWDSection Component
 *
 * Form section for PWD (Prevailing Wage Determination) information.
 * Includes filing/determination/expiration dates, case number, wage amount, and wage level.
 *
 * Features:
 * - Auto-calculated expiration date (disabled field)
 * - "Auto" badge on auto-calculated fields
 * - Date change callback for parent to trigger calculations
 * - 3-column responsive grid layout
 * - PWD status color indicator (#0066FF blue)
 * - Full validation error display
 *
 * Auto-calculation rules (from perm_flow.md):
 * - If determination date is Apr 2 - Jun 30: expiration = determination + 90 days
 * - If determination date is Jul 1 - Dec 31: expiration = Jun 30 of following year
 * - If determination date is Jan 1 - Apr 1: expiration = Jun 30 of same year
 *
 * @example
 * ```tsx
 * <PWDSection
 *   values={formValues}
 *   errors={validationErrors}
 *   autoCalculatedFields={new Set(['pwdExpirationDate'])}
 *   onChange={(field, value) => setFormValues({ ...formValues, [field]: value })}
 *   onDateChange={(field, value) => handleDateCalculation(field, value)}
 * />
 * ```
 */
export function PWDSection(props: PWDSectionProps) {
  // Use hook to get values from context OR props (backward compatible)
  const {
    values,
    errors,
    autoCalculatedFields,
    dateConstraints,
    validationStates,
    fieldDisabledStates,
    onChange,
    onDateChange,
    onBlur,
  } = usePWDSection(props);

  // The offered wage beside the prevailing one, while a case may keep it.
  const wageWarning = offeredWageWarning(values);

  // Generic input handler for text and number fields
  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type } = event.target;

    // Convert number inputs to numeric values
    if (type === 'number') {
      const numericValue = value === '' ? undefined : Number(value);
      (onChange as (field: string, value: string | number | undefined) => void)(name, numericValue);
    } else {
      (onChange as (field: string, value: string | undefined) => void)(name, value || undefined);
    }
  };

  // Generic select handler
  const handleSelectChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const { name, value } = event.target;
    (onChange as (field: string, value: string | undefined) => void)(name, value || undefined);
  };

  // Date change handler - returns a curried function for specific field
  const handleDateChange = (field: string) => (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    (onChange as (field: string, value: string | undefined) => void)(field, value || undefined);

    // Trigger onDateChange callback if provided (for calculation logic)
    if (onDateChange) {
      onDateChange(field, value);
    }
  };

  const handleDateBlur = (field: string) => (event: React.FocusEvent<HTMLInputElement>) => {
    if (onBlur) {
      onBlur(field, event.target.value || undefined);
    }
  };

  const isExpirationAutoCalculated = autoCalculatedFields?.has('pwdExpirationDate');

  // Get constraints for each field
  const filingConstraint = dateConstraints?.pwdFilingDate;
  const determinationConstraint = dateConstraints?.pwdDeterminationDate;

  // Get disabled states for fields with dependencies
  const determinationDisabled = fieldDisabledStates?.pwdDeterminationDate;

  // Extracted to local variable (React Compiler disabled; kept for SWC safety)
  const filingHint = filingConstraint?.hint;
  const determinationHint = determinationConstraint?.hint;
  const detIsDisabled = determinationDisabled?.disabled;

  const showRfi = PWD_RFI_FIELDS.some((f) => values[f]) || (!!values.pwdFilingDate && !values.pwdDeterminationDate);

  return (
    <div className="space-y-4">
      <div className="grid [&>*]:min-w-0 grid-cols-1 gap-4 md:grid-cols-3">
        {/* ========== ROW 1: DATE FIELDS ========== */}

        {/* Filing Date */}
        <FormField
          label="Filing date"
          name="pwdFilingDate"
          error={errors?.pwdFilingDate}
          hint={filingHint || "Date PWD application was filed"}
          validationState={validationStates?.pwdFilingDate}
        >
          <DateInput
            id="pwdFilingDate"
            name="pwdFilingDate"
            value={values.pwdFilingDate || ''}
            onChange={handleDateChange('pwdFilingDate')}
            onBlur={handleDateBlur('pwdFilingDate')}
            maxDate={filingConstraint?.max}
            error={!!errors?.pwdFilingDate}
            validationState={validationStates?.pwdFilingDate}
          />
        </FormField>

        {/* Determination Date */}
        <FormField
          label="Determination date"
          name="pwdDeterminationDate"
          error={errors?.pwdDeterminationDate}
          hint={detIsDisabled ? determinationDisabled.reason : (determinationHint || "Determination date triggers expiration calculation")}
          validationState={validationStates?.pwdDeterminationDate}
        >
          <DateInput
            id="pwdDeterminationDate"
            name="pwdDeterminationDate"
            value={values.pwdDeterminationDate || ''}
            onChange={handleDateChange('pwdDeterminationDate')}
            onBlur={handleDateBlur('pwdDeterminationDate')}
            minDate={determinationConstraint?.min}
            maxDate={determinationConstraint?.max}
            error={!!errors?.pwdDeterminationDate}
            validationState={validationStates?.pwdDeterminationDate}
            disabled={determinationDisabled?.disabled}
          />
        </FormField>

        {/* Expiration Date (Auto-calculated, disabled) */}
        <FormField
          label="Expiration date"
          name="pwdExpirationDate"
          error={errors?.pwdExpirationDate}
          autoCalculated={isExpirationAutoCalculated}
          hint="Auto-calculated based on determination date"
        >
          <DateInput
            id="pwdExpirationDate"
            name="pwdExpirationDate"
            value={values.pwdExpirationDate || ''}
            onChange={() => {}} // No-op - field is disabled
            disabled
            autoCalculated={isExpirationAutoCalculated}
            error={!!errors?.pwdExpirationDate}
          />
        </FormField>

        {/* DOL's request for information on the wage request: asked for once the request is in and no wage is back, and
            kept on screen while the case holds one of its days. */}
        {showRfi
          ? PWD_RFI_FIELDS.map((field) => (
              <FormField key={field} label={PWD_RFI_LABELS[field]} name={field} error={errors?.[field]} hint={RFI_HINTS[field]}>
                <DateInput
                  id={field}
                  name={field}
                  value={values[field] || ""}
                  onChange={handleDateChange(field)}
                  onBlur={handleDateBlur(field)}
                  minDate={field === "pwdRfiReceivedDate" ? values.pwdFilingDate : values.pwdRfiReceivedDate}
                  maxDate={field === "pwdRfiDueDate" ? undefined : easternDay()}
                  error={!!errors?.[field]}
                />
              </FormField>
            ))
          : null}

        {/* ========== ROW 2: CASE INFO FIELDS ========== */}

        {/* PWD Case Number, with the way to find it under it: one grid cell, so the fields beside it stay put. */}
        <div className="min-w-0 space-y-2">
        <FormField
          label="PWD case number"
          name="pwdCaseNumber"
          error={errors?.pwdCaseNumber}
          hint="DOL case number (optional)"
        >
          <CharLimit max={50}>
            <Input
              id="pwdCaseNumber"
              name="pwdCaseNumber"
              type="text"
              value={values.pwdCaseNumber || ''}
              onChange={handleInputChange}
              aria-invalid={!!errors?.pwdCaseNumber}
              data-private
              placeholder="e.g., P-100-26045-123456"
            />
          </CharLimit>
        </FormField>
        {values.pwdCaseNumber ? (
          <DolRecordFill
            number={values.pwdCaseNumber}
            values={values as Record<string, unknown>}
            onFill={(field, value) => (onChange as (field: string, value: string | undefined) => void)(field, value)}
          />
        ) : (
          <DolNumberFinder
            program="pwd"
            day={values.pwdFilingDate}
            onPick={(n) => (onChange as (field: string, value: string | undefined) => void)("pwdCaseNumber", n)}
          />
        )}
        </div>

        {/* Wage Amount */}
        <FormField
          label="Wage amount"
          name="pwdWageAmount"
          error={errors?.pwdWageAmount}
          hint="Annual wage in USD (optional)"
        >
          <Input
            id="pwdWageAmount"
            name="pwdWageAmount"
            type="number"
            value={values.pwdWageAmount ?? ''}
            onChange={handleInputChange}
            onBlur={(e) => {
              // Round to nearest cent on blur (industry standard)
              const raw = e.target.value;
              if (raw === '') return;
              const rounded = Math.round(Number(raw) * 100) / 100;
              if (!isNaN(rounded) && rounded >= 0) {
                (onChange as (field: string, value: number | undefined) => void)('pwdWageAmount', rounded);
              }
            }}
            aria-invalid={!!errors?.pwdWageAmount}
            placeholder="e.g., 85000.00"
            min="0"
            step="0.01"
          />
        </FormField>

        {/* The wage the employer offers, once it may be kept */}
        {props.offeredWageOpen || values.offeredWageAmount !== undefined ? (
          <FormField
            label="Offered wage"
            name="offeredWageAmount"
            error={errors?.offeredWageAmount}
            hint={wageWarning ? <span role="status" className="font-semibold text-data-bad-ink">{wageWarning}</span> : "What the employer offers, a year in USD (optional)"}
          >
            <Input
              id="offeredWageAmount"
              name="offeredWageAmount"
              type="number"
              value={values.offeredWageAmount ?? ''}
              onChange={handleInputChange}
              aria-invalid={!!errors?.offeredWageAmount}
              placeholder="e.g., 90000.00"
              min="0"
              step="0.01"
            />
          </FormField>
        ) : null}

        {/* Wage Level */}
        <FormField
          label="Wage level"
          name="pwdWageLevel"
          error={errors?.pwdWageLevel}
          hint="DOL wage level (optional)"
        >
          <SelectInput
            id="pwdWageLevel"
            name="pwdWageLevel"
            value={values.pwdWageLevel || ''}
            onChange={handleSelectChange}
            aria-invalid={!!errors?.pwdWageLevel}
            options={WAGE_LEVEL_OPTIONS}
            placeholder="Select wage level"
          />
        </FormField>
      </div>

      <PwdReviewFields
        open={props.reviewOpen ?? false}
        determined={!!values.pwdDeterminationDate}
        values={values}
        errors={errors}
        onChange={onChange as (field: DolReviewField, value: string | undefined) => void}
      />
    </div>
  );
}
