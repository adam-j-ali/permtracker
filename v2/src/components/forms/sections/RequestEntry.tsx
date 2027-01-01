"use client";

import * as React from "react";
import { memo, useCallback, useMemo, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { FormField } from "@/components/forms/FormField";
import { DateInput } from "@/components/forms/DateInput";
import { useFormSectionContextOptional } from "@/components/forms/useCaseFormSection";
import { validateDateField } from "@/hooks/useDateFieldValidation";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Fold } from "@/components/ui/fold";
import { XIcon } from "@phosphor-icons/react";
import type { CaseSide } from "@/lib/forms/caseSide";
import { cn } from "@/lib/utils";
import { ToneBadge } from "@/components/ui/badge";
import { getRfiRfeUrgency, type UrgencyLevelWithCompletion } from "@/lib/status/urgency";
import { calculateRFIDueDate, RFI_DUE_DAYS, rfiDueAfterReceivedChange } from "@/lib/perm";
import type { ISODateString, RfeEntryForm } from "@/lib/perm";
import { useRequestFacts, type RequestKind } from "@/components/forms/CaseFormContext";
import type { CaseFormData, RFIEntry, RFEEntry } from "@/lib/forms/case-form-schema";
import { formatDateForDisplay, type DateConstraint } from "@/lib/forms/date-constraints";
import { addDaysToISOSafe } from "@convex/lib/dateValidation";
import { latestDayFor } from "@convex/lib/perm/validators/dates";
import { easternDay } from "@convex/lib/time";
import { CharLimit } from "@/components/ui/char-limit";
import { ChoiceRow } from "@/components/ui/choice-row";
import { LATER_DECISIONS_OPEN } from "@convex/lib/laterDecisions";
import { rfeEnded, rfiEnded } from "@convex/lib/perm/openRequests";
import { REQUEST_NOTICE_NAMES, REVOCABLE_FORMS, type RequestNotice } from "@convex/lib/perm/rfeForms";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";

// ============================================================================
// KINDS
// ============================================================================

interface RequestKindCopy {
  /** Short name: "RFI" or "RFE". */
  label: string;
  /** Full name: "Request for Information". */
  name: string;
  /** What the agency asks for, in lower case. */
  asks: string;
  /** The agency that sends it. */
  agency: string;
  /** The filing the request follows. */
  priorFiling: string;
  titlePlaceholder: string;
  dueHint: string;
  /** Present when a due date is filled in from the received date; absent when the user enters it. */
  calculateDueDate: ((receivedDate: string) => string) | null;
}

/**
 * What differs between the two kinds of request. An RFI comes from DOL during
 * ETA 9089 review. Its due date is filled in as 30 days after it arrives, and
 * the day DOL's letter prints replaces it: 20 CFR 656.20(d) names no number of
 * days. An RFE comes from USCIS during I-140 review
 * and is due when its notice says (typically 30 to 90 days, standard 87), so
 * the user enters the due date.
 */
export const REQUEST_KINDS: Record<RequestKind, RequestKindCopy> = {
  rfi: {
    label: "RFI",
    name: "Request for Information",
    asks: "information",
    agency: "DOL",
    priorFiling: "ETA 9089",
    titlePlaceholder: "e.g., Clarification on job duties",
    dueHint: "Filled in as 30 days from the day you received the request. If DOL's letter prints another day, type that one.",
    calculateDueDate: calculateRFIDueDate,
  },
  rfe: {
    label: "RFE",
    name: "Request for Evidence",
    asks: "evidence",
    agency: "USCIS",
    priorFiling: "I-140",
    titlePlaceholder: "e.g., Additional evidence of ability to pay",
    dueHint: "Typically 30-90 days (standard 87) - check RFE notice for exact deadline",
    calculateDueDate: null,
  },
};

/** A request on a form past the petition: its form's name, and an example of what USCIS asks for on it. */
const RFE_TITLE_PLACEHOLDER: Record<Exclude<RfeEntryForm, "I-140">, string> = {
  "I-485": "e.g., Updated medical exam",
  "I-765": "e.g., Proof of eligibility category",
  "I-131": "e.g., Passport-style photos",
  "I-129": "e.g., More about the job and the duties",
  "I-130": "e.g., More proof of the relationship",
  "I-129F": "e.g., Proof that you met in person",
  "N-400": "e.g., Tax transcripts",
  "I-751": "e.g., More proof of the marriage",
  "I-821": "e.g., Proof of nationality",
  "I-821D": "e.g., Proof of continuous residence",
  "I-730": "e.g., More proof of the relationship",
};

/**
 * A request's words, for its kind and, for an RFE, its form (rfeForms.ts). An RFE on the I-485, the work permit (I-765),
 * the travel document (I-131), an H-1B's or H-2's petition (I-129) or a family case's (I-130, I-129F) is named for its
 * form, so it reads apart from the I-140's on the same page, follows its own form's filing, and is due on the day its notice prints. An RFE naming no form, or the I-140, keeps the words above.
 */
export function requestCopy(kind: RequestKind, form?: RfeEntryForm, notice?: RequestNotice): RequestKindCopy {
  const copy = REQUEST_KINDS[kind];
  if (kind === "rfe" && notice) {
    return {
      ...copy,
      label: form && form !== "I-140" ? `${form} ${REQUEST_NOTICE_NAMES[notice]}` : REQUEST_NOTICE_NAMES[notice],
      name: REQUEST_NOTICE_NAMES[notice],
      priorFiling: form ?? "I-140",
      titlePlaceholder: "e.g., What USCIS says is missing",
      dueHint: "The due date printed on the notice",
    };
  }
  if (kind !== "rfe" || !form || form === "I-140") return copy;
  return {
    ...copy,
    label: `${form} RFE`,
    priorFiling: form,
    titlePlaceholder: RFE_TITLE_PLACEHOLDER[form],
    dueHint: "The due date printed on the notice",
  };
}

/** An entry's boxes in a case manager's words, and in plain ones for the person whose case it is. */
const ENTRY_WORDS: Record<CaseSide, (copy: RequestKindCopy) => Record<"remove" | "open" | "answered" | "title" | "titleHint" | "came" | "due" | "dueHint" | "sent" | "sentFirst" | "notesHint", string>> = {
  firm: (copy) => ({
    remove: `Remove ${copy.label}`,
    open: `Active ${copy.label}`,
    answered: "Completed",
    title: "Title",
    titleHint: `Brief description of ${copy.label} (optional)`,
    came: "Received date",
    due: "Response due",
    dueHint: copy.dueHint,
    sent: "Response submitted",
    sentFirst: "Enter received date first",
    notesHint: "Additional notes (optional)",
  }),
  own: (copy) => ({
    remove: `Remove this question from ${copy.agency}`,
    open: "Waiting for an answer",
    answered: "Answered",
    title: `What ${copy.agency} asked for`,
    titleHint: "In a few words.",
    came: `${copy.agency} asked`,
    due: "Answer due",
    dueHint: `Filled in as ${RFI_DUE_DAYS} days from the day the request came. If the letter names another day, type that one.`,
    sent: "Answered",
    sentFirst: `Add the day ${copy.agency} asked first.`,
    notesHint: "Anything to keep with this request.",
  }),
};

type EntryDate = "receivedDate" | "responseDueDate" | "responseSubmittedDate";
type EntryKey = keyof (RFIEntry | RFEEntry);
type EntryPath<K extends EntryKey> = `${RequestKind}Entries.${number}.${K}`;

// ============================================================================
// TYPES
// ============================================================================

export interface RequestEntryProps {
  /**
   * Which kind of request this entry is
   */
  kind: RequestKind;

  /**
   * For an RFE, the form its list holds (rfeForms.ts), which names it and the filing it follows
   */
  form?: RfeEntryForm;

  /**
   * Index of this entry in the case's whole array (for field registration)
   */
  index: number;

  /**
   * Min date constraint for received date (the day after the filing the request follows)
   */
  minReceivedDate?: string;

  /**
   * Max date constraint for received date
   */
  maxReceivedDate?: string;

  /**
   * Whether received date field is disabled (missing filing date)
   */
  receivedDisabled?: {
    disabled: boolean;
    reason?: string;
  };

  /**
   * Remove handler - takes index so parent can pass stable callback.
   */
  onRemove: (index: number) => void;
}

// ============================================================================
// CONSTANTS
// ============================================================================

/**
 * Urgency-based styling classes for the entry card.
 * Memoized outside component to prevent recreation.
 */
/** The entry's edge says how near its due date is; nothing is filled. */
const URGENCY_CLASSES: Record<UrgencyLevelWithCompletion, string> = {
  urgent: "border-destructive",
  soon: "border-data-warn",
  normal: "border-border",
  completed: "border-primary",
};

// ============================================================================
// COMPONENT
// ============================================================================

/**
 * RequestEntry Component
 *
 * One RFI or RFE entry card. Reads its fields with useWatch and writes them
 * with setValue, so typing in one entry re-renders only that entry.
 *
 * Rules (from perm_flow.md):
 * - Received date must be after the filing the request follows
 * - RFI response due = received + 30 days, until the day on DOL's letter is typed over it
 * - RFE response due is entered from the notice
 * - Response submitted must be after received and before due
 * - Only one active request of a kind at a time (no submitted date = active)
 *
 * @example
 * ```tsx
 * <RequestEntry
 *   kind="rfi"
 *   index={0}
 *   minReceivedDate={formData.eta9089FilingDate}
 *   onRemove={(idx) => remove(idx)}
 * />
 * ```
 */
function RequestEntryComponent({
  kind,
  form,
  index,
  minReceivedDate,
  maxReceivedDate,
  receivedDisabled,
  onRemove,
}: RequestEntryProps) {
  // What USCIS sent, asked on its own entries while a notice can be kept (convex/lib/laterDecisions.ts), or on one that holds one.
  const notice = useWatch<CaseFormData, `rfeEntries.${number}.notice`>({ name: `rfeEntries.${index}.notice`, disabled: kind !== "rfe" });
  const namedForm = useWatch<CaseFormData, `rfeEntries.${number}.form`>({ name: `rfeEntries.${index}.form`, disabled: kind !== "rfe" });
  const own = kind === "rfe" ? notice : undefined;
  const copy = requestCopy(kind, form, own);
  const { setValue, formState: { errors } } = useFormContext<CaseFormData>();

  // Use useWatch to subscribe to specific fields - this is much more efficient
  // than passing the entire entry object from the parent, as it only re-renders
  // when the watched fields actually change
  const title = useWatch<CaseFormData, EntryPath<"title">>({
    name: `${kind}Entries.${index}.title`,
  });
  const description = useWatch<CaseFormData, EntryPath<"description">>({
    name: `${kind}Entries.${index}.description`,
  });
  const notes = useWatch<CaseFormData, EntryPath<"notes">>({
    name: `${kind}Entries.${index}.notes`,
  });
  const receivedDate = useWatch<CaseFormData, EntryPath<"receivedDate">>({
    name: `${kind}Entries.${index}.receivedDate`,
  });
  const responseDueDate = useWatch<CaseFormData, EntryPath<"responseDueDate">>({
    name: `${kind}Entries.${index}.responseDueDate`,
  });
  const responseSubmittedDate = useWatch<CaseFormData, EntryPath<"responseSubmittedDate">>({
    name: `${kind}Entries.${index}.responseSubmittedDate`,
  });

  // The days Save takes (validators/rfi.ts, rfe.ts, dates.ts): it came by today, after its form's filing; its answer
  // is due after it came and is sent from that day on.
  const today = easternDay();
  const limits: Record<EntryDate, DateConstraint> = {
    receivedDate: { min: minReceivedDate, max: maxReceivedDate ?? latestDayFor(`${kind}_received_date`, today) },
    responseDueDate: { min: addDaysToISOSafe(receivedDate, 1) ?? undefined, max: latestDayFor(`${kind}_due_date`, today) },
    responseSubmittedDate: { min: receivedDate || undefined, max: latestDayFor(`${kind}_submitted_date`, today) },
  };

  // What's wrong with this entry: a day outside its limits once its box has been left, then a refused Save's errors,
  // then the form's own.
  const [left, setLeft] = useState<Partial<Record<EntryDate, boolean>>>({});
  const section = useFormSectionContextOptional();
  const saveErrors = section?.errors;
  const side = section?.side ?? "firm";
  const words = ENTRY_WORDS[side](copy);
  const entryErrors = errors[`${kind}Entries`]?.[index];
  const fieldErrors: Record<string, string> = {};
  for (const [field, value] of [["receivedDate", receivedDate], ["responseDueDate", responseDueDate], ["responseSubmittedDate", responseSubmittedDate]] as const) {
    const outside = left[field] ? validateDateField(field, value || undefined, limits[field], {}).error : undefined;
    const said = saveErrors?.[`${kind}Entries.${index}.${field}`] ?? outside;
    if (said) fieldErrors[field] = said;
  }
  if (entryErrors) {
    for (const [key, value] of Object.entries(entryErrors)) {
      if (value && typeof value === "object" && "message" in value) {
        fieldErrors[key] = (value as { message: string }).message;
      }
    }
  }

  // Memoized field ID generator
  const fieldId = useCallback((field: string) => `${kind}-${index}-${field}`, [kind, index]);

  // Stable handler for text input changes - uses setValue directly
  const handleInputChange = useCallback(
    (field: EntryKey) => (
      event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => {
      const value = event.target.value;
      setValue(
        `${kind}Entries.${index}.${field}` as EntryPath<EntryKey>,
        value || undefined,
        { shouldDirty: true }
      );
    },
    [setValue, kind, index]
  );

  // Stable handler for date input changes. A due date that was filled in follows the received date; a typed one stays.
  const handleDateChange = useCallback(
    (field: EntryDate) => (event: React.ChangeEvent<HTMLInputElement>) => {
      const value = event.target.value;
      setLeft((prev) => ({ ...prev, [field]: false }));
      setValue(
        `${kind}Entries.${index}.${field}` as EntryPath<EntryKey>,
        value || undefined,
        { shouldDirty: true }
      );

      const { calculateDueDate } = REQUEST_KINDS[kind];
      if (calculateDueDate && field === "receivedDate") {
        const typed = !!responseDueDate && !!receivedDate && responseDueDate !== calculateDueDate(receivedDate);
        const dueDate = value
          ? rfiDueAfterReceivedChange(value, { received: receivedDate, due: responseDueDate })
          : typed ? responseDueDate : "";
        setValue(
          `${kind}Entries.${index}.responseDueDate` as EntryPath<"responseDueDate">,
          dueDate as ISODateString,
          { shouldDirty: true }
        );
      }
    },
    [setValue, setLeft, kind, index, receivedDate, responseDueDate]
  );

  const handleDateBlur = (field: EntryDate) => () => setLeft((prev) => ({ ...prev, [field]: true }));

  // An RFI's due box left empty is filled in again.
  const handleDueBlur = () => {
    const { calculateDueDate } = REQUEST_KINDS[kind];
    if (calculateDueDate && receivedDate && !responseDueDate) {
      setValue(`${kind}Entries.${index}.responseDueDate` as EntryPath<"responseDueDate">, calculateDueDate(receivedDate) as ISODateString, { shouldDirty: true });
    }
    handleDateBlur("responseDueDate")();
  };

  // Stable handler for remove button
  const handleRemove = useCallback(() => {
    onRemove(index);
  }, [onRemove, index]);

  // Its form's decision ended it, answered or not (convex/lib/perm/openRequests.ts).
  const facts = useRequestFacts();
  const request = { form: namedForm, notice: own, receivedDate };
  const ended = kind === "rfi" ? rfiEnded(facts, request) : rfeEnded(facts, request);

  // Memoized urgency calculation - uses centralized module
  const urgency = useMemo(
    () => getRfiRfeUrgency(responseDueDate, responseSubmittedDate || (ended ? receivedDate : undefined)),
    [responseDueDate, responseSubmittedDate, ended, receivedDate]
  );

  // Memoized derived states
  const isActive = useMemo(
    () => !responseSubmittedDate && !!receivedDate && !ended,
    [responseSubmittedDate, receivedDate, ended]
  );
  const isCompleted = !!responseSubmittedDate;
  // Filled in and not replaced by the letter's own day.
  const filledInDue = copy.calculateDueDate && receivedDate ? copy.calculateDueDate(receivedDate) : null;
  const autoCalculatedDueDate = !!filledInDue && responseDueDate === filledInDue;
  const dueLater =
    filledInDue && responseDueDate && responseDueDate > filledInDue
      ? `That's more than ${RFI_DUE_DAYS} days after you received the request. Check the day on DOL's letter. The day is saved as typed.`
      : undefined;

  // Memoized hint text to prevent recalculation
  const receivedHint = useMemo(() => {
    if (receivedDisabled?.disabled) return receivedDisabled.reason;
    if (side === "own") return `The day the letter from ${copy.agency} came. DOL writes to your employer or the law firm.`;
    if (minReceivedDate && maxReceivedDate) {
      return `Must be between ${formatDateForDisplay(minReceivedDate)} and ${formatDateForDisplay(maxReceivedDate)}`;
    }
    if (minReceivedDate) {
      return `Must be after ${copy.priorFiling} filing (${formatDateForDisplay(minReceivedDate)})`;
    }
    return `Date ${copy.label} was received`;
  }, [receivedDisabled, minReceivedDate, maxReceivedDate, copy, side]);

  // An answer sent on the day the request arrived, or after its due date, is what happened, so it's kept as entered
  // (V-RFI-04 and V-RFE-04 warn and never refuse). A late one says so, as a warning.
  const submittedHint = useMemo(() => {
    if (!receivedDate) return words.sentFirst;
    if (side === "own") return "The day the answer went out. That stops the reminders.";
    if (!responseDueDate) return "Enter response due date first";
    return `On or after the received date (${receivedDate})`;
  }, [receivedDate, responseDueDate, side, words.sentFirst]);
  const submittedLate =
    responseSubmittedDate && responseDueDate && responseSubmittedDate > responseDueDate
      ? `Sent after the due date (${formatDateForDisplay(responseDueDate)}). The answer is saved as sent.`
      : undefined;

  const titleBox = (
    <FormField label={words.title} name={fieldId("title")} hint={words.titleHint}>
      <CharLimit max={200}>
        <Input
          id={fieldId("title")}
          name={fieldId("title")}
          type="text"
          value={title || ""}
          onChange={handleInputChange("title")}
          placeholder={copy.titlePlaceholder}
        />
      </CharLimit>
    </FormField>
  );
  const descriptionBox = (
    <FormField
      label="Description"
      name={fieldId("description")}
      hint={`What ${copy.agency} is requesting (optional)`}
    >
      <CharLimit max={2000}>
        <Textarea
          id={fieldId("description")}
          name={fieldId("description")}
          value={description || ""}
          onChange={handleInputChange("description")}
          placeholder={`Describe the ${copy.asks} requested...`}
          rows={2}
        />
      </CharLimit>
    </FormField>
  );
  const daysBoxes = (
    <div className={cn("grid [&>*]:min-w-0 grid-cols-1 gap-4", side === "own" ? "@md:grid-cols-2" : "md:grid-cols-3")}>
      <FormField
        label={words.came}
        name={fieldId("receivedDate")}
        error={fieldErrors?.receivedDate}
        hint={keepWhole(receivedHint)}
      >
        <DateInput
          id={fieldId("receivedDate")}
          name={fieldId("receivedDate")}
          value={receivedDate || ""}
          onChange={handleDateChange("receivedDate")}
          onBlur={handleDateBlur("receivedDate")}
          minDate={limits.receivedDate.min}
          maxDate={limits.receivedDate.max}
          error={!!fieldErrors?.receivedDate}
          disabled={receivedDisabled?.disabled}
        />
      </FormField>

      <FormField
        label={words.due}
        name={fieldId("responseDueDate")}
        error={fieldErrors?.responseDueDate}
        warning={dueLater}
        hint={words.dueHint}
        autoCalculated={autoCalculatedDueDate}
      >
        <DateInput
          id={fieldId("responseDueDate")}
          name={fieldId("responseDueDate")}
          value={responseDueDate || ""}
          onChange={handleDateChange("responseDueDate")}
          onBlur={handleDueBlur}
          minDate={limits.responseDueDate.min}
          maxDate={limits.responseDueDate.max}
          error={!!fieldErrors?.responseDueDate}
          disabled={copy.calculateDueDate !== null && !receivedDate}
          autoCalculated={autoCalculatedDueDate}
        />
      </FormField>

      <FormField
        label={words.sent}
        name={fieldId("responseSubmittedDate")}
        error={fieldErrors?.responseSubmittedDate}
        warning={submittedLate}
        hint={submittedHint}
      >
        <DateInput
          id={fieldId("responseSubmittedDate")}
          name={fieldId("responseSubmittedDate")}
          value={responseSubmittedDate || ""}
          onChange={handleDateChange("responseSubmittedDate")}
          onBlur={handleDateBlur("responseSubmittedDate")}
          minDate={limits.responseSubmittedDate.min}
          maxDate={limits.responseSubmittedDate.max}
          error={!!fieldErrors?.responseSubmittedDate}
          disabled={!receivedDate || !responseDueDate}
        />
      </FormField>
    </div>
  );
  const notesBox = (
    <FormField label="Notes" name={fieldId("notes")} hint={words.notesHint}>
      <CharLimit max={2000}>
        <Textarea
          id={fieldId("notes")}
          name={fieldId("notes")}
          value={notes || ""}
          onChange={handleInputChange("notes")}
          placeholder="Add any relevant notes..."
          rows={2}
        />
      </CharLimit>
    </FormField>
  );

  return (
    <div
      className={cn(
        "relative border-2 p-4 shadow-hard-sm border-border",
        URGENCY_CLASSES[urgency]
      )}
      data-testid={`${kind}-entry`}
    >
      {/* ========== STATUS BADGES ========== */}
      <div className="mb-3 flex items-center justify-between gap-2">
        {isActive && (
          <ToneBadge tone="bad"><KeepWhole>{words.open}</KeepWhole></ToneBadge>
        )}
        {isCompleted && (
          <ToneBadge tone="good">{words.answered}</ToneBadge>
        )}

        {/* Remove Button */}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={handleRemove}
          className="ml-auto text-destructive-text"
          aria-label={words.remove}
        >
          <XIcon className="size-4" aria-hidden="true" />
        </Button>
      </div>

      {/* ========== FORM FIELDS ========== */}
      <div className="space-y-4">
        {kind === "rfe" && (LATER_DECISIONS_OPEN || own) ? (
          <ChoiceRow
            label="What did USCIS send?"
            options={[
              { value: "", label: "A request for evidence" },
              { value: "deny", label: "A notice of intent to deny" },
              ...(REVOCABLE_FORMS.includes(form ?? "I-140") ? [{ value: "revoke" as const, label: "A notice of intent to revoke" }] : []),
            ]}
            value={own ?? ""}
            onChange={(v: RequestNotice | "") => setValue(`rfeEntries.${index}.notice`, v || undefined, { shouldDirty: true })}
          />
        ) : null}
        {side === "firm" ? (
          <>
            {titleBox}
            {descriptionBox}
            {daysBoxes}
            {notesBox}
          </>
        ) : (
          <>
            {daysBoxes}
            <Fold name={fieldId("about")} summary="What was asked, and your notes" said={[title, notes].filter(Boolean).join(". ") || undefined}>
              <div className="mt-2 space-y-4 pb-2">
                {titleBox}
                {description ? descriptionBox : null}
                {notesBox}
              </div>
            </Fold>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Custom comparison function for React.memo.
 * Only re-render when props that affect the layout change.
 * The field values are handled via useWatch subscriptions internally.
 */
function arePropsEqual(prevProps: RequestEntryProps, nextProps: RequestEntryProps): boolean {
  return (
    prevProps.kind === nextProps.kind &&
    prevProps.form === nextProps.form &&
    prevProps.index === nextProps.index &&
    prevProps.minReceivedDate === nextProps.minReceivedDate &&
    prevProps.maxReceivedDate === nextProps.maxReceivedDate &&
    prevProps.receivedDisabled?.disabled === nextProps.receivedDisabled?.disabled &&
    prevProps.receivedDisabled?.reason === nextProps.receivedDisabled?.reason &&
    prevProps.onRemove === nextProps.onRemove
  );
}

/**
 * Memoized RequestEntry component with custom comparison.
 *
 * Uses useWatch for field subscriptions, so only re-renders when
 * layout-affecting props change.
 */
export const RequestEntry = memo(RequestEntryComponent, arePropsEqual);
