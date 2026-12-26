"use client";

import * as React from "react";
import { FormSection } from "@/components/forms/FormSection";
import { FormField } from "@/components/forms/FormField";
import { SelectInput } from "@/components/forms/SelectInput";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { PERSONAL_ONLY_BASES } from "@convex/lib/perm/greenCard";
import { caseTypeOf } from "@convex/lib/perm/workVisa";
import { caseRoadOf, isSelfPetition, type CaseBasis, type CaseRoad, type CaseStatus } from "@/lib/perm";
import { PreferenceCategoryField } from "@/components/forms/sections/PreferenceCategoryField";
import { caseStageVisual } from "@/components/status/stage-visuals";
import { useBasicInfoSection, type BasicInfoValues } from "@/components/forms/useCaseFormSection";
import { SocCodeField } from "@/components/forms/sections/SocCodeField";
import { CharLimit } from "@/components/ui/char-limit";
import { INPUT_LIMITS } from "@convex/lib/validation";

// ============================================================================
// TYPES
// ============================================================================

export interface BasicInfoSectionProps {
  /**
   * Form field values (optional when using FormSectionProvider context)
   */
  values?: BasicInfoValues;

  /**
   * Validation errors keyed by field name (optional when using context)
   */
  errors?: Record<string, string>;

  /**
   * Change handler for field updates (optional when using context)
   */
  onChange?: (field: string, value: string) => void;

  /**
   * Optional: Special handler for case status changes (for status advancement logic)
   */
  onCaseStatusChange?: (value: string) => void;

  /**
   * Optional: Special handler for progress status changes (for override tracking)
   */
  onProgressStatusChange?: (value: string) => void;

  /**
   * Whether progress status was auto-detected (shows indicator)
   */
  isProgressStatusAutoDetected?: boolean;

  /**
   * Whether case status was auto-detected (shows indicator)
   */
  isCaseStatusAutoDetected?: boolean;

  /**
   * Suggested case status advancement (shows advancement hint)
   */
  suggestedCaseStatus?: CaseStatus | null;

  /**
   * Whether auto-status mode is enabled (controls BOTH statuses together)
   */
  isAutoStatusEnabled?: boolean;

  /**
   * Handler for toggling auto-status mode
   */
  onAutoStatusToggle?: (enabled: boolean) => void;
}

// ============================================================================
// CONSTANTS
// ============================================================================

/**
 * The stages each kind of case can be set to, in order, named and coloured from STAGE_VISUALS (the stage tokens in
 * globals.css). Every stage the status calculation writes is here, so the box never shows a stage it can't name.
 */
const EMPLOYMENT_STAGES: readonly CaseStatus[] = ["pwd", "recruitment", "eta9089", "i140", "i485", "consular", "complete", "closed"];
const FAMILY_STAGES: readonly CaseStatus[] = ["i130", "i485", "consular", "complete", "closed"];
/** A case whose category needs no labor certification starts at its I-140. */
const PETITION_STAGES: readonly CaseStatus[] = ["i140", "i485", "consular", "complete", "closed"];
/** An asylum case's stage is the I-485 it walks to (its own steps are the I-589's, on the case page). */
const ASYLUM_STAGES: readonly CaseStatus[] = ["i485", "complete", "closed"];
/** A TPS, DACA, naturalization, O-1, OPT or I-751 case is kept at the stage of an application USCIS holds (statusCalculation.ts calculateOwnRoadStatus). */
const OWN_ROAD_STAGES: readonly CaseStatus[] = ["i485", "closed"];
const STAGES_BY_ROAD: Record<CaseRoad, readonly CaseStatus[]> = {
  perm: EMPLOYMENT_STAGES,
  petition: PETITION_STAGES,
  family: FAMILY_STAGES,
  asylum: ASYLUM_STAGES,
  tps: OWN_ROAD_STAGES,
  daca: OWN_ROAD_STAGES,
  n400: OWN_ROAD_STAGES,
  o1: OWN_ROAD_STAGES,
  opt: OWN_ROAD_STAGES,
  i751: OWN_ROAD_STAGES,
  h4: OWN_ROAD_STAGES,
  k1: OWN_ROAD_STAGES,
};

/** Each stage as the case's chip names it (caseStageVisual): "Asylum" or "TPS" where the case has no I-485. */
function caseStatusOptions(road: CaseRoad, values: Omit<Parameters<typeof caseStageVisual>[0], "caseStatus">) {
  return STAGES_BY_ROAD[road].map((value) => ({
    value,
    label: caseStageVisual({ ...values, caseStatus: value }).label,
    color: `var(--stage-${value})`,
  }));
}

/**
 * Progress status options from perm_flow.md
 */
const PROGRESS_STATUS_OPTIONS = [
  { value: 'working', label: 'Working' },
  { value: 'waiting_intake', label: 'Waiting for intake' },
  { value: 'waiting_period', label: 'Waiting period' },
  { value: 'filed', label: 'Filed' },
  { value: 'approved', label: 'Approved' },
  { value: 'under_review', label: 'Under review' },
  { value: 'rfi_rfe', label: 'RFI/RFE' },
];

// ============================================================================
// COMPONENT
// ============================================================================

/**
 * BasicInfoSection Component
 *
 * Form section for basic case information including employer details,
 * beneficiary identifier, position, case status, and progress status.
 *
 * Features:
 * - Required field indicators (red asterisks)
 * - Status color indicators (colored dots matching case status)
 * - 2-column responsive grid layout
 * - Full validation error display
 * - Prominent employer name and position title
 *
 * @example
 * ```tsx
 * <BasicInfoSection
 *   values={formValues}
 *   errors={validationErrors}
 *   onChange={(field, value) => setFormValues({ ...formValues, [field]: value })}
 * />
 * ```
 */
export function BasicInfoSection(props: BasicInfoSectionProps) {
  // Use hook to get values from context OR props (backward compatible)
  const {
    values,
    errors,
    onChange,
    onCaseStatusChange,
    onProgressStatusChange,
    isProgressStatusAutoDetected,
    isCaseStatusAutoDetected,
    suggestedCaseStatus: _suggestedCaseStatus,
    isAutoStatusEnabled,
    onAutoStatusToggle,
  } = useBasicInfoSection(props);

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    onChange(name, value);
  };

  const handleSelectChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const { name, value } = event.target;
    // Use special handlers if provided, otherwise use generic onChange
    if (name === "caseStatus" && onCaseStatusChange) {
      onCaseStatusChange(value);
    } else if (name === "progressStatus" && onProgressStatusChange) {
      onProgressStatusChange(value);
    } else {
      onChange(name, value);
    }
  };

  // A family case has no employer, job or DOL number: the person and an internal reference are all it asks for. A
  // case whose category needs no labor certification has no DOL number, and a self-petition (EB-1A, the national
  // interest waiver) needs no employer (convex/lib/perm/greenCard.ts).
  const road = caseRoadOf(values);
  // Nor does an asylum, TPS, DACA, naturalization, I-751 or H-4 case; an O-1 and an OPT keep the employer alone.
  const personOnly = road === "family" || PERSONAL_ONLY_BASES.has(road as CaseBasis);
  const selfPetition = isSelfPetition(values);
  // An H-1B or H-2 case is no green card: it has no preference category, and DOL's number isn't a 9089 or wage one.
  const workVisa = caseTypeOf(values) !== "green-card";
  const CASE_STATUS_OPTIONS = caseStatusOptions(road, values);

  // Get color for current case status
  // Extracted to local variable (React Compiler disabled; kept for SWC safety)
  const statusOption = CASE_STATUS_OPTIONS.find(opt => opt.value === values.caseStatus);
  const statusColor = statusOption ? statusOption.color : 'var(--stage-closed)';

  return (
    <FormSection title="Basic information" picture="folder">
      <div className="space-y-4">
        {/* ========== PRIMARY FIELDS ========== */}
        <div className="grid [&>*]:min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
          {/* The preference category first: it decides whether a PERM comes before the petition. */}
          {personOnly || workVisa ? null : (
            <PreferenceCategoryField
              values={values}
              errors={errors}
              onChange={(field, value) => onChange(field, value as string)}
              className="md:col-span-2"
            />
          )}

          {/* Employer Name (Full Width) */}
          {personOnly && road !== "o1" && road !== "opt" ? null : (
          <FormField
            label="Employer name"
            name="employerName"
            hint={selfPetition ? "A self-petition needs no employer. Leave it empty if there isn't one." : undefined}
            error={errors?.employerName}
            className="md:col-span-2"
          >
            <CharLimit max={INPUT_LIMITS.SHORT}>
              <Input
                id="employerName"
                name="employerName"
                type="text"
                value={values.employerName}
                onChange={handleInputChange}
                aria-invalid={!!errors?.employerName}
                data-private
                placeholder="Enter employer's full legal name"
              />
            </CharLimit>
          </FormField>
          )}

          {/* Foreign Worker ID | DOL case number (side by side) */}
          <FormField
            label={personOnly ? "Person's name or initials" : "Foreign worker ID"}
            name="beneficiaryIdentifier"
            error={errors?.beneficiaryIdentifier}
          >
            <CharLimit max={INPUT_LIMITS.SHORT}>
              <Input
                id="beneficiaryIdentifier"
                name="beneficiaryIdentifier"
                type="text"
                value={values.beneficiaryIdentifier}
                onChange={handleInputChange}
                aria-invalid={!!errors?.beneficiaryIdentifier}
                data-private
                placeholder="Initials or unique ID (optional)"
              />
            </CharLimit>
          </FormField>

          {/*
            Two different numbers, and this field used to conflate them: it was
            labelled "Case Number" and asked for an internal reference, while
            `internalCaseNumber` existed in the schema, the CSV export, the
            importer and the AI tools with no input anywhere in the form.
          */}
          {road !== "perm" ? null : (
          <FormField
            label="DOL case number"
            name="caseNumber"
            hint={workVisa ? "From DOL, on its confirmation of the filing" : "From DOL, on the ETA 9089 or PWD confirmation"}
            error={errors?.caseNumber}
          >
            <CharLimit max={50}>
              <Input
                id="caseNumber"
                name="caseNumber"
                type="text"
                value={values.caseNumber || ''}
                onChange={handleInputChange}
                aria-invalid={!!errors?.caseNumber}
                data-private
                placeholder="G-100-24339-516453"
              />
            </CharLimit>
          </FormField>
          )}

          <FormField
            label="Internal reference"
            name="internalCaseNumber"
            hint="Your own matter or file number"
            error={errors?.internalCaseNumber}
          >
            <CharLimit max={50}>
              <Input
                id="internalCaseNumber"
                name="internalCaseNumber"
                type="text"
                value={values.internalCaseNumber || ''}
                onChange={handleInputChange}
                aria-invalid={!!errors?.internalCaseNumber}
                data-private
                placeholder="Optional"
              />
            </CharLimit>
          </FormField>

          {/* Position Title (Full Width) and its SOC code: a PERM's job, so a family case has neither */}
          {personOnly ? null : (
          <>
          <FormField
            label="Position title"
            name="positionTitle"
            error={errors?.positionTitle}
            className="md:col-span-2"
          >
            <CharLimit max={INPUT_LIMITS.SHORT}>
              <Input
                id="positionTitle"
                name="positionTitle"
                type="text"
                value={values.positionTitle}
                onChange={handleInputChange}
                aria-invalid={!!errors?.positionTitle}
                placeholder="Enter job position title"
              />
            </CharLimit>
          </FormField>

          {/* SOC Code (Full Width): its codes come from the position title above */}
          <SocCodeField
            positionTitle={values.positionTitle}
            socCode={values.socCode}
            socTitle={values.socTitle}
            error={errors?.socCode}
            onChange={onChange}
          />
          </>
          )}
        </div>

        {/* ========== STATUS FIELDS (Grouped) ========== */}
        <div className="bg-tint p-4 border-2 border-border">
          {/* Auto-Status Toggle Header */}
          <div className="flex items-center justify-between mb-4 pb-3 border-b-2 border-border">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-foreground">Status</span>
              {isAutoStatusEnabled && <span className="text-sm text-muted-foreground">Auto-updating</span>}
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="autoStatusToggle"
                checked={isAutoStatusEnabled}
                onCheckedChange={(checked) => {
                  if (onAutoStatusToggle) {
                    onAutoStatusToggle(checked);
                  }
                }}
                aria-label="Set the status from the dates"
              />
              <Label
                htmlFor="autoStatusToggle"
                className="text-sm text-muted-foreground cursor-pointer"
              >
                Auto
              </Label>
            </div>
          </div>

          <div className="grid [&>*]:min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
            {/* Case Status */}
            <FormField
              label="Stage"
              name="caseStatus"
              required
              error={errors?.caseStatus}
            >
              <div className="relative">
                <SelectInput
                  id="caseStatus"
                  name="caseStatus"
                  value={values.caseStatus}
                  onChange={handleSelectChange}
                  aria-invalid={!!errors?.caseStatus}
                  aria-required
                  aria-describedby={errors?.caseStatus ? "caseStatus-error" : undefined}
                  options={CASE_STATUS_OPTIONS.map(opt => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                  className={cn(
                    "pl-8",
                    isCaseStatusAutoDetected && isAutoStatusEnabled && "ring-2 ring-primary/30 border-primary"
                  )}
                />
                {/* Color indicator dot */}
                <div
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full pointer-events-none"
                  style={{ backgroundColor: statusColor }}
                  aria-hidden="true"
                />
                {/* Auto-detected indicator */}
                {isCaseStatusAutoDetected && isAutoStatusEnabled && (
                  <div
                    className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-primary"
                    title="Set from the dates"
                    aria-hidden="true"
                  />
                )}
              </div>
            </FormField>

            {/* Progress Status */}
            <FormField
              label="Progress status"
              name="progressStatus"
              required
              error={errors?.progressStatus}
            >
              <div className="relative">
                <SelectInput
                  id="progressStatus"
                  name="progressStatus"
                  value={values.progressStatus}
                  onChange={handleSelectChange}
                  aria-invalid={!!errors?.progressStatus}
                  aria-required
                  aria-describedby={errors?.progressStatus ? "progressStatus-error" : undefined}
                  options={PROGRESS_STATUS_OPTIONS.map(opt => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                  className={isProgressStatusAutoDetected && isAutoStatusEnabled ? "ring-2 ring-primary/30 border-primary" : ""}
                />
                {/* Auto-detected indicator */}
                {isProgressStatusAutoDetected && isAutoStatusEnabled && (
                  <div
                    className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-primary"
                    title="Set from the dates"
                    aria-hidden="true"
                  />
                )}
              </div>
            </FormField>
          </div>

          {/* Helper text */}
          {isAutoStatusEnabled && (
            <p className="mt-3 text-sm text-muted-foreground">
              The status follows the dates you enter. Switch this off to set it yourself.
            </p>
          )}
        </div>
      </div>
    </FormSection>
  );
}
