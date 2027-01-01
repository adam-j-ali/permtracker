"use client";

import { WarningIcon } from "@phosphor-icons/react";

import { errorsToFieldMap } from "@/components/forms/case-form.helpers";
import { RequestEntryList } from "@/components/forms/sections/RequestEntryList";
import { useFormSectionContext } from "@/components/forms/useCaseFormSection";
import { keepWhole } from "@/components/ui/keep-whole";
import { validateCaseForm } from "@/lib/forms/case-form-schema";
import { denialLine } from "@/lib/forms/denialLine";
import { OWN_PERM_DAYS, PERM_AUDIT_DAYS, PERM_DENIAL_DAYS, type PermDayField } from "@/lib/myCase/permDays";
import { easternDay } from "@/lib/time";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { LATER_DECISION_LABELS, laterDecisionOffered } from "@convex/lib/laterDecisions";
import { shortDate } from "@convex/lib/months";
import { AUDIT_ANSWER_DAYS } from "@convex/lib/perm/constants";
import { AUDIT_ANSWER_LABELS, auditLetterDue } from "@convex/lib/perm/deadlines/auditAnswer";

import { SectionDateField } from "./SectionDateField";

/** Each day's name and line on the case manager's form, and its line on the person's own case (its name: permDays.ts). */
const DAYS: Record<PermDayField, { firm: string; fallbackHint?: string; ownHint: string }> = {
  eta9089FilingDate: {
    firm: "Filing date",
    fallbackHint: "Date ETA 9089 was filed (30+ days after the last step, within 180 days of the first)",
    ownHint: "The day your employer sent the PERM to DOL.",
  },
  eta9089CertificationDate: { firm: "Certification date", fallbackHint: "Date ETA 9089 was certified by DOL", ownHint: "The day DOL approved the PERM." },
  eta9089AuditDate: { firm: "Audit letter date", fallbackHint: "The date on DOL's audit letter, if DOL sent one", ownHint: "The date on DOL's letter. DOL writes to your employer or the law firm." },
  eta9089AuditDueDate: { firm: AUDIT_ANSWER_LABELS.eta9089AuditDueDate, ownHint: `Leave this empty for ${AUDIT_ANSWER_DAYS} days from the letter.` },
  eta9089AuditResponseDate: { firm: AUDIT_ANSWER_LABELS.eta9089AuditResponseDate, ownHint: "The day the answer went to DOL. That stops the reminders." },
  eta9089DenialDate: { firm: "Denial date", ownHint: "The date on DOL's letter." },
  eta9089ReconsiderationDate: { firm: "Reconsideration requested", ownHint: "The day your employer asked. DOL calls this reconsideration." },
  eta9089ReconsiderationDeniedDate: { firm: "Reconsideration denied", ownHint: "The date on DOL's second letter." },
  eta9089BalcaRequestDate: { firm: "BALCA review requested", ownHint: "BALCA is DOL's board of appeals." },
  eta9089BalcaDecisionDate: { firm: LATER_DECISION_LABELS.eta9089BalcaDecisionDate, fallbackHint: "The date on BALCA's decision", ownHint: "The date on DOL's decision." },
};

export function PermDay({ field, warning }: { field: PermDayField; warning?: string }) {
  const { side, formData } = useFormSectionContext();
  const { firm, fallbackHint, ownHint } = DAYS[field];
  const letter = formData.eta9089AuditDate;
  return (
    <SectionDateField
      field={field}
      label={side === "firm" ? firm : OWN_PERM_DAYS[field]}
      fallbackHint={fallbackHint}
      warning={warning}
      ownHint={
        field === "eta9089AuditDueDate" && letter
          ? `Leave this empty for ${shortDate(auditLetterDue(letter))}, ${AUDIT_ANSWER_DAYS} days from the letter. Add a day only if the letter or an extension names another.`
          : ownHint
      }
    />
  );
}

/** DOL's audit letter, and its answer once there's a letter. */
export function AuditDays() {
  const { formData } = useFormSectionContext();
  const begun = PERM_AUDIT_DAYS.some((field) => formData[field]);
  return PERM_AUDIT_DAYS.filter((field) => begun || field === "eta9089AuditDate").map((field) => <PermDay key={field} field={field} />);
}

/** The denial first, then what the employer can ask for after it. A person's own case shows each day once it can come. */
export function DenialDays() {
  const { side, formData } = useFormSectionContext();
  const offered = (field: PermDayField): boolean => {
    if (field === "eta9089DenialDate" || formData[field]) return true;
    if (!formData.eta9089DenialDate) return false;
    if (field === "eta9089BalcaDecisionDate") return laterDecisionOffered(field, formData, "form");
    return side === "firm" || field !== "eta9089ReconsiderationDeniedDate" || !!formData.eta9089ReconsiderationDate;
  };
  // A request made after its last day is said at once on a person's own case; the case manager's form lists it with a refused save.
  const doubts = side === "own" && formData.eta9089DenialDate ? errorsToFieldMap(validateCaseForm(formData).warnings) : {};
  return PERM_DENIAL_DAYS.filter(offered).map((field) => <PermDay key={field} field={field} warning={doubts[field]} />);
}

export function DenialLine() {
  const { side, formData } = useFormSectionContext();
  const line = denialLine(formData, side, easternDay());
  if (!line) return null;
  return (
    <div
      role="status"
      className={line.late ? "flex items-start gap-2 border-2 border-data-warn bg-data-warn/15 p-3 text-sm text-data-warn-ink" : "border-2 border-input bg-tint p-3 text-sm"}
    >
      {line.late ? <WarningIcon aria-hidden className="mt-0.5 size-4 shrink-0" weight="bold" /> : null}
      <p>{keepWhole(line.text)}</p>
    </div>
  );
}

/** DOL's requests for information on the filed PERM, one open at a time. */
export function DolRequests() {
  const { side, formData } = useFormSectionContext();
  const filed = formData.eta9089FilingDate;
  return (
    <RequestEntryList
      kind="rfi"
      quietWhenEmpty={side === "own"}
      minReceivedDate={filed ? addDaysToISO(filed, 1) : undefined}
      receivedDisabled={filed ? undefined : { disabled: true, reason: "Enter ETA 9089 filing date first" }}
    />
  );
}
