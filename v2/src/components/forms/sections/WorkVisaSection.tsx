"use client";

/**
 * The case form's H-1B or H-2 section: the labor filing (an LCA, or an H-2 labor certification), the I-129 petition,
 * and the time in status. Each date that sets another shows it under its box, read from the regulations' own rules
 * in convex/lib/perm/calculators/h1b.ts and h2.ts, so the form never does its own arithmetic.
 *
 * Shown only for an H-1B, H-2A or H-2B case, which the form offers only while WORK_VISA_CASES_OPEN is on.
 */

import { DolRecordFill, type FillField } from "@/components/forms/DolRecordFill";
import * as React from "react";

import { FormField } from "@/components/forms/FormField";
import { Input } from "@/components/ui/input";
import { keepWhole } from "@/components/ui/keep-whole";
import { useI140Section } from "@/components/forms/useCaseFormSection";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import type { DateConstraint } from "@/lib/forms/date-constraints";
import { laterDecisionOffered, type LaterDecisionField } from "@convex/lib/laterDecisions";
import { longDate } from "@convex/lib/months";
import {
  WORK_VISA_FIELD_LABELS,
  CW1_EXTENSION_OPENS_DAYS,
  cw1ApplicationOpens,
  cw1GraceEnd,
  extensionFilingOpens,
  gracePeriodEnd,
  h1bPetitionFilingOpens,
  h1bPetitionValidityEnd,
  h2aApplicationDue,
  h2aJobOrderWindow,
  h2AppealDue,
  h2DeficiencyResponseDue,
  h2bApplicationWindow,
  h2ThreeYearEnd,
  lcaFilingOpens,
  lcaValidityEnd,
  premiumBusinessDays,
  sixYearEnd,
  timelyExtensionWorkThrough,
  type CaseType,
} from "@/lib/perm";
import { caseFieldRenderers } from "./caseFieldRenderers";
import { FormRfes } from "./FormRfes";
import { PetitionKindField } from "./PetitionKindField";

export interface WorkVisaSectionProps {
  kind: Exclude<CaseType, "green-card">;
  /** Whether an H-1B or H-2B case may keep the day USCIS received its I-907 yet (convex/lib/premiumForms.ts). */
  premiumOpen?: boolean;
  /** Whether the case may keep the facts the Privacy Policy doesn't name yet (convex/lib/workVisaDetails.ts). */
  detailsOpen?: boolean;
  /** Whether the case may keep DOL's decision against the application and its appeal (the same file). */
  appealOpen?: boolean;
  /** Whether the case may keep the I-907's own receipt number yet (convex/lib/stepDetails.ts). */
  stepDetailsOpen?: boolean;
  /** Whether an H-1B case may keep its kind of petition yet (convex/lib/petitionKind.ts). */
  kindOpen?: boolean;
  values?: Partial<CaseFormData>;
  errors?: Record<string, string>;
  dateConstraints?: Record<string, DateConstraint>;
  onChange?: (field: keyof CaseFormData, value: string | number | boolean | undefined) => void;
  onDateChange?: (field: keyof CaseFormData, value: string) => void;
  onBlur?: (field: string, value: string | undefined) => void;
}

/** A rule's answer, or nothing while a date it needs is half typed (each rule refuses a day that isn't real). */
function tryRule<T>(rule: () => T): T | null {
  try {
    return rule();
  } catch {
    return null;
  }
}

/** A rule's day in words, or nothing. */
function dayFrom(rule: () => string): string | null {
  const day = tryRule(rule);
  return day ? longDate(day) : null;
}

/** The sentences a date sets, joined, or the box's own hint when it sets none yet. */
function hintOf(sentences: (string | null)[], fallback: string): React.ReactNode {
  const said = sentences.filter((s): s is string => !!s);
  return keepWhole(said.length > 0 ? said.join(" ") : fallback);
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3">
      <legend className="font-heading text-base font-semibold">{keepWhole(title)}</legend>{" "}
      <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">{children}</div>
    </fieldset>
  );
}

export function WorkVisaSection({ kind, premiumOpen = false, detailsOpen = false, appealOpen = false, stepDetailsOpen = false, kindOpen = false, ...props }: WorkVisaSectionProps) {
  const section = useI140Section(props);
  const { values: v, errors, onChange } = section;
  const { dateField, receiptField, dolNumberField } = caseFieldRenderers(section, kind);
  // An H-2A or CW-1 petition can't have premium processing (8 CFR 106.4(c)). A day the case already holds stays on the form.
  const premiumDay =
    kind !== "h2a" && kind !== "cw1" && (premiumOpen || v.premiumStartDate)
      ? dateField("premiumStartDate", `Only with premium processing: USCIS's ${premiumBusinessDays("I-129")} business days count from this day`)
      : null;
  const premiumReceipt =
    kind !== "h2a" && kind !== "cw1" && (v.i907ReceiptNumber || (stepDetailsOpen && v.premiumStartDate))
      ? receiptField("i907ReceiptNumber", "Only if the I-907 has a receipt notice with a separate number")
      : null;

  // `kind` is the section's own, so a form that hasn't set it yet reads the same.
  const later = (field: LaterDecisionField, hint: string) => (laterDecisionOffered(field, { ...v, caseType: kind }, "form") ? dateField(field, hint) : null);
  const revoked = later("petitionRevokedDate", "Only if USCIS took the approval back: the date on the revocation notice");

  /** The last day at the job, and the grace period's end it sets: 60 days (a CW-1's is 30), or the end of the stay if that's sooner. */
  const jobEnded = (field: "h1bJobEndedDate" | "h2JobEndedDate", stayEnds: string | undefined) => {
    const last = v[field];
    if (!detailsOpen && !last) return null;
    const ends = last && stayEnds ? dayFrom(() => (kind === "cw1" ? cw1GraceEnd(last, stayEnds) : gracePeriodEnd({ jobEnded: last, validityEnd: stayEnds }))) : null;
    const missing = last && !stayEnds ? `Add the ${kind === "h1b" ? "H-1B end" : "end of the season"} and the grace period's last day shows.` : null;
    return dateField(field, hintOf([ends && (kind === "cw1" ? `A new employer's petition has to be filed by ${ends}.` : `The grace period runs through ${ends}.`), missing], "Only if the job ended before the stay does"));
  };

  if (kind === "h1b") {
    const lcaOpens = v.lcaStartDate ? dayFrom(() => lcaFilingOpens(v.lcaStartDate!)) : null;
    const lcaLast = v.lcaStartDate && v.lcaEndDate ? tryRule(() => lcaValidityEnd(v.lcaStartDate!, v.lcaEndDate!)) : null;
    const lcaGood = lcaLast ? longDate(lcaLast) : null;
    const petitionOpens = v.h1bStartDate ? dayFrom(() => h1bPetitionFilingOpens(v.h1bStartDate!)) : null;
    const petitionLast = v.h1bStartDate && lcaLast ? dayFrom(() => h1bPetitionValidityEnd(v.h1bStartDate!, lcaLast)) : null;
    const extensionOpens = v.h1bEndDate ? dayFrom(() => extensionFilingOpens(v.h1bEndDate!)) : null;
    const onTime = v.h1bExtensionFilingDate && v.h1bEndDate && v.h1bExtensionFilingDate <= v.h1bEndDate;
    const workThrough = onTime ? dayFrom(() => timelyExtensionWorkThrough(v.h1bEndDate!)) : null;
    const days = v.h1bRecapturedDays ?? 0;
    const sixYears = v.h1bFirstStatusDate ? dayFrom(() => sixYearEnd({ firstStatusDay: v.h1bFirstStatusDate!, recapturedDays: days })) : null;

    return (
      <div className="space-y-8">
        <Group title="The LCA">
          {dolNumberField("lcaCaseNumber", "I-200-26001-123456")}
          {v.lcaCaseNumber ? (
            <div className="md:col-span-2">
              <DolRecordFill
                number={v.lcaCaseNumber}
                values={v as Record<string, unknown>}
                onFill={onChange as FillField}
              />
            </div>
          ) : null}
          {dateField("lcaStartDate", hintOf([lcaOpens && `The LCA can be filed from ${lcaOpens}.`], "The first day of work on the LCA"))}
          {dateField("lcaEndDate", hintOf([lcaGood && `The certification covers work through ${lcaGood}.`], "The last day of work on the LCA"))}
          {dateField("lcaFilingDate", "When the LCA went to DOL")}
          {dateField("lcaCertificationDate", "The date DOL certified the application")}
        </Group>{" "}
        <Group title="The H-1B petition (I-129)">
          {kindOpen || v.petitionKind ? (
            <PetitionKindField of="h1b" value={v.petitionKind} error={errors?.petitionKind} onChange={(kind) => onChange("petitionKind", kind)} />
          ) : null}
          {receiptField("h1bReceiptNumber")}
          {dateField("h1bStartDate", hintOf([petitionOpens && `The petition can be filed from ${petitionOpens}.`], "The first day of the stay the petition asks for"))}
          {dateField(
            "h1bEndDate",
            hintOf(
              [petitionLast && `The period can run through ${petitionLast} at most.`, extensionOpens && `An extension can be filed from ${extensionOpens}.`],
              "The last day on the approval notice",
            ),
          )}
          {dateField("h1bFilingDate", "When USCIS received the petition")}
          {premiumDay}
          {premiumReceipt}
          {dateField("h1bApprovalDate", "The date on the approval notice")}
          {dateField("h1bDenialDate", "Only if USCIS denied the petition: the date on the denial")}
          {revoked}
        </Group>{" "}
        <FormRfes form="I-129" filed={v.h1bFilingDate} />{" "}
        <Group title="After the approval">
          {dateField(
            "h1bExtensionFilingDate",
            hintOf([workThrough && `Work for the same employer can go on through ${workThrough} while the petition waits.`], "When USCIS received the extension (a new I-129)"),
          )}
          {jobEnded("h1bJobEndedDate", v.h1bEndDate)}
        </Group>{" "}
        <Group title="The six years">
          {dateField("h1bFirstStatusDate", hintOf([sixYears && `The six years end ${sixYears}.`], "The first day in H-1B or L status, with any employer"))}
          <FormField
            label={WORK_VISA_FIELD_LABELS.h1bRecapturedDays}
            name="h1bRecapturedDays"
            error={errors?.h1bRecapturedDays}
            hint="Whole days spent outside the US while in H-1B or L status, each one that the trip's records show"
          >
            <Input
              id="h1bRecapturedDays"
              name="h1bRecapturedDays"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={v.h1bRecapturedDays ?? ""}
              onChange={(e) => onChange("h1bRecapturedDays", e.target.value === "" ? undefined : Number(e.target.value))}
              aria-invalid={!!errors?.h1bRecapturedDays}
            />
          </FormField>
        </Group>
      </div>
    );
  }

  const need = v.h2DateOfNeed;
  const h2bWindow = need && kind === "h2b" ? tryRule(() => h2bApplicationWindow(need)) : null;
  const jobOrder = need && kind === "h2a" ? tryRule(() => h2aJobOrderWindow(need)) : null;
  const applicationDue = need && kind === "h2a" ? dayFrom(() => h2aApplicationDue(need)) : null;
  const cw1Opens = need && kind === "cw1" ? dayFrom(() => cw1ApplicationOpens(need)) : null;
  const needHint = cw1Opens
    ? `The application can go to DOL from ${cw1Opens}. To extend a worker's CW-1, the petition can go in up to ${CW1_EXTENSION_OPENS_DAYS} days before that status ends.`
    : h2bWindow
    ? `The application goes to DOL from ${longDate(h2bWindow.opens)} to ${longDate(h2bWindow.closes)}.`
    : jobOrder && applicationDue
      ? `The job order goes to the state from ${longDate(jobOrder.opens)} to ${longDate(jobOrder.closes)}, and the application to DOL by ${applicationDue}.`
      : null;
  const noticeDue = v.h2DeficiencyDate ? dayFrom(() => h2DeficiencyResponseDue(kind, v.h2DeficiencyDate!)) : null;
  // An application denied, or granted for fewer workers or days, can be appealed (calculators/h2.ts H2_APPEAL_BUSINESS_DAYS).
  const appealBy = v.h2DenialDate ? dayFrom(() => h2AppealDue(v.h2DenialDate!)) : null;
  const appeal =
    appealOpen || v.h2DenialDate || v.h2ReviewRequestDate ? (
      <>
        {dateField(
          "h2DenialDate",
          hintOf(
            [appealBy && (kind !== "h2b" ? `DOL's judges and the officer who decided must have your appeal by ${appealBy}.` : `Your appeal must be sent by ${appealBy}.`)],
            "Only if DOL denied the application or granted part: the date on the decision",
          ),
        )}
        {v.h2DenialDate ? dateField("h2ReviewRequestDate", "When your appeal went in") : null}
      </>
    ) : null;
  // DOL's notice asks for changes; an unanswered one is denied, and an H-2A's can be deemed abandoned (calculators/h2.ts).
  const deficiency =
    detailsOpen || v.h2DeficiencyDate || v.h2DeficiencyResponseDate ? (
      <>
        {dateField(
          "h2DeficiencyDate",
          hintOf([noticeDue && `Your answer is due by ${noticeDue}.`], kind === "h2a" ? "Only if DOL sent one: the day you received the notice" : "Only if DOL sent one: the date on the notice"),
        )}
        {v.h2DeficiencyDate ? dateField("h2DeficiencyResponseDate", "When your answer went to DOL") : null}
      </>
    ) : null;
  const threeYears = v.h2FirstStatusDate ? dayFrom(() => h2ThreeYearEnd(v.h2FirstStatusDate!)) : null;

  return (
    <div className="space-y-8">
      <Group title="The labor certification">
        {dolNumberField("h2CaseNumber", { h2a: "H-300-26001-123456", h2b: "H-400-26001-123456", cw1: "C-500-26001-123456" }[kind])}
          {v.h2CaseNumber ? (
            <div className="md:col-span-2">
              <DolRecordFill
                number={v.h2CaseNumber}
                values={v as Record<string, unknown>}
                onFill={onChange as FillField}
              />
            </div>
          ) : null}
        {dateField("h2DateOfNeed", hintOf([needHint], "The first day the workers are needed"))}
        {dateField("h2EndDate", "The last day of the season on the application")}
        {kind === "cw1" ? null : dateField("h2JobOrderDate", "When the job order went to the state workforce agency")}
        {dateField("h2ApplicationDate", "When the application went to DOL")}
        {deficiency}
        {appeal}
        {dateField("h2RecruitmentReportDue", "The day DOL set in the notice of acceptance")}
        {dateField("h2CertificationDate", "The date DOL certified the application")}
      </Group>{" "}
      <Group title={{ h2a: "The H-2A petition (I-129)", h2b: "The H-2B petition (I-129)", cw1: "The CW-1 petition (I-129CW)" }[kind]}>
        {receiptField("h2ReceiptNumber")}
        {dateField("h2PetitionFilingDate", "When USCIS received the petition")}
        {premiumDay}
        {premiumReceipt}
        {dateField("h2PetitionApprovalDate", "The date on the approval notice")}
        {later("h2PetitionDenialDate", "Only if USCIS denied the petition: the date on the denial")}
        {revoked}
        {kind === "cw1" ? null : dateField("h2FirstStatusDate", hintOf([threeYears && `Three years in H-2 status end ${threeYears}.`], "The first day in H-2 status"))}
        {jobEnded("h2JobEndedDate", v.h2EndDate)}
      </Group>{" "}
      <FormRfes form="I-129" filed={v.h2PetitionFilingDate} {...(kind === "cw1" ? { on: "the petition (I-129CW)" } : {})} />
    </div>
  );
}
