"use client";

/**
 * The case form's green card section: past the I-140, to the card.
 *
 * First the adjustment-or-consulate choice, drawn as the two paths' own steps so the choice shows what it means.
 * Then the country of birth and the chargeability country, which can differ, and the visa bulletin line they put
 * the case in. Then the chosen path's dates (the I-485 with the work permit and travel document, or the National
 * Visa Center, the DS-260 and the interview), and the card on either path. Last, an immigration court case's court
 * and hearings, on either path or none, while the Privacy Policy names them (HEARING_DATES_OPEN).
 *
 * Every rule here is read from convex/lib/perm/greenCard.ts: the field names, the labels, the path the dates
 * belong to when no choice was made, the bulletin row and column.
 */

import * as React from "react";
import { AirplaneTiltIcon, ArrowRightIcon, IdentificationCardIcon } from "@phosphor-icons/react";

import { ReceiptRecordOffer } from "@/components/forms/ReceiptRecordOffer";
import { FormField } from "@/components/forms/FormField";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { STAGE_VISUALS } from "@/components/status/stage-visuals";
import { useI140Section } from "@/components/forms/useCaseFormSection";
import type { CaseFormData, CourtHearingEntry } from "@/lib/forms/case-form-schema";
import { useFormSectionContextOptional } from "@/components/forms/useCaseFormSection";
import { laterDecisionOffered } from "@convex/lib/laterDecisions";
import { HEARING_DATES_OPEN } from "@convex/lib/courtHearings";
import { easternDay } from "@convex/lib/time";
import { VISA_REFUSAL_GROUNDS, VISA_REFUSAL_LABELS } from "@convex/lib/visaRefusal";
import { CITIZENSHIP_LABEL } from "@convex/lib/citizenship";
import type { DateConstraint } from "@/lib/forms/date-constraints";
import { COUNTRY_OPTIONS } from "@/lib/countries";
import { lineName } from "@/lib/bulletinLines";
import { cn } from "@/lib/utils";
import {
  CONSULAR_DETAILS_OPEN,
  GREEN_CARD_FIELD_LABELS,
  GREEN_CARD_PATH_LABELS,
  bulletinLineOf,
  greenCardPathOf,
  hasGreenCardDates,
  isFamilyBased,
  rfeEntriesOn,
  rfeFormFiledOn,
  type GreenCardPath,
} from "@/lib/perm";
import { DateInput } from "@/components/forms/DateInput";
import { Input } from "@/components/ui/input";
import { tidyNvcCaseNumber } from "@convex/lib/nvcNumber";
import { SELECT_CLASS, caseFieldRenderers } from "./caseFieldRenderers";
import { ConsularPostField } from "./ConsularPostField";
import { CourtHearingsField } from "./CourtHearingsField";
import { FormRfes } from "./FormRfes";

/** What each path's steps are called in its picture. */
const PATH_STEPS: Record<GreenCardPath, readonly string[]> = {
  adjustment: ["I-485 filed", "Fingerprints", "Interview, if called", "Approved", "Card"],
  consular: ["Visa Center", "DS-260", "Interview", "Visa and entry", "Card"],
};

const PATH_ICON: Record<GreenCardPath, typeof IdentificationCardIcon> = {
  adjustment: IdentificationCardIcon,
  consular: AirplaneTiltIcon,
};

/** The stage colour each path is drawn in, the same as its stage everywhere else. */
const PATH_STAGE: Record<GreenCardPath, "i485" | "consular"> = { adjustment: "i485", consular: "consular" };

/** What a path's choice says beneath its title, in one sentence. */
const PATH_NOTE: Record<GreenCardPath, string> = {
  adjustment: "For someone in the US. The work permit and travel document are usually filed with it.",
  consular: "For someone abroad, or who chooses to finish at a consulate. The card follows entry to the US.",
};

export interface GreenCardSectionProps {
  values?: Partial<CaseFormData>;
  errors?: Record<string, string>;
  dateConstraints?: Record<string, DateConstraint>;
  onChange?: (field: keyof CaseFormData, value: string | number | boolean | undefined) => void;
  onDateChange?: (field: keyof CaseFormData, value: string) => void;
  onBlur?: (field: string, value: string | undefined) => void;
  /** An immigration court case's hearings, as a whole list; the form's own handler when absent. */
  onHearingsChange?: (hearings: CourtHearingEntry[]) => void;
  /**
   * Whether a case may keep the I-485's Supplement J receipt yet (I485J_RECEIPTS_OPEN, convex/lib/i485jReceipts.ts).
   * Closed, the box shows only on a case that already holds one, so it can be read and cleared.
   */
  i485jOpen?: boolean;
  /**
   * Whether a case may keep the person's country of citizenship yet (CITIZENSHIP_OPEN, convex/lib/citizenship.ts).
   * Closed, the form doesn't offer it.
   */
  citizenshipOpen?: boolean;
  /**
   * Whether a case may keep its Notice to Appear and what a judge decided yet (CASE_OUTCOMES_OPEN,
   * convex/lib/caseOutcomes.ts). Closed, the court's fields ask for neither.
   */
  outcomesOpen?: boolean;
  /** Whether a case may keep a visa refusal and its ground yet (VISA_REFUSAL_OPEN, convex/lib/visaRefusal.ts). */
  refusalOpen?: boolean;
}

/** The adjustment-or-consulate choice, as the two paths' steps side by side. */
function PathChoice({
  chosen,
  following,
  onPick,
}: {
  chosen: GreenCardPath | undefined;
  /** The path the dates put the case on when no choice was made. */
  following: GreenCardPath | undefined;
  onPick: (path: GreenCardPath | undefined) => void;
}) {
  const headingId = React.useId();
  const shown = chosen ?? following;
  return (
    <div className="space-y-2">
      <p id={headingId} className="text-sm font-semibold">
        The path to the green card
      </p>{" "}
      <div role="radiogroup" aria-labelledby={headingId} className="grid grid-cols-1 gap-3 [&>*]:min-w-0 md:grid-cols-2">
        {(["adjustment", "consular"] as const).map((path) => {
          const Icon = PATH_ICON[path];
          const visual = STAGE_VISUALS[PATH_STAGE[path]];
          const titleId = `${headingId}-${path}-title`;
          const stepsId = `${headingId}-${path}-steps`;
          const on = shown === path;
          return (
            <label
              key={path}
              className={cn(
                "flex cursor-pointer flex-col border-2 bg-card transition-colors focus-within:ring-2 focus-within:ring-ring",
                on ? visual.border : "border-border hover:bg-accent",
              )}
            >
              <span aria-hidden="true" className={cn("block h-1.5", visual.fill)} />
              <span className="flex items-start gap-3 p-3">
                <input
                  type="radio"
                  name="greenCardPath"
                  value={path}
                  checked={chosen === path}
                  onChange={() => onPick(path)}
                  aria-labelledby={titleId}
                  aria-describedby={stepsId}
                  className="mt-1 size-5 shrink-0 accent-[var(--primary)]"
                />
                <span className="min-w-0 space-y-2">
                  <span id={titleId} className="flex items-center gap-2 font-semibold">
                    <Icon aria-hidden="true" className={cn("size-5 shrink-0", visual.ink)} weight="bold" />
                    {keepWhole(GREEN_CARD_PATH_LABELS[path])}
                  </span>{" "}
                  <span id={stepsId} className="block space-y-2">
                    <span className="block text-sm text-soft">{keepWhole(PATH_NOTE[path])}</span>{" "}
                    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
                      {PATH_STEPS[path].map((step, i) => (
                        <React.Fragment key={step}>
                          {i > 0 ? <ArrowRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" /> : null}
                          <span className="bg-tint px-1.5 py-0.5">{keepWhole(step)}</span>{" "}
                        </React.Fragment>
                      ))}
                    </span>
                  </span>
                </span>
              </span>
            </label>
          );
        })}
      </div>{" "}
      {chosen ? (
        <button
          type="button"
          onClick={() => onPick(undefined)}
          className="min-h-11 text-sm font-semibold underline underline-offset-4"
        >
          Clear the choice
        </button>
      ) : following ? (
        <p className="text-sm text-soft">
          {keepWhole(`Not chosen yet. The dates entered put the case on the ${following === "consular" ? "consulate" : "I-485"} path.`)}
        </p>
      ) : (
        <p className="text-sm text-soft">Not chosen yet. Pick one when the case gets there.</p>
      )}
    </div>
  );
}

/** What the line says when it can't be named yet: the step the case is missing. */
function lineMissing(values: Partial<CaseFormData>): string {
  if (isFamilyBased(values)) {
    if (values.familyCategory === "IR") {
      return "None: an immediate relative isn't in the visa bulletin, since a visa is always available.";
    }
    return values.familyCategory
      ? "Add the country of birth to name it."
      : "Pick the family category in the I-130 section and add the country of birth to name it.";
  }
  return values.ebCategory || values.i140Category
    ? "Add the country of birth to name it."
    : "Pick the preference category under Basic information and add the country of birth to name it.";
}

export function GreenCardSection(props: GreenCardSectionProps) {
  const section = useI140Section(props);
  const { values, errors, onChange } = section;
  const context = useFormSectionContextOptional();
  const onHearingsChange =
    props.onHearingsChange ?? ((hearings: CourtHearingEntry[]) => context?.onChange("courtHearings", hearings));
  const { dateField, receiptField } = caseFieldRenderers(section);

  const following = greenCardPathOf({ ...values, greenCardPath: undefined });
  const path = values.greenCardPath ?? following;
  const bulletin = bulletinLineOf(values);
  const line = bulletin ? lineName(bulletin.category, bulletin.country) : null;

  const countrySelect = (field: "countryOfBirth" | "chargeabilityCountry" | "citizenshipCountry", empty: string, hint: string) => (
    <FormField
      label={field === "citizenshipCountry" ? CITIZENSHIP_LABEL : GREEN_CARD_FIELD_LABELS[field]}
      name={field}
      error={errors?.[field]}
      hint={hint}
    >
      <select
        id={field}
        name={field}
        value={values[field] || ""}
        onChange={(e) => onChange(field, e.target.value || undefined)}
        className={cn(SELECT_CLASS, errors?.[field] && "border-destructive")}
        aria-invalid={!!errors?.[field]}
      >
        <option value="">{empty}</option>
        {COUNTRY_OPTIONS.map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </select>
    </FormField>
  );

  return (
    <div className="space-y-6">
      <PathChoice chosen={values.greenCardPath} following={following} onPick={(p) => onChange("greenCardPath", p)} />

      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">
          {countrySelect("countryOfBirth", "Not set", "Where the person was born (optional)")}
          {countrySelect(
            "chargeabilityCountry",
            "Same as country of birth",
            "Set only when the case is charged to another country, such as a spouse's",
          )}
          {/* Read only for the travel caution on a case through a consulate, never the bulletin line. */}
          {props.citizenshipOpen
            ? countrySelect("citizenshipCountry", "Not set", "Used only for the travel caution on a case through a consulate (optional)")
            : null}
        </div>{" "}
        <p className="text-sm">
          <span className="font-semibold">Visa bulletin line:</span>{" "}
          {line ? (
            <KeepWhole>{line}</KeepWhole>
          ) : (
            <span className="text-soft">{keepWhole(lineMissing(values))}</span>
          )}
        </p>
      </div>

      {path === "adjustment" ? (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold"><KeepWhole>{"Adjustment of status (I-485)"}</KeepWhole></h3>
          <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">
            {dateField("i485FilingDate", "When USCIS received the I-485")}
            {dateField("i485ReceiptDate", "The date on the receipt notice (optional)")}
            {receiptField("i485ReceiptNumber")}
            <div className="md:col-span-2 empty:hidden">
              <ReceiptRecordOffer
                field="i485ReceiptNumber"
                typed={values.i485ReceiptNumber}
                values={values as Record<string, unknown>}
                onFill={(field, value) => {
                  onChange(field as keyof CaseFormData, value);
                  section.onDateChange(field as keyof CaseFormData, value);
                }}
              />
            </div>
            {props.i485jOpen || values.i485jReceiptNumber ? receiptField("i485jReceiptNumber") : null}
            {dateField("i485BiometricsDate", "The fingerprint appointment (optional)")}
            {dateField("i485TransferDate", "When USCIS moved it to a field office, the newest move (optional)")}
            {dateField("i485InterviewDate", "Only when USCIS calls one (optional)")}
            {dateField("i485ApprovalDate", "The date on the approval notice")}
            {dateField("i485DenialDate", "Only if USCIS denied it: the date on the denial notice")}
          </div>
          <FormRfes form="I-485" filed={values.i485FilingDate} />
          <h3 className="text-sm font-semibold"><KeepWhole>{"Work permit (I-765) and travel document (I-131)"}</KeepWhole></h3>
          <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">
            {dateField("eadFilingDate", "Usually filed with the I-485 (optional)")}
            {receiptField("eadReceiptNumber")}
            {dateField("eadBiometricsDate", "Only if USCIS set one for the work permit itself (optional)")}
            {dateField("eadApprovalDate", "The date on the approval notice (optional)")}
            {laterDecisionOffered("eadDenialDate", values, "form") ? dateField("eadDenialDate", "Only if USCIS denied it: the date on the denial notice") : null}
            {dateField("eadExpirationDate", "The end date printed on the card, for the renewal reminders (optional)")}
            {dateField("eadReceivedDate", "The day the card came (optional)")}
            {dateField("apFilingDate", "Usually filed with the I-485 (optional)")}
            {receiptField("apReceiptNumber")}
            {dateField("apBiometricsDate", "Only if USCIS set one for the travel document itself (optional)")}
            {dateField("apApprovalDate", "The date on the approval notice (optional)")}
            {laterDecisionOffered("apDenialDate", values, "form") ? dateField("apDenialDate", "Only if USCIS denied it: the date on the denial notice") : null}
            {dateField("apExpirationDate", "The end date printed on the document (optional)")}
            {dateField("apReceivedDate", "The day it came (optional)")}
          </div>
          <FormRfes form="I-765" filed={values.eadFilingDate} />
          <FormRfes form="I-131" filed={values.apFilingDate} />
        </div>
      ) : null}

      {path === "consular" ? (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold">Immigrant visa at a consulate</h3>
          {/* State's order of steps (convex/lib/perm/greenCard.ts CONSULAR_DATE_FIELDS). The person types each one. */}
          <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">
            {CONSULAR_DETAILS_OPEN ? (
              <ConsularPostField
                value={values.consularPost}
                error={errors?.consularPost}
                onChange={(post) => onChange("consularPost", post)}
              />
            ) : null}
            <FormField label="NVC case number" name="nvcCaseNumber" error={errors?.nvcCaseNumber} hint="Three letters and ten digits, on NVC's welcome letter (optional)">
              <Input
                id="nvcCaseNumber"
                name="nvcCaseNumber"
                type="text"
                value={values.nvcCaseNumber || ""}
                onChange={(e) => onChange("nvcCaseNumber", tidyNvcCaseNumber(e.target.value) || undefined)}
                maxLength={20}
                aria-invalid={!!errors?.nvcCaseNumber}
                data-private
                placeholder="e.g., MBA2026123456"
              />
            </FormField>
            {dateField("nvcSentDate", "The day on USCIS's status page, \"Case Was Sent to the Department of State\" (optional)")}
            {dateField("nvcReceivedDate", "The day NVC made the case (optional)")}
            {dateField("nvcWelcomeLetterDate", "The date on NVC's welcome letter, with the case number (optional)")}
            {dateField("nvcFeesPaidDate", "When the last of NVC's fees was paid (optional)")}
            {dateField("ds260SubmittedDate", "When the immigrant visa application went in")}
            {dateField("nvcDocumentarilyCompleteDate", "The day NVC's email said the case is documentarily complete")}
            {dateField("consularInterviewLetterDate", "The date on the letter that set the interview (optional)")}
            {dateField("consularInterviewDate", "The interview at the consulate")}
            {dateField("consularAdminProcessingDate", "Only if the officer refused under 221(g) for more processing")}
            {props.refusalOpen ? (
              <FormField label={VISA_REFUSAL_LABELS.visaRefusalDate} name="visaRefusalDate" error={errors?.visaRefusalDate} hint="The day on the refusal letter, when it was for a ground other than 221(g) (optional)">
                <DateInput
                  id="visaRefusalDate"
                  name="visaRefusalDate"
                  value={values.visaRefusalDate || ""}
                  onChange={(e) => onChange("visaRefusalDate", e.target.value || undefined)}
                  onBlur={(e) => section.onBlur("visaRefusalDate", e.target.value || undefined)}
                  maxDate={easternDay()}
                  error={!!errors?.visaRefusalDate}
                />
              </FormField>
            ) : null}
            {props.refusalOpen && (values.visaRefusalDate || values.visaRefusalGround) ? (
              <FormField label={VISA_REFUSAL_LABELS.visaRefusalGround} name="visaRefusalGround" error={errors?.visaRefusalGround} hint="The section of the law named on the letter">
                <select
                  id="visaRefusalGround"
                  name="visaRefusalGround"
                  value={values.visaRefusalGround || ""}
                  onChange={(e) => onChange("visaRefusalGround", e.target.value || undefined)}
                  className={SELECT_CLASS}
                  aria-invalid={!!errors?.visaRefusalGround}
                >
                  <option value="">Not set</option>
                  {VISA_REFUSAL_GROUNDS.map((g) => (
                    <option key={g.value} value={g.value}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </FormField>
            ) : null}
            {CONSULAR_DETAILS_OPEN ? dateField("visaIssuedDate", "The day the consulate issued the immigrant visa") : null}
            {CONSULAR_DETAILS_OPEN ? dateField("usEntryDate", "The day you entered the US on the immigrant visa") : null}
          </div>
        </div>
      ) : null}

      {/* A request kept from before the path changed stays in reach, never hidden. */}
      {path !== "adjustment"
        ? (["I-485", "I-765", "I-131"] as const).map((form) =>
            rfeEntriesOn(values.rfeEntries, form).length > 0 ? <FormRfes key={form} form={form} filed={rfeFormFiledOn(form, values) ?? undefined} /> : null,
          )
        : null}

      {path || hasGreenCardDates(values) ? (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold">The card</h3>
          <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">
            {dateField("cardProducedDate", "When USCIS says the card was made (optional)")}
            {dateField("cardReceivedDate", "When it arrived. This completes the case.")}
          </div>
        </div>
      ) : null}

      {HEARING_DATES_OPEN ? (
        <CourtHearingsField
          court={values.immigrationCourt}
          hearings={values.courtHearings ?? []}
          errors={errors}
          onCourtChange={(court) => onChange("immigrationCourt", court)}
          onHearingsChange={onHearingsChange}
          outcome={
            props.outcomesOpen
              ? {
                  today: easternDay(),
                  notice: values.noticeToAppearDate,
                  decided: values.asylumJudgeDecisionDate,
                  judged: values.judgeOutcome,
                  onChange: (field, value) => onChange(field, value),
                }
              : undefined
          }
        />
      ) : null}
    </div>
  );
}
