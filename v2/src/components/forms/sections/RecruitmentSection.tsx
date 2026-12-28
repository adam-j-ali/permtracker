"use client";

import type { ReactNode } from "react";

import { FormField } from "@/components/forms/FormField";
import { useFormSectionContext } from "@/components/forms/useCaseFormSection";
import { Input } from "@/components/ui/input";
import { adWords, recruitmentDaysOf } from "@/lib/perm";
import { cn } from "@/lib/utils";
import { eta9089Filed } from "@convex/lib/perm/filed";

import { ExtraSteps, ProfessionalQuestion } from "./ExtraStepsFields";
import { JobStateField } from "./JobFields";
import { JobOrderDays } from "./JobOrderDays";
import { NoticeOfFilingFields } from "./NoticeOfFilingFields";
import { RecruitmentDeadlineIndicator } from "./recruitment-section.components";
import { AdChoiceFields, NewspaperField, SundayAdDates } from "./SundayAdsFields";

function FieldGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-muted-foreground mb-3">{title}</h3>
      {children}
    </div>
  );
}

function FieldRow({ className, children }: { className: string; children: ReactNode }) {
  return <div className={cn("grid [&>*]:min-w-0 grid-cols-1 gap-4", className)}>{children}</div>;
}

/** How many people applied: the employer's count, asked on the case manager's form alone. */
function ApplicantCountField() {
  const { formData, errors, onChange } = useFormSectionContext();
  return (
    <FormField label="Applicant count" name="recruitmentApplicantsCount" error={errors.recruitmentApplicantsCount} hint="How many people applied, if the case's applicant log is empty">
      <Input
        id="recruitmentApplicantsCount"
        name="recruitmentApplicantsCount"
        type="number"
        value={formData.recruitmentApplicantsCount || ""}
        onChange={(event) => onChange("recruitmentApplicantsCount", Number(event.target.value))}
        aria-invalid={!!errors.recruitmentApplicantsCount}
        placeholder="0"
        min="0"
        step="1"
      />
    </FormField>
  );
}

/**
 * The recruitment part of the case form: every step on one page. The same fields are asked one subject at a time in the
 * guide on a person's own case, so a field, its label and its checks are drawn once, in the files beside this one.
 */
export function RecruitmentSection() {
  const { formData } = useFormSectionContext();
  return (
    <div className="@container space-y-4">
      <div className="space-y-6">
        <RecruitmentDeadlineIndicator days={recruitmentDaysOf(formData)} filed={eta9089Filed(formData)} />
        <FieldGroup title={adWords("Sunday newspaper ads", formData)}>
          <FieldRow className="md:grid-cols-3">
            <SundayAdDates />
            <NewspaperField />
          </FieldRow>
          <AdChoiceFields />
        </FieldGroup>
        <FieldGroup title="Job order">
          <FieldRow className="md:grid-cols-3">
            <JobOrderDays />
            <JobStateField />
          </FieldRow>
        </FieldGroup>
        <FieldGroup title="Notice of filing">
          <FieldRow className="md:grid-cols-2">
            <NoticeOfFilingFields />
          </FieldRow>
        </FieldGroup>
        <FieldGroup title="Recruitment results">
          <FieldRow className="md:grid-cols-1">
            <ApplicantCountField />
          </FieldRow>
        </FieldGroup>
        <div className="border-t-2 border-border pt-6">
          <ProfessionalQuestion />
          <ExtraSteps />
        </div>
      </div>
    </div>
  );
}
