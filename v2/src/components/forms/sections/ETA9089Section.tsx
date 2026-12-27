"use client";

import { WarningIcon } from "@phosphor-icons/react";

import { CharLimit } from "@/components/ui/char-limit";
import { Input } from "@/components/ui/input";
import { DolNumberFinder } from "@/components/forms/DolNumberFinder";
import { DolRecordFill, type FillField } from "@/components/forms/DolRecordFill";
import { FilingWindowIndicator, type FilingWindowData } from "@/components/forms/FilingWindowIndicator";
import { FormField } from "@/components/forms/FormField";
import { useFormSectionContext } from "@/components/forms/useCaseFormSection";
import { formatDateForDisplay, isRecruitmentComplete } from "@/lib/forms/date-constraints";
import { calculateFilingWindow, cantFileLine, getFirstRecruitmentDate, getLastRecruitmentDate, getReadyToFileDate, pwdFilingLimitFromCase } from "@/lib/perm";
import { daysBetween, easternDay } from "@/lib/time";

import { SupervisedRecruitmentFields } from "./DolReviewFields";
import { AuditDays, DenialDays, DenialLine, DolRequests, PermDay } from "./PermFields";
import { SectionDateField } from "./SectionDateField";

const NUMBER_MAX = 50;

/**
 * Build filing window data for the FilingWindowIndicator component.
 * The window bounds and the PWD cap come from the canonical
 * calculateFilingWindow; only the today-relative day counts are computed here.
 */
function buildFilingWindowData(
  lastRecruitmentDate: string | undefined,
  firstRecruitmentDate: string | undefined,
  pwdExpirationDate: string | undefined,
  recruitmentComplete: boolean
): FilingWindowData {
  // If recruitment isn’t complete, show that status
  if (!recruitmentComplete) {
    return { isOpen: false, isRecruitmentComplete: false };
  }

  if (!lastRecruitmentDate || !firstRecruitmentDate) {
    return { isOpen: false };
  }

  // The 30/180-day window and the PWD-expiration cap are the REGULATION, and
  // they live in exactly one place. This used to re-derive them by hand
  // (last+30, min(first+180, pwd)); a raw re-derivation elsewhere in the app
  // once shipped filing dates barred by the PWD cap because it lacked that
  // rule, hence one canonical calculator, never a second copy. The caller
  // passes the PWD only while it still limits the case (pwdFilingLimitFromCase).
  const window = calculateFilingWindow({
    firstRecruitmentDate,
    lastRecruitmentDate,
    pwdExpirationDate,
  });
  if (!window) {
    return { isOpen: false, isRecruitmentComplete: true };
  }

  // Everything below is presentation math (how the window sits relative to
  // today), not regulation, so it stays here. Today is DOL's (Eastern), where
  // the application is filed.
  const today = easternDay();
  const daysUntilOpen = daysBetween(today, window.opens);
  const daysUntilClose = daysBetween(today, window.closes);

  const isOpen = daysUntilOpen <= 0 && daysUntilClose >= 0;

  return {
    isOpen,
    opensOn: window.opens,
    closesOn: window.closes,
    daysUntilOpen: daysUntilOpen > 0 ? daysUntilOpen : 0,
    daysRemaining: daysUntilClose > 0 ? daysUntilClose : 0,
    isPwdLimited: window.isPwdLimited,
    isRecruitmentComplete: true,
  };
}

/**
 * The ETA 9089 part of the case form, every box on one page. A person's own case asks the same days on one page of its
 * guide (recruitmentGuide/GuidePanel.tsx), so a day, its label and its checks are drawn once, in PermFields.tsx.
 */
export function ETA9089Section({ reviewOpen = false }: { /** Whether a case may keep supervised recruitment yet (DOL_REVIEW_STEPS_OPEN); one already held always shows. */ reviewOpen?: boolean }) {
  const { formData: values, errors, warnings, onChange } = useFormSectionContext();
  const filing = buildFilingWindowData(
    getLastRecruitmentDate(values, values.isProfessionalOccupation ?? false),
    getFirstRecruitmentDate(values),
    pwdFilingLimitFromCase(values),
    isRecruitmentComplete(values),
  );
  // The window can open while the last additional step still runs.
  const readyOn = getReadyToFileDate(values, filing.opensOn);

  return (
    <div className="@container space-y-4">
      {/* When it can't be filed on these dates, the section's own warning says why (useSectionState). */}
      {cantFileLine(values) ? null : <FilingWindowIndicator window={filing} label="ETA 9089 filing window" />}
      {readyOn && filing.opensOn && readyOn > filing.opensOn && !values.eta9089FilingDate ? (
        <p className="text-sm text-muted-foreground">
          Ready to file from {formatDateForDisplay(readyOn)}, the day after the last recruitment step ends.
        </p>
      ) : null}

      <div className="grid [&>*]:min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
        <PermDay field="eta9089FilingDate" />
        <AuditDays />
        <PermDay field="eta9089CertificationDate" />
        <SectionDateField
          field="eta9089ExpirationDate"
          label="Expiration date"
          hint="Auto-calculated: certification + 179 days, the date DOL prints."
          ownHint="Worked out from the day it was certified."
          workedOut
        />
        <FormField label="ETA 9089 case number" name="eta9089CaseNumber" error={errors.eta9089CaseNumber} hint="DOL case number (optional)" className="md:col-span-2">
          <CharLimit max={NUMBER_MAX}>
            <Input
              id="eta9089CaseNumber"
              name="eta9089CaseNumber"
              type="text"
              value={values.eta9089CaseNumber || ""}
              onChange={(event) => onChange("eta9089CaseNumber", event.target.value || undefined)}
              aria-invalid={!!errors.eta9089CaseNumber}
              data-private
              placeholder="e.g., G-100-26045-123456"
            />
          </CharLimit>
        </FormField>
        <div className="md:col-span-2">
          {values.eta9089CaseNumber ? (
            <DolRecordFill number={values.eta9089CaseNumber} values={values as unknown as Record<string, unknown>} onFill={onChange as FillField} />
          ) : (
            <DolNumberFinder program="perm" day={values.eta9089FilingDate} onPick={(number) => onChange("eta9089CaseNumber", number)} />
          )}
        </div>
      </div>

      {warnings.eta9089FilingDate ? (
        <div role="status" className="flex items-start gap-2 border-2 border-data-warn bg-data-warn/15 p-3 text-sm text-data-warn-ink">
          <WarningIcon aria-hidden className="mt-0.5 size-4 shrink-0" weight="bold" />
          <p>{warnings.eta9089FilingDate}</p>
        </div>
      ) : null}

      <SupervisedRecruitmentFields open={reviewOpen} />

      <div className="space-y-3 pt-2">
        <h3 className="text-sm font-semibold text-muted-foreground">Denial, reconsideration and BALCA review</h3>
        <div className="grid [&>*]:min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
          <DenialDays />
        </div>
        <DenialLine />
      </div>

      <div className="space-y-3 pt-2">
        <h3 className="text-sm font-semibold text-muted-foreground">Request for Information (RFI)</h3>
        <DolRequests />
      </div>
    </div>
  );
}
