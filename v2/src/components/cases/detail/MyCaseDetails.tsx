"use client";

import { BALCA_DECIDED } from "@convex/lib/perm/calculators/denialReview";
import { laterDenialOn } from "@convex/lib/laterDecisions";
import { LATER_DECISIONS_OPEN } from "@convex/lib/laterDecisions";
import { pushWithProgress } from "@/lib/navigationProgress";
import { GOAL_CHOICES, type Goal } from "@/lib/myCase/goals";
import { useOpenRoads, withOpenRoads } from "@/hooks/useOpenRoads";
import { useCitizenshipOpen } from "@/hooks/useCitizenshipOpen";
import { denialStanding, type DenialReviewInput, type DolReviewInput } from "@convex/lib/perm/calculators/denialReview";
import type { PwdReviewInput } from "@convex/lib/perm/calculators/pwdReview";
import { openAudit } from "@convex/lib/perm/deadlines/auditAnswer";
import { useI539Open } from "@/hooks/useI539Open";
import { usePersonalDocDatesOpen } from "@/hooks/usePersonalDocDatesOpen";
import { useI485jReceiptsOpen } from "@/hooks/useI485jReceiptsOpen";
import { usePremiumFormsOpen } from "@/hooks/usePremiumFormsOpen";
import { useStemReportsOpen } from "@/hooks/useStemReportsOpen";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import { ShareYourCaseCard } from "./ClientLinkCard";
import { holdsI539, I539_LABELS, I539_RECEIPT_FIELD, I539_RFE_DAYS, I539_RFE_MAIL_DAYS, i539Decided, i539Filed, type I539Facts, type I539Field } from "@convex/lib/i539";
import { isPermanentResident } from "@convex/lib/perm/deadlines/personalDocDeadlines";
import type { PersonalDocDateField } from "@convex/lib/personalDocDates";
import { caseRoadView, isH4StatusOnly, OWN_ROAD_ESTIMATED_STEPS, type CaseRoadStepId, stepAt } from "@/lib/caseRoadView";
import { MilestoneCard, useMilestone } from "@/components/greenCard/MilestoneCard";
import type { CaseBasis, GreenCardFields } from "@convex/lib/perm/greenCard";
import { DacaInitialNote, DacaRenewalNote } from "./DacaNote";
import { H4RenewalNote } from "./H4Note";
import { I485DeniedNote } from "./I485DeniedNote";
import { filingRejected } from "@/lib/uscis/statusGroups";
import { FilingDeniedNote } from "./FilingDeniedNote";
import { PetitionDeniedNote } from "./PetitionDeniedNote";
import { I751WindowNote } from "./I751Note";
import { K1MarryNote } from "./K1Note";
import { N400EligibilityNote } from "./N400Note";
import { O1PeriodNote, O1RfeNote } from "./O1Note";
import { PremiumNote, premiumWords } from "./PremiumNote";
import { OptPeriodNote } from "./OptNote";
import { o1RfeWaiting } from "@convex/lib/o1Road";
import { extractStepSpans, type CaseWithDates } from "@/lib/timeline";
import { InlineCaseTimeline } from "./InlineCaseTimeline";
import { CaseNumberPost } from "@/components/consular/CaseNumberPost";
import { RoadStepEstimate } from "./RoadStepEstimate";
import { PlaceStepsForCase } from "./PlaceStepsForCase";
import { StepEstimatesCard } from "./StepEstimatesCard";
import { AfterVisaNote } from "./AfterVisaNote";
import { CardMailNote } from "./CardMailNote";
import { DolStepNow, dolStepStatus } from "./DolStepNow";
import { PwdReviewNote } from "./PwdReviewNote";
import { ConsularInterviewEstimateCard } from "./ConsularInterviewEstimateCard";
import { AsylumCourtClockNote } from "./AsylumCourtClockNote";
import { OwnCourt } from "./OwnCourt";
import { SavedFactAsk } from "./SavedFactAsk";
import { InvestorConditionsNote } from "./InvestorConditionsNote";
import { TpsDesignationNote } from "./TpsDesignationNote";
import { PausedCountNote } from "./PausedCountNote";
import { TravelBanNote } from "./TravelBanNote";
import { BulletinLineCard } from "./GreenCardTab";
import { casePlaceHref } from "@/lib/placeInLine";
import type { CaseDetailData } from "./case-detail-types";
import { useRouter } from "next/navigation";
import { useFillFromDol } from "@/lib/myCase/fillFromDol";
import { plainError } from "@/lib/caseWriteErrors";
import { useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { AddToMyRoad } from "@/components/dashboard/AddToMyRoad";
import { useEditJump } from "@/hooks/useEditJump";
import {
  ArrowRightIcon,
  BriefcaseIcon,
  HourglassMediumIcon,
  CheckIcon,
  CheckCircleIcon,
  GlobeHemisphereWestIcon,
  PencilSimpleIcon,
  PlusIcon,
  SignpostIcon,
  XIcon,
  CaretDownIcon,
} from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { CASE_RECEIPT_FIELDS, type CaseReceiptField } from "@convex/lib/caseReceipts";
import type { ReceiptCheck, ReceiptChecks } from "@convex/lib/receiptReconcile";
import { longDate, shortDate } from "@convex/lib/months";
import { ProgressStrip } from "@/components/ui/progress-strip";
import { Button, buttonVariants } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { toast } from "@/lib/toast";
import { EXAMPLE_RECEIPT } from "@/lib/uscis/exampleReceipts";
import { receiptThing, savedForCase, type SavedByField, type UpdateDoors } from "@/lib/uscis/accountUpdates";
import { AccountUpdateList } from "@/components/uscis/AccountUpdateList";
import { SavedEstimate } from "@/components/uscis/SavedEstimate";
import { AccountPasteButton } from "@/components/cases/AccountPasteButton";
import { useAccountUpdates } from "@/components/cases/useAccountUpdates";
import { CHROME_STORE_URL } from "@/lib/extensionStore";
import { COUNTRY_OPTIONS, countryName } from "@/lib/countries";
import { normaliseFlagCaseNumber } from "@/lib/flagCaseNumber";
import type { MyCaseField } from "@/lib/myCase/fields";
import { END, myCaseRoad, type MyRoadAsk, type MyRoadStep } from "@/lib/myCase/road";
import { EB_CATEGORIES, EB_CATEGORY_LABELS, GREEN_CARD_PATH_LABELS, GREEN_CARD_PATHS, i140PremiumCounts } from "@/lib/perm";
import { cn } from "@/lib/utils";
import { MY_CASE_CHOICES, choiceLabel } from "@/lib/myCase/choices";
import { postNameFromSlug, useConsularPosts } from "@/lib/consular/useConsularPosts";
import { greenCardPathOf, isNvcCaseNumber } from "@convex/lib/perm/greenCard";
import { daysBetween, easternDay } from "@convex/lib/time";
import { WindowBar } from "@/components/data/WindowBar";
import { useRoadWindow } from "@/components/cases/useRoadWindow";
import type { RoadWindow } from "@/lib/caseRoadView";
import { WINDOW_STEP } from "@/lib/myCase/windowStep";
import { asylumClock } from "@/lib/asylumClock";
import { AsylumReceiptAlert } from "./AsylumReceiptAlert";
import { AnnualFeeNote } from "./AnnualFeeNote";
import { savedCourtClock } from "@/lib/asylumCourtClock";
import { useAsylumCourtClockOpen } from "@/hooks/useAsylumCourtClockOpen";
import { useCaseOutcomesOpen } from "@/hooks/useCaseOutcomesOpen";
import { useVisaRefusalOpen } from "@/hooks/useVisaRefusalOpen";
import { useAsyleeRelativeOpen } from "@/hooks/useAsyleeRelativeOpen";
import { useSavedFactUse } from "@/hooks/useSavedFactUse";
import { asyleeRelativeFiled, asyleeRelativeWindow, holdsAsyleeRelative } from "@convex/lib/asyleeRelative";
import { useStepDetailsOpen } from "@/hooks/useStepDetailsOpen";
import { AsyleeRelativeNote } from "./AsyleeRelativeNote";
import { annualFeeBy, asylumStanding } from "@convex/lib/caseOutcomes";
import { COURT_CARD_STEPS } from "@convex/lib/courtHearings";
import { BASIS_CHOICES } from "@/lib/myCase/choices";
import { followableOffice, officeRow } from "@convex/lib/postedAlerts";
import { isCenter, officeByCode, officeHref, officePlace, USCIS_OFFICES } from "@/lib/uscisOffices";
import { MY_ROAD_STEP, type StepInquiry, waitsToAsk } from "@/lib/caseInquiry";
import { useCaseInquiries } from "@/hooks/useCaseInquiries";
import { StepInquiryLines } from "./StepInquiryLines";
import { WagesBeside } from "./WagesBeside";
import { JobLevelCard } from "./JobLevelCard";
import { useOfferedWageOpen } from "@/hooks/useOfferedWageOpen";
import { dollars } from "@convex/lib/offeredWage";
import { deadlineLine, roadDeadlines } from "@/lib/greenCard/doNow";
import { CaseTimelineShare } from "@/components/cases/detail/CaseTimelineShare";
import type { CaseForTimeline } from "@/lib/caseTimelinePrefill";
import { PostStatusNote } from "@/components/consular/PostStatusNote";
import {
  STEP_RFE_QUESTIONS,
  removingStepRfe,
  savingStepRfe,
  stepRfeFiledOn,
  stepRfeOf,
  stepRfeOffered,
  stepRfePending,
  stepSentChoices,
  stepRfeProblems,
  waitingStepRfe,
  type StepRfeDraft,
  type StepRfeForm,
  type StepRfeQuestion,
  type StepSent,
} from "@/lib/myCase/stepRfe";
import { FoldCaret } from "@/components/data/Fold";

const CONTROL =
  "h-12 w-full min-w-0 border-2 border-input bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

const RECEIPT_FIELDS = new Set<string>(CASE_RECEIPT_FIELDS.map((f) => f.field));

/** A value as typed, checked and tidied for its field; a sentence when it can't be saved. */
export function cleanValue(f: Pick<MyCaseField, "field" | "kind">, raw: string): { ok: true; value: string } | { ok: false; message: string } {
  const typed = raw.trim();
  if (!typed) return { ok: false, message: "Type a value first." };
  if (f.field === "nvcCaseNumber") {
    const tight = typed.toUpperCase().replace(/[^A-Z0-9]/g, "");
    return isNvcCaseNumber(tight) ? { ok: true, value: tight } : { ok: false, message: "An NVC case number is three letters and ten digits, like MBA2026123456." };
  }
  if (f.kind === "text") return typed.length <= 200 ? { ok: true, value: typed } : { ok: false, message: "That's longer than 200 characters." };
  // A count of days: a whole number no OPT exceeds (150 in all with a STEM extension, 8 CFR 214.2(f)(10)(ii)(E)).
  if (f.kind === "days") return /^\d{1,3}$/.test(typed) && Number(typed) <= 150 ? { ok: true, value: String(Number(typed)) } : { ok: false, message: "Type a whole number of days, from 0 to 150." };
  if (f.kind === "money") {
    const [whole = "", cents] = typed.replace(/^\$\s*/, "").split(".", 2);
    const groups = whole.split(",");
    const grouped = groups.length === 1 ? /^\d+$/.test(whole) : /^\d{1,3}$/.test(groups[0]!) && groups.slice(1).every((g) => /^\d{3}$/.test(g));
    const amount = grouped && (cents === undefined || /^\d{1,2}$/.test(cents)) && typed.split(".").length <= 2 ? Number(`${groups.join("")}.${cents ?? 0}`) : Number.NaN;
    return amount > 0 && amount < 100_000_000 ? { ok: true, value: String(amount) } : { ok: false, message: "Type the wage for a year in dollars, like 95,000." };
  }
  if (f.kind !== "number") return { ok: true, value: typed };
  if (RECEIPT_FIELDS.has(f.field) || f.field.endsWith("ReceiptNumber")) {
    const tight = typed.toUpperCase().replace(/[^A-Z0-9]/g, "");
    return /^[A-Z]{3}\d{10}$/.test(tight) ? { ok: true, value: tight } : { ok: false, message: "A USCIS receipt is three letters and ten digits, like IOE0000000000." };
  }
  const ref = normaliseFlagCaseNumber(typed);
  const want = f.field === "pwdCaseNumber" ? "pwd" : "perm";
  if (ref && ref.program === want) return { ok: true, value: ref.caseNumber };
  return {
    ok: false,
    message: want === "pwd" ? "A wage request number looks like P-100-26152-966538." : "A PERM case number looks like G-100-26059-671463.",
  };
}

/** How a saved value reads. */
function shown(f: Pick<MyCaseField, "kind" | "value"> & { field?: string }): string | null {
  if (!f.value) return null;
  if (f.kind === "date") return longDate(f.value) ?? f.value;
  if (f.kind === "country") return countryName(f.value);
  if (f.kind === "category") return (EB_CATEGORY_LABELS as Record<string, string>)[f.value] ?? f.value;
  if (f.kind === "path") return f.value === "adjustment" ? "In the US (I-485)" : f.value === "consular" ? "At a consulate" : f.value;
  if (f.kind === "yesno") return f.value === "yes" ? "Yes" : "No";
  if (f.kind === "days") return `${f.value} ${f.value === "1" ? "day" : "days"}`;
  if (f.kind === "money") return dollars(Number(f.value));
  if (f.kind === "basis") return BASIS_CHOICES.find((b) => b.value === f.value)?.label ?? "Employment-based";
  if (f.kind === "office") {
    const office = officeByCode(f.value);
    return office ? officePlace(office) : f.value;
  }
  if (f.kind === "post") return postNameFromSlug(f.value);
  if (f.kind === "choice" && "field" in f) return choiceLabel(String(f.field), f.value);
  return f.value;
}

/**
 * The value the case's own update takes: a yes or no is a boolean, a wage a number; a removed employer or job title is an empty
 * string, since every case keeps those two fields; anything else removed is null.
 */
function forUpdate(f: Pick<MyCaseField, "field" | "kind">, saved: string | null): string | number | boolean | null {
  if (f.kind === "yesno") return saved === "yes";
  if (f.kind === "money") return saved === null ? null : Number(saved);
  if (saved === null && (f.field === "employerName" || f.field === "positionTitle")) return "";
  return saved;
}

/** Saving one field: the case's own update, then a new number's alert, as adding it anywhere else starts one. */
export function useSaveField(caseId: Id<"cases">) {
  const update = useMutation(api.cases.update);
  const setBasis = useMutation(api.myRoad.setBasis);
  const watchReceipt = useMutation(api.caseReceipts.watch);
  const watchPerm = useMutation(api.caseAlerts.watchMyCase);
  const fillFromDol = useFillFromDol();
  return async (f: Pick<MyCaseField, "field" | "kind" | "value">, next: string | null): Promise<{ error: string | null; alerted: boolean }> => {
    let saved: string | null = null;
    if (next !== null) {
      const clean = cleanValue(f, next);
      if (!clean.ok) return { error: clean.message, alerted: false };
      saved = clean.value;
    }
    try {
      if (f.kind === "basis") {
        const r = await setBasis({ basis: (saved ?? "employment") as CaseBasis, caseId });
        return { error: r.ok ? null : r.message, alerted: false };
      }
      await update({ id: caseId, [f.field]: forUpdate(f, saved) } as Parameters<typeof update>[0]);
    } catch (e) {
      return { error: plainError(e, "That couldn't be saved just now. Try again in a minute."), alerted: false };
    }
    let alerted = false;
    if (saved && f.kind === "number" && saved !== f.value) {
      try {
        if (RECEIPT_FIELDS.has(f.field)) {
          const r = await watchReceipt({ caseId, field: f.field as CaseReceiptField });
          alerted = r.state === "on" || r.state === "pending";
        } else if (f.field === "caseNumber") {
          const r = await watchPerm({ caseNumber: saved });
          alerted = r.ok;
        }
        // DOL's record fills the step's dates and employer the moment its number is saved.
        if (f.field === "caseNumber" || f.field === "pwdCaseNumber") await fillFromDol(caseId, saved);
      } catch {
        /* the number is saved; its alert can be turned on from the number's own page */
      }
    }
    return { error: null, alerted };
  };
}

/** The field offices an I-485 can sit at: every USCIS office but the centers that decide on paper. */
const FIELD_OFFICES = USCIS_OFFICES.filter((o) => !isCenter(o)).slice().sort((a, b) => officePlace(a).localeCompare(officePlace(b)));

const YES_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
] as const;

/** The consulates State lists, by name, stored as the post page's address segment (useConsularPosts). */
function PostSelect({ id, value, onChange, className, describedBy, autoFocus }: { id: string; value: string; onChange: (v: string) => void; className: string; describedBy: string; autoFocus: boolean }) {
  const { posts, failed } = useConsularPosts();
  const kept = value && !posts?.some((p) => p.slug === value) ? value : null;
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={className} aria-describedby={describedBy} autoFocus={autoFocus} aria-busy={posts === null && !failed}>
      <option value="">{failed ? "The list couldn't be read just now" : posts === null ? "Loading the consulates" : "Choose one"}</option>
      {kept ? <option value={kept}>{postNameFromSlug(kept)}</option> : null}
      {(posts ?? []).map((p) => (
        <option key={p.slug} value={p.slug}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

/** The input a field takes: a date, a number, or one of its choices. Setup's questions use it too (WaitingSetup). */
export function FieldInput({
  f,
  id,
  value,
  onChange,
  describedBy,
  large = false,
  placeholder,
  autoFocus = false,
}: {
  f: Pick<MyCaseField, "kind"> & { field?: string };
  id: string;
  value: string;
  onChange: (v: string) => void;
  describedBy: string;
  large?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const openRoads = useOpenRoads();
  const cls = cn(CONTROL, large && "h-14 text-lg");
  if (f.kind === "date") return <input id={id} type="date" value={value} onChange={(e) => onChange(e.target.value)} className={cn(cls, "min-w-0")} aria-describedby={describedBy} autoFocus={autoFocus} />;
  if (f.kind === "days")
    return (
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cls}
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={3}
        autoFocus={autoFocus}
        aria-describedby={describedBy}
      />
    );
  if (f.kind === "money")
    return <input id={id} value={value} onChange={(e) => onChange(e.target.value)} className={cls} inputMode="decimal" maxLength={16} placeholder="95,000" autoComplete="off" autoFocus={autoFocus} data-private aria-describedby={describedBy} />;
  if (f.kind === "text")
    return (
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cls}
        placeholder={placeholder}
        autoFocus={autoFocus}
        maxLength={200}
        data-private
        aria-describedby={describedBy}
      />
    );
  if (f.kind === "office")
    return (
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={cls} aria-describedby={describedBy} autoFocus={autoFocus}>
        <option value="">Choose one</option>
        {FIELD_OFFICES.map((o) => (
          <option key={o.code} value={o.code}>
            {officePlace(o)}
          </option>
        ))}
      </select>
    );
  if (f.kind === "post") return <PostSelect id={id} value={value} onChange={onChange} className={cls} describedBy={describedBy} autoFocus={autoFocus} />;
  if (f.kind === "choice" || f.kind === "yesno" || f.kind === "basis") {
    const choices = f.kind === "yesno" ? YES_NO : f.kind === "basis" ? withOpenRoads(BASIS_CHOICES, openRoads, (b) => b.value) : MY_CASE_CHOICES[f.field ?? ""] ?? [];
    return (
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={cls} aria-describedby={describedBy} autoFocus={autoFocus}>
        <option value="">Choose one</option>
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    );
  }
  if (f.kind === "number")
    return (
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(cls, "font-mono placeholder:text-muted-foreground")}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={64}
        data-private
        aria-describedby={describedBy}
      />
    );
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={cls} aria-describedby={describedBy} autoFocus={autoFocus}>
      <option value="">Choose one</option>
      {f.kind === "category"
        ? EB_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {EB_CATEGORY_LABELS[c]}
            </option>
          ))
        : f.kind === "path"
          ? GREEN_CARD_PATHS.map((p) => (
              <option key={p} value={p}>
                {GREEN_CARD_PATH_LABELS[p]}
              </option>
            ))
          : COUNTRY_OPTIONS.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
    </select>
  );
}

/** A field opened in place: its input, Save, Cancel and, when set, Remove. */
const tileId = (field: string) => `my-case-${field}`;

/** Back to the tile a field was opened from, once its editor is gone. */
function refocus(field: string) {
  requestAnimationFrame(() => document.getElementById(tileId(field))?.focus());
}

export function FieldEditor({ caseId, f, onDone: close }: { caseId: Id<"cases">; f: MyCaseField; onDone: () => void }) {
  const onDone = () => {
    close();
    refocus(f.field);
  };
  const save = useSaveField(caseId);
  const inputId = useId();
  const noteId = useId();
  const [draft, setDraft] = useState(f.value ?? "");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const run = async (next: string | null) => {
    setBusy(true);
    setNote(null);
    const { error } = await save(f, next);
    setBusy(false);
    if (error) setNote(error);
    else onDone();
  };
  return (
    <form
      className="col-span-full border-2 border-foreground bg-card p-4"
      onKeyDown={(e) => {
        if (e.key === "Escape") onDone();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        void run(draft);
      }}
    >
      <label htmlFor={inputId} className="block text-sm font-semibold">
        <KeepWhole>{f.label}</KeepWhole>
      </label>{" "}
      <div className="mt-1">
        <FieldInput f={f} id={inputId} value={draft} onChange={setDraft} describedBy={noteId} autoFocus />
      </div>{" "}
      <p id={noteId} role="status" className={cn("text-sm font-semibold text-data-warn-ink", note ? "mt-2" : "sr-only")}>
        {note ?? ""}
      </p>{" "}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" loading={busy} className="min-h-11">
          Save
        </Button>{" "}
        <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={onDone} disabled={busy}>
          Cancel
        </Button>{" "}
        {f.value && f.kind !== "yesno" && f.kind !== "basis" ? (
          <Button type="button" variant="ghost" size="sm" className="ml-auto min-h-11 text-data-bad-ink" onClick={() => void run(null)} disabled={busy}>
            Remove
          </Button>
        ) : null}
      </div>
    </form>
  );
}

const SKIP_KEY = (caseId: string) => `pt-myroad-skip-${caseId}`;

/** The questions this person skipped on this case, kept in this browser so they don't come back each visit. */
function useSkips(caseId: string): [ReadonlySet<string>, (field: string) => void] {
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SKIP_KEY(caseId));
      const list: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(list)) setSkip(new Set(list.filter((x): x is string => typeof x === "string")));
    } catch {
      /* nothing kept: every question can be asked */
    }
  }, [caseId]);
  const add = (field: string) =>
    setSkip((prev) => {
      const next = new Set(prev).add(field);
      try {
        window.localStorage.setItem(SKIP_KEY(caseId), JSON.stringify([...next]));
      } catch {
        /* kept for this visit only */
      }
      return next;
    });
  return [skip, add];
}

/**
 * A person's own case, as their road, edited where it's read (cases.update, never the case manager's form): one
 * question at the top for the most useful thing missing, the three facts that place them in line, then each step with
 * its numbers and dates, theirs lit. A number added here starts its alert. Under the road, the case can be shared
 * read-only with someone the person chooses (ShareYourCaseCard).
 */
export function MyCaseDetails({
  caseId,
  caseData,
  answer = null,
  after = null,
  editing = 0,
}: {
  caseId: Id<"cases">;
  caseData: Record<string, unknown>;
  /** How often Edit was pressed (useEditJump): every step then shows its dates, ready to change. */
  editing?: number;
  /** When the step the person is at is likely decided (the case page's estimate): after the one question, before the facts. */
  answer?: ReactNode;
  /** What the case page draws under the road: the estimate after DOL, the household. */
  after?: ReactNode;
}): ReactNode {
  const [skip, addSkip] = useSkips(String(caseId));
  // The visa bulletin read for the case's line: the visa step is ticked only once its priority date is current on this
  // month's chart (src/lib/visaAvailability.ts), never before the bulletin is read.
  const withVisa = useVisaCurrent([caseData]);
  const roadData = withVisa(caseData);
  // The I-485's Supplement J receipt shows on the I-485 step once a case may keep one (convex/lib/i485jReceipts.ts),
  // and the country of citizenship beside the country of birth once a case may keep it (convex/lib/citizenship.ts).
  const citizenship = useCitizenshipOpen();
  // The day premium processing started on an O-1 or an OPT work permit, once a case may keep it (convex/lib/premiumForms.ts),
  // and the days a STEM OPT student's reports went to the school, the same way (convex/lib/stemReports.ts).
  const road = myCaseRoad(roadData, { skip, i485j: useI485jReceiptsOpen(), citizenship, premium: usePremiumFormsOpen(), stemReports: useStemReportsOpen(), outcomes: useCaseOutcomesOpen(), refusal: useVisaRefusalOpen(), relative: useAsyleeRelativeOpen(), details: useStepDetailsOpen(), wage: useOfferedWageOpen() });
  const roadHeading = useEditJump(editing);
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (field: string) => setOpen((o) => (o === field ? null : field));
  const nowStep = road.steps.find((s) => s.state === "now") ?? null;
  // Whether each pending USCIS step can be asked about yet, from USCIS's posted cutoff: on the step it belongs to.
  const inquiries = useCaseInquiries(caseData);
  // The one step that carries the question about the inquiry email: the first whose day to ask is still ahead.
  const waiting = inquiries.find(waitsToAsk);
  const askStep = waiting ? MY_ROAD_STEP[waiting.step] : null;
  // The updates saved from the person's own USCIS account, each under the receipt on this case that holds it.
  const accountUpdates = useAccountUpdates();
  const saved = savedForCase(caseData, accountUpdates.receipts);
  // Every deadline still ahead on the road (an RFE's answer, the I-140's filing, a denied PERM's review), the home's
  // own "To do now" rule, first on the page.
  const today = easternDay();
  const deadlines = roadDeadlines(caseData, today);
  // When the step they're at is likely decided: the cases list's and the timeline's own estimate. The DOL card above
  // the road draws the PERM's and the wage request's, so the step box draws every other step's.
  const estimate = useRoadWindow(roadData);
  const window = estimate && estimate.step !== "perm" && estimate.step !== "pwd" && estimate.from < estimate.to ? estimate : null;
  const current = road.steps.findIndex((x) => x.state === "now" || x.state === "stopped");
  // Several steps can be under way at once: the one the road is at (stepAt) is where the case is, the others are in progress.
  const at = stepAt(road.steps.map((x) => ({ id: x.key, state: x.state })))?.id ?? null;
  // A date just saved that clears a step is said at once, and only once: the home reads the same record by case id.
  const roadView = caseRoadView(roadData as never);
  const journey = roadView.map((s) => s.name);
  // Drawn once a step has a filing day: before that there's no span to draw.
  const hasSpans = extractStepSpans(roadData as CaseWithDates, today).length > 0;
  const { milestone, close } = useMilestone(caseData.isSample === true ? null : String(caseId), roadView);
  // Until a kind is picked the road has no steps of its own to show: only the question, and on the person's road the box
  // that starts it from a number (myRoad.add puts it on that road, never necessarily on a second case).
  if (road.ask?.kind === "goal") {
    return (
      <div className="space-y-8">
        <GoalAsk caseId={caseId} onSkip={() => addSkip("goal")} />{" "}
        {caseData.ownRoad === true ? <AddToMyRoad /> : null}
      </div>
    );
  }
  return (
    <>
      <section aria-labelledby="your-details-title" id="your-details" className="scroll-mt-24 space-y-8">
        <h2 id="your-details-title" className="sr-only">
          Your case, step by step
        </h2>{" "}
        {milestone ? <MilestoneCard m={milestone} onClose={close} headingAs="h3" /> : null}{" "}
        {deadlines.length > 0 ? (
          <div className="object object-todo p-5 sm:p-6">
            <h3 className="font-heading text-lg font-bold">To do now</h3>{" "}
            <ul className="mt-2 space-y-1">
              {deadlines.map((d) => (
                <li key={`${d.what}-${d.due}`} className="text-base font-semibold">
                  <KeepWhole>{deadlineLine(d, today)}</KeepWhole>
                </li>
              ))}
            </ul>
          </div>
        ) : null}{" "}
        {road.ask ? (
          <AskCard key={road.ask.field} caseId={caseId} ask={road.ask as MyRoadAsk & { kind: MyCaseField["kind"] }} filled={road.filled} total={road.total} about={aboutHeading(caseData)} journey={journey} onSkip={addSkip} />
        ) : (
          <CaughtUp nowStep={nowStep} filled={road.filled} total={road.total} />
        )}{" "}
        {answer}{" "}
        <div>
          <h3 ref={roadHeading} tabIndex={-1} className="scroll-mt-4 font-heading text-xl font-bold">
            Your road
          </h3>{" "}
          {editing > 0 ? <p className="mt-1 text-base">Press any date or number to change it. One with a plus is still to add.</p> : null}{" "}
          <ol className="mt-4" aria-label="Your case, step by step">
            {road.steps.map((s, i) => (
              <RoadStep
                key={s.key}
                caseId={caseId}
                caseData={roadData}
                editing={editing}
                // The line's card shows while the person waits on it, and once it's current until the next step starts.
                lineCard={s.key === "line" && (s.state === "now" || (s.state === "done" && roadData.visaCurrent === true && road.steps[i + 1]?.state === "now"))}
                step={s}
                rfeForm={stepRfeForm(s, road.steps)}
                last={i === road.steps.length - 1}
                open={open}
                asked={road.ask?.field ?? null}
                current={i === current}
                beside={s.state === "now" && s.key !== at}
                onToggle={toggle}
                onClose={() => setOpen(null)}
                checks={(caseData.receiptChecks ?? {}) as ReceiptChecks}
                inquiries={inquiries.filter((q) => MY_ROAD_STEP[q.step] === s.key)}
                asksInquiry={caseData.isSample !== true && askStep === s.key}
                saved={saved}
                // The sample's numbers are never the person's: nothing is offered to add to them.
                doors={caseData.isSample === true ? null : accountUpdates.doors}
                window={s.state === "now" && window && WINDOW_STEP[window.step] === s.key ? window : null}
                today={today}
              />
            ))}
          </ol>
        </div>{" "}
        {hasSpans ? (
          <div>
            <h3 className="font-heading text-xl font-bold">Your timeline</h3>{" "}
            <InlineCaseTimeline caseData={roadData as CaseWithDates} className="mt-4" />
          </div>
        ) : null}{" "}
        {/* Optional, and only on a PERM's road: the case page's own questions, never setup's. */}
        {caseData.isSample !== true && road.steps.some((s) => s.key === "pwd") ? <JobLevelCard caseId={caseId} caseData={caseData} skip={skip} onSkip={addSkip} /> : null}{" "}
        {/* What the road reads from the person: after the road itself, which is what they came for. */}
        <div>
          <h3 className="font-heading text-xl font-bold">{aboutHeading(caseData)}</h3>{" "}
          <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 [&>*]:min-w-0">
            {road.about.map((f) => (
              <li key={f.field} className={cn(open === f.field && "sm:col-span-3")}>
                {open === f.field ? <FieldEditor caseId={caseId} f={f} onDone={() => setOpen(null)} /> : <AboutPill f={f} onOpen={() => toggle(f.field)} />}
              </li>
            ))}
          </ul>{" "}
          {/* Beside the countries it's read from: a case abroad whose country the travel proclamation lists. Closed
              until the Privacy Policy names that use of the country of birth (TRAVEL_CAUTION_OPEN). */}
          <SwitchedTravelBanNote caseData={caseData} citizenship={citizenship} />{" "}
          <SwitchedPausedCountNote caseData={caseData} />
        </div>{" "}
        <YourDocuments caseId={caseId} caseData={caseData} open={open} onToggle={toggle} onClose={() => setOpen(null)} />{" "}
        <YourI539 caseId={caseId} caseData={caseData} today={today} open={open} onToggle={toggle} onClose={() => setOpen(null)} />{" "}
      </section>
      <ShareYourCaseCard caseId={caseId} caseData={caseData} />
      {caseData.isSample === true ? null : <CaseTimelineShare caseData={caseData as unknown as CaseForTimeline} own caseId={caseId} />}{" "}
      {after}
    </>
  );
}

/** How long until a document ends, counted in Eastern days: "72 days left", "Ends today", "Ended 3 days ago". */
export function daysLeftWords(day: string, today: string = easternDay()): string {
  const n = daysBetween(today, day);
  if (n === 0) return "Ends today";
  if (n > 0) return `${n.toLocaleString("en-US")} ${n === 1 ? "day" : "days"} left`;
  return `Ended ${(-n).toLocaleString("en-US")} ${n === -1 ? "day" : "days"} ago`;
}

/** The days the person's own passport, I-94 and visa stamp end, in the words the page asks them by. Never a number. */
const YOUR_DOCUMENTS: readonly { field: PersonalDocDateField; label: string }[] = [
  { field: "passportExpirationDate", label: "Your passport ends" },
  { field: "i94ExpirationDate", label: "Your I-94 ends" },
  { field: "visaStampExpirationDate", label: "Your visa stamp ends" },
];

/**
 * "Your documents": the day each of the three ends, optional and folded, each saved by the case's own update and
 * reminded like a work permit card's expiry (convex/lib/perm/deadlines/personalDocDeadlines.ts). Shown only while the
 * switch is on (PERSONAL_DOC_DATES_OPEN); open from the start once one is kept.
 */
function YourDocuments({
  caseId,
  caseData,
  open,
  onToggle,
  onClose,
}: {
  caseId: Id<"cases">;
  caseData: Record<string, unknown>;
  open: string | null;
  onToggle: (field: string) => void;
  onClose: () => void;
}): ReactNode {
  const docsOpen = usePersonalDocDatesOpen();
  if (!docsOpen) return null;
  const fields: MyCaseField[] = YOUR_DOCUMENTS.map(({ field, label }) => {
    const value = caseData[field];
    return { field, label, kind: "date", value: typeof value === "string" && value ? value : null };
  });
  const kept = fields.some((f) => f.value) || fields.some((f) => f.field === open);
  return (
    <details className="group" open={kept || undefined} data-fold="your-documents">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <CaretDownIcon aria-hidden="true" weight="bold" className="size-5 shrink-0 group-open:rotate-180 transition-transform duration-200 motion-reduce:transition-none" />
        <span className="font-heading text-xl font-bold">Your documents</span>
      </summary>{" "}
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        <KeepWhole>{"Optional. Add the day each one ends and we'll remind you before it does. We never ask for a passport or I-94 number."}</KeepWhole>
      </p>{" "}
      <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 [&>*]:min-w-0">
        {fields.map((f) => (
          <li key={f.field} className={cn(open === f.field && "sm:col-span-3")}>
            {open === f.field ? <FieldEditor caseId={caseId} f={f} onDone={onClose} /> : <Tile f={f} onOpen={() => onToggle(f.field)} />}
            {open !== f.field && f.value ? <p className="mt-1 text-sm text-muted-foreground">{daysLeftWords(f.value)}</p> : null}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The I-539's facts as they come up: what the person files, then what USCIS asks and decides once it's in. */
const I539_FILING: readonly I539Field[] = [I539_RECEIPT_FIELD, "i539FilingDate"];
const I539_AFTER: readonly I539Field[] = ["i539BiometricsDate", "i539RfeDate", "i539RfeDueDate", "i539RfeAnsweredDate", "i539ApprovalDate", "i539DenialDate"];

/**
 * "Your I-539": the person's own application to extend their stay or change status, optional and folded, whatever the
 * case is for (convex/lib/i539.ts). Shown only while its switch is on, never to a permanent resident or on a
 * K-1 case, whose holder can't extend or change status (8 CFR 214.1(c)(3), 248.2(a)); open from the start
 * once anything is kept. An answer USCIS asked for is listed and reminded like any other.
 */
function YourI539({
  caseId,
  caseData,
  today,
  open,
  onToggle,
  onClose,
}: {
  caseId: Id<"cases">;
  caseData: Record<string, unknown>;
  today: string;
  open: string | null;
  onToggle: (field: string) => void;
  onClose: () => void;
}): ReactNode {
  const i539Open = useI539Open();
  const facts = caseData as I539Facts & { i94ExpirationDate?: string | null };
  const filed = i539Filed(facts);
  const decided = i539Decided(facts);
  // An H-4 status case's own road is its I-539.
  if (!i539Open || isH4StatusOnly(caseData) || !holdsI539(caseData) || (!filed && (isPermanentResident(caseData) || caseData.caseBasis === "k1"))) return null;
  const fields: MyCaseField[] = [...I539_FILING, ...I539_AFTER]
    // Nothing past the filing is asked before it, and a decided one asks only what it already holds.
    .filter((f) => !!facts[f] || f === open || I539_FILING.includes(f) || (filed && !decided))
    .map((field) => ({ field, label: I539_LABELS[field], kind: field === I539_RECEIPT_FIELD ? "number" : "date", value: facts[field] || null }));
  const i94Ends = facts.i94ExpirationDate;
  const check = ((caseData.receiptChecks ?? {}) as ReceiptChecks)[I539_RECEIPT_FIELD];
  return (
    <details className="group" open={filed || fields.some((f) => f.field === open) || undefined} data-fold="your-i539">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <CaretDownIcon aria-hidden="true" weight="bold" className="size-5 shrink-0 group-open:rotate-180 transition-transform duration-200 motion-reduce:transition-none" />
        <span className="font-heading text-xl font-bold">
          <KeepWhole>Your I-539</KeepWhole>
        </span>
      </summary>{" "}
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        <KeepWhole>
          {filed
            ? `If USCIS asks for evidence, type the due date printed on its notice. On an I-539 it gives ${I539_RFE_DAYS} days, plus ${I539_RFE_MAIL_DAYS} when the notice is mailed in the US.`
            : "Optional. The I-539 is the form to extend your stay or change your status."}
        </KeepWhole>
      </p>{" "}
      {!filed && i94Ends && i94Ends >= today ? (
        <p className="mt-2 max-w-2xl text-base font-semibold">
          <KeepWhole>{`Your I-94 ends ${longDate(i94Ends) ?? i94Ends}. An I-539 has to be filed before your status ends.`}</KeepWhole>
        </p>
      ) : null}{" "}
      <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 [&>*]:min-w-0">
        {fields.map((f) => (
          <li key={f.field} className={cn(open === f.field && "sm:col-span-3")}>
            {open === f.field ? <FieldEditor caseId={caseId} f={f} onDone={onClose} /> : <Tile f={f} onOpen={() => onToggle(f.field)} mono={f.kind === "number"} />}
          </li>
        ))}
      </ul>
      <FilingDeniedNote caseData={caseData} of="i539" className="mt-3" />{" "}
      {check && check.receipt === facts.i539ReceiptNumber ? <ReceiptRecord caseId={caseId} field={I539_RECEIPT_FIELD} check={check} /> : null}
    </details>
  );
}

const ABOUT_ICON = { category: BriefcaseIcon, country: GlobeHemisphereWestIcon, path: SignpostIcon } as const;

function AboutPill({ f, onOpen }: { f: MyCaseField; onOpen: () => void }) {
  const Icon = ABOUT_ICON[f.kind as keyof typeof ABOUT_ICON] ?? SignpostIcon;
  const full = shown(f);
  const value = f.kind === "category" && full ? (f.value === "EB-2-NIW" ? "EB-2 NIW" : full.split(",")[0]) : full;
  return (
    <button
      type="button"
      id={tileId(f.field)}
      onClick={onOpen}
      title={full ?? undefined}
      className={cn(
        "flex min-h-16 w-full items-center gap-3 border-2 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        value ? "border-input bg-card hover:border-foreground" : "border-dashed border-input bg-card hover:border-foreground",
      )}
    >
      <span className={cn("flex size-10 shrink-0 items-center justify-center bg-tint", value ? "text-foreground" : "text-muted-foreground")}>
        <Icon className="size-5" weight="bold" aria-hidden="true" />
      </span>{" "}
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-muted-foreground">
          <span className="sr-only">{value ? "Change " : "Add "}</span>
          {f.label}
        </span>{" "}
        {/* An empty tile's visible "Add" repeats the hidden one, so a screen reader hears "Add Citizen of" once. */}
        <span className={cn("block truncate font-semibold", !value && "text-muted-foreground")} aria-hidden={value ? undefined : true}>
          {value ?? "Add"}
        </span>
      </span>{" "}
      {value ? (
        <PencilSimpleIcon className="size-4 shrink-0 text-muted-foreground" weight="bold" aria-hidden="true" />
      ) : (
        <PlusIcon className="size-4 shrink-0" weight="bold" aria-hidden="true" />
      )}
    </button>
  );
}

/** The question card: the step it belongs to, how much is in, the question in large type and its one input. */
function AskCard({
  caseId,
  ask,
  filled,
  total,
  journey,
  onSkip,
  about = "About you",
}: {
  caseId: Id<"cases">;
  ask: MyRoadAsk & { kind: MyCaseField["kind"] };
  filled: number;
  total: number;
  /** "About you", or about the spouse or child whose case this is. */
  about?: string;
  /** The road's step names as Your journey and Your cases count them (caseRoadView), so "Step 4 of 7" reads the same. */
  journey: readonly string[];
  onSkip: (field: string) => void;
}) {
  const save = useSaveField(caseId);
  const inputId = useId();
  const noteId = useId();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // A step this page names shortly ("I-485") is the same step the journey names in full ("I-485 or consulate").
  const at = ask.step ? journey.findIndex((n) => n === ask.step || n.startsWith(`${ask.step} `)) : -1;
  const notYet = ask.kind === "number" && /receipt/i.test(ask.question) && ask.step !== "I-485";
  return (
    <form
      className="object object-mine p-5 sm:p-7"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setNote(null);
        const { error, alerted } = await save({ field: ask.field, kind: ask.kind, value: null }, draft);
        setBusy(false);
        if (error) setNote(error);
        else {
          setDraft("");
          toast.success(alerted ? "Saved. We'll email you when it moves." : "Saved.");
        }
      }}
    >
      <p className="text-sm font-semibold text-muted-foreground">
        {at >= 0 ? `Step ${at + 1} of ${journey.length}: ${ask.step}` : `${about}, ${filled} of ${total} added`}
      </p>{" "}
      <label htmlFor={inputId} className="mt-3 block font-heading text-2xl font-bold leading-tight sm:text-3xl">
        <KeepWhole>{ask.question}</KeepWhole>
      </label>{" "}
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        <KeepWhole>{ask.help}</KeepWhole>
      </p>{" "}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="sm:w-80">
          <FieldInput f={ask} id={inputId} value={draft} onChange={setDraft} describedBy={noteId} large placeholder={ask.kind === "number" ? (/receipt/i.test(ask.question) ? EXAMPLE_RECEIPT : ask.field === "pwdCaseNumber" ? "P-100-26152-966538" : "G-100-26059-671463") : undefined} />
        </div>{" "}
        <Button type="submit" size="lg" loading={busy} className="sm:w-auto">
          Save
        </Button>{" "}
        <button type="button" onClick={() => onSkip(ask.field)} className="link inline-flex min-h-11 items-center text-base">
          {notYet ? "Not filed yet" : "Skip for now"}
        </button>
      </div>{" "}
      <p id={noteId} role="status" className={cn("text-sm font-semibold text-data-warn-ink", note ? "mt-3" : "sr-only")}>
        {note ?? ""}
      </p>
    </form>
  );
}

/** The first question on an empty road of one's own: what the case is for, so its steps are the right ones. */
function GoalAsk({ caseId, onSkip }: { caseId: Id<"cases">; onSkip: () => void }) {
  const setGoal = useMutation(api.myRoad.setGoal);
  const goals = withOpenRoads(GOAL_CHOICES, useOpenRoads(), (c) => c.goal);
  const router = useRouter();
  const headingId = useId();
  const [busy, setBusy] = useState<Goal | null>(null);
  const [note, setNote] = useState<string | null>(null);
  return (
    <div role="group" aria-labelledby={headingId} className="object object-mine p-5 sm:p-7">
      <p id={headingId} className="font-heading text-2xl font-bold leading-tight sm:text-3xl">
        What is this case for?
      </p>{" "}
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        <KeepWhole>{"It sets your road's steps. Not every case has a wage request or PERM."}</KeepWhole>
      </p>{" "}
      <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        {goals.map((choice) => (
          <li key={choice.goal}>
            <button
              type="button"
              disabled={busy !== null}
              aria-busy={busy === choice.goal}
              onClick={async () => {
                setBusy(choice.goal);
                setNote(null);
                try {
                  const r = await setGoal({ goal: choice.goal, caseId });
                  if (!r.ok) setNote(r.message);
                  // The person's H-1B is its own case, made when its first number is added on the home.
                  else if (choice.goal === "h1b") pushWithProgress(router, "/cases/new");
                } catch (e) {
                  setNote(plainError(e, "That didn't save just now. Try again in a minute."));
                } finally {
                  setBusy(null);
                }
              }}
              className="flex min-h-14 w-full items-center border-2 border-foreground bg-card px-4 py-3 text-left font-semibold transition-colors hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60"
            >
              <KeepWhole>{busy === choice.goal ? "Saving" : choice.label}</KeepWhole>
            </button>
          </li>
        ))}
      </ul>{" "}
      <button type="button" onClick={onSkip} className="link mt-3 inline-flex min-h-11 items-center text-base">
        Skip for now
      </button>{" "}
      <p role="status" className={cn("text-sm font-semibold text-data-warn-ink", note ? "mt-3" : "sr-only")}>
        {note ?? ""}
      </p>
    </div>
  );
}

/**
 * What comes next on a TPS, DACA, naturalization, O-1, OPT or I-751 road's step, by its key: the receipt alerts watch its
 * own form and the work permit; nothing is emailed for its filing (no receipt yet), its renewal (the case page and the
 * Monday email say the window), the oath (its notice comes from USCIS), the visa (the consulate's), the O-1 period (the
 * case page and the Monday email say when an extension is due), or the OPT card, job and period (the case page, the
 * home and the Monday email count its days).
 */
const OWN_ROAD_NEXT: Partial<Record<MyRoadStep["key"], string | null>> = {
  tpsFiled: null,
  tpsBiometrics: "We'll email you when USCIS moves your I-821.",
  tpsWorkPermit: "We'll email you when USCIS moves your work permit.",
  tpsDecision: "We'll email you when USCIS moves your I-821.",
  tpsReregistration: null,
  dacaFiled: null,
  dacaBiometrics: "We'll email you when USCIS moves your I-821D.",
  dacaWorkPermit: "We'll email you when USCIS moves your work permit.",
  dacaDecision: "We'll email you when USCIS moves your I-821D.",
  dacaRenewal: null,
  n400Filed: null,
  n400Biometrics: "We'll email you when USCIS moves your N-400.",
  n400Interview: "We'll email you when USCIS moves your N-400.",
  n400Decision: "We'll email you when USCIS moves your N-400.",
  n400Oath: null,
  o1Filed: null,
  o1Decision: "We'll email you when USCIS moves your I-129.",
  o1Visa: null,
  o1Period: null,
  optFiled: null,
  optDecision: "We'll email you when USCIS moves your I-765.",
  optCard: null,
  optJob: null,
  optPeriod: null,
  h4StayFiled: null,
  h4StayDecision: "We'll email you when USCIS moves the I-539.",
  h4Filed: null,
  h4Decision: "We'll email you when USCIS moves your I-765.",
  h4Card: null,
  h4Renewal: null,
  k1Filed: null,
  k1Decision: "We'll email you when USCIS moves your I-129F.",
  k1Nvc: null,
  k1Visa: null,
  k1Entry: null,
  k1Wedding: null,
  k1GreenCard: "We'll email you when USCIS moves your I-485.",
  i751Filed: null,
  i751Biometrics: "We'll email you when USCIS moves your I-751.",
  i751Interview: "We'll email you when USCIS moves your I-751.",
  i751Decision: "We'll email you when USCIS moves your I-751.",
};

function CaughtUp({ nowStep, filled, total }: { nowStep: MyRoadStep | null; filled: number; total: number }) {
  // Nothing to say, say nothing: once every question is answered, the card says only what comes next (the email when
  // the step moves), and with nothing coming it isn't shown.
  const next =
    nowStep && nowStep.key !== "card" && nowStep.key !== "undecided"
      ? nowStep.key === "asylum"
        ? nowStep.dates.some((d) => d.field === "asylumDecisionDate" && d.value)
          ? "We'll remind you before each court hearing you add."
          : nowStep.dates.some((d) => d.field === "asylumInterviewDate" && d.value && d.value < easternDay())
            ? null
            : "We'll remind you before your interview."
        : nowStep.key in OWN_ROAD_NEXT
          ? (OWN_ROAD_NEXT[nowStep.key] ?? null)
          : `We'll email you when your ${nowStep.title} moves.`
      : null;
  if (!next) return null;
  return (
    <div className="grid grid-cols-[2.25rem_1fr] items-start gap-x-4 [&>*]:min-w-0 gap-y-3 bg-tint p-5 sm:grid-cols-[2.25rem_1fr_auto] sm:items-center sm:p-6">
      <CheckCircleIcon className="size-9 shrink-0 text-primary-text" weight="fill" aria-hidden="true" />{" "}
      <p className="min-w-0 font-heading text-xl font-bold">
        <KeepWhole>{next}</KeepWhole>
      </p>{" "}
      <div className="col-start-2 sm:col-start-3">
        <Progress filled={filled} total={total} />
      </div>
    </div>
  );
}

function Progress({ filled, total }: { filled: number; total: number }) {
  const share = total > 0 ? filled / total : 0;
  const words = `${filled} of ${total} added`;
  return <ProgressStrip label="Details added" share={share} done={share} words={words} valueText={words} className="w-40" />;
}

const STATE_CHIP: Record<MyRoadStep["state"], { words: string; cls: string }> = {
  done: { words: "Done", cls: "bg-tint text-foreground" },
  now: { words: "You're here", cls: "bg-foreground text-background" },
  ahead: { words: "Ahead", cls: "border-2 border-input text-muted-foreground" },
  stopped: { words: "Denied", cls: "bg-data-bad text-black" },
};

/** The form each step's own request for evidence is on; the I-485 step's work permit and travel document are in folds. */
const STEP_RFE: Partial<Record<MyRoadStep["key"], StepRfeForm>> = {
  adjustment: "I-485",
  tpsWorkPermit: "I-765",
  dacaWorkPermit: "I-765",
  optDecision: "I-765",
  h4Decision: "I-765",
  k1Decision: "I-129F",
  k1GreenCard: "I-485",
  o1Decision: "I-129",
};
/**
 * That form for one step: the petition's is the I-140's entry, and a family case's is the I-130's (rfeForms.ts). An
 * N-400's, I-751's, I-821's or I-821D's sits on whichever of its waiting steps the road is at.
 */
function stepRfeForm(step: MyRoadStep, steps: readonly MyRoadStep[]): StepRfeForm | undefined {
  const waiting = waitingStepRfe(step.key, steps);
  if (waiting) return waiting;
  if (step.key === "petition") return step.dates.some((d) => d.field === "i140FilingDate") ? "I-140" : step.dates.some((d) => d.field === "i130FilingDate") ? "I-130" : undefined;
  return STEP_RFE[step.key];
}
const FOLD_RFE: Partial<Record<string, StepRfeForm>> = { ead: "I-765", ap: "I-131", relative: "I-730" };

/** One step of the road: its node on the rail, then its numbers and its dates, each opened in place. */
function RoadStep({
  caseId,
  caseData,
  step,
  rfeForm,
  last,
  open,
  asked,
  current,
  beside,
  onToggle,
  onClose,
  checks,
  inquiries = [],
  asksInquiry = false,
  lineCard = false,
  saved = {},
  doors = null,
  window = null,
  today,
  editing = 0,
}: {
  /** How often Edit was pressed: each press opens the step's dates. */
  editing?: number;
  /** The step's likely window while the person is at it, drawn against today (src/components/data/WindowBar.tsx). */
  window?: RoadWindow | null;
  today: string;
  /** What was saved from the person's own USCIS account, by the receipt field on this case that holds each. */
  saved?: SavedByField;
  /** The ways in open to add them; null where nothing is offered. */
  doors?: UpdateDoors | null;
  caseId: Id<"cases">;
  /** The whole case, for the line step's bulletin card. */
  caseData?: Record<string, unknown>;
  /** The visa step shows the bulletin card: the person's line, both charts and what they mean for the case. */
  lineCard?: boolean;
  checks: ReceiptChecks;
  step: MyRoadStep;
  /** The form a request for evidence on this step is on (stepRfeForm). */
  rfeForm?: StepRfeForm;
  last: boolean;
  current: boolean;
  /** Under way beside the step the road is at. */
  beside?: boolean;
  open: string | null;
  asked: string | null;
  onToggle: (field: string) => void;
  onClose: () => void;
  /** Whether this step's USCIS forms can be asked about yet (src/lib/caseInquiry.ts). */
  inquiries?: readonly StepInquiry[];
  asksInquiry?: boolean;
}) {
  const chip = STATE_CHIP[step.state];
  const [expanded, setExpanded] = useState(editing > 0);
  const [pressed, setPressed] = useState(editing);
  if (pressed !== editing) {
    setPressed(editing);
    setExpanded(true);
  }
  const panelId = useId();
  // Fields folded under their own heading (road.ts `folds`): kept out of the step's main tiles.
  const folded = new Set((step.folds ?? []).flatMap((f) => f.fields));
  const numbers = step.numbers.filter((n) => n.field !== asked && !folded.has(n.field));
  // The day that closes the step: a family road's petition is the I-130, closed by its approval (road.ts's own rule).
  const endField = step.key === "petition" && step.dates.some((d) => d.field === "i130ApprovalDate") ? "i130ApprovalDate" : END[step.key];
  // A denied step doesn't offer its approval to fill in: its denial is the day that closed it.
  const stopped = step.state === "stopped";
  const dates = step.dates.filter((d) => d.field !== asked && !folded.has(d.field) && !(stopped && d.field === endField && !d.value));
  const closing = step.dates.find((d) => d.field === endField);
  // A finished wage request still says how long it's good for, while the PERM isn't filed (road.ts): on the step's own
  // line, since a finished step's dates are folded.
  const validUntil = step.dates.find((d) => d.field === "pwdExpirationDate");
  // The step's own box, opened: where the person is, or where a denial stopped the road.
  const shown = step.state === "now" || stopped;
  // Each receipt saved on the step, with the updates saved from the person's own USCIS account for it.
  const receipts = step.numbers.flatMap((n) =>
    RECEIPT_FIELDS.has(n.field) && n.value ? [{ field: n.field, thing: receiptThing(n.label), lines: saved[n.field as CaseReceiptField]?.lines ?? [], its: saved[n.field as CaseReceiptField] }] : [],
  );
  // A receipt the person still waits on takes the updates their USCIS account shows, the first time or newer ones since.
  const offer = !!doors && (doors.extension || doors.paste) && step.state === "now" && receipts.length > 0;
  const nvc = numbers.find((n) => n.field === "nvcCaseNumber")?.value ?? null;
  const tiles = (
    <>
      {numbers.length > 0 ? (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 [&>*]:min-w-0">
          {numbers.map((n) =>
            open === n.field ? <FieldEditor key={n.field} caseId={caseId} f={n} onDone={onClose} /> : <Tile key={n.field} f={n} onOpen={() => onToggle(n.field)} mono />,
          )}
        </div>
      ) : null}{" "}
      {nvc ? <CaseNumberPost number={nvc} className="mt-2 text-base" /> : null}{" "}
      {dates.length > 0 ? (
        // Two to a row only where a date fits on one line ("Apr 14, 2026" broke after its comma on a phone).
        <div className="mt-3 grid grid-cols-1 gap-2 min-[440px]:grid-cols-2 sm:grid-cols-3 [&>*]:min-w-0">
          {dates.map((d) =>
            open === d.field ? (
              <FieldEditor key={d.field} caseId={caseId} f={d} onDone={onClose} />
            ) : (
              <Tile key={d.field} f={d} onOpen={() => onToggle(d.field)} short waiting={step.state === "now" && d.field === endField} />
            ),
          )}
        </div>
      ) : null}{" "}
      {(step.folds ?? []).map((fold) => {
        const fields = [...step.numbers, ...step.dates].filter((f) => fold.fields.includes(f.field) && f.field !== asked);
        if (fields.length === 0) return null;
        // Open when it holds anything, or its editor is open: a saved fact is never hidden behind a fold.
        const form = FOLD_RFE[fold.key];
        const opened = fields.some((f) => f.value) || fields.some((f) => f.field === open) || (!!form && !!stepRfeOf(caseData?.rfeEntries, form));
        return (
          <details key={fold.key} open={opened} className="group mt-3 border-2 border-border">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-base font-semibold [&::-webkit-details-marker]:hidden">
              <CaretDownIcon className="size-4 group-open:rotate-180 transition-transform duration-200 motion-reduce:transition-none" weight="bold" aria-hidden="true" />{" "}
              <KeepWhole>{fold.title}</KeepWhole>
            </summary>
            <div className="grid grid-cols-1 gap-2 p-3 pt-0 min-[440px]:grid-cols-2 [&>*]:min-w-0">
              {fields.map((f) =>
                open === f.field ? (
                  <FieldEditor key={f.field} caseId={caseId} f={f} onDone={onClose} />
                ) : (
                  <Tile key={f.field} f={f} onOpen={() => onToggle(f.field)} short={f.kind === "date"} mono={f.kind === "number"} />
                ),
              )}
            </div>{" "}
            {form && caseData ? (
              <div className="px-3 pb-3 [&>*]:mt-0">
                <StepRfe caseId={caseId} caseData={caseData} form={form} />
              </div>
            ) : null}{" "}
            {fold.key === "relative" && caseData ? <FilingDeniedNote caseData={caseData} className="m-3 mt-0" /> : null}{" "}
            {fold.key === "ead" && caseData ? <FilingDeniedNote caseData={caseData} of="ead" className="m-3 mt-0" /> : null}{" "}
            {fold.key === "ap" && caseData ? <FilingDeniedNote caseData={caseData} of="ap" className="m-3 mt-0" /> : null}
          </details>
        );
      })}
    </>
  );
  return (
    <li className="relative grid grid-cols-[2.75rem_1fr] gap-4 pb-6 [&>*]:min-w-0 last:pb-0" aria-current={current ? "step" : undefined}>
      {!last ? <span aria-hidden="true" className={cn("absolute bottom-0 left-[20px] top-11 w-[3px]", step.state === "done" ? "bg-foreground" : "bg-foreground/20")} /> : null}{" "}
      <span
        aria-hidden="true"
        className={cn(
          "relative z-[1] flex size-11 items-center justify-center border-2 border-foreground",
          step.state === "done" && "bg-foreground text-background",
          step.state === "now" && "bg-primary text-primary-foreground shadow-hard-sm",
          stopped && "bg-data-bad text-black",
          step.state === "ahead" && "bg-card",
        )}
      >
        {step.state === "done" ? <CheckIcon className="size-5" weight="bold" /> : null}
        {step.state === "now" ? <span className="size-3 bg-foreground" /> : null}
        {stopped ? <XIcon className="size-5" weight="bold" /> : null}
      </span>{" "}
      <div className={cn("min-w-0", step.state === "now" ? "object object-mine p-4 sm:p-5" : stopped ? "object p-4 sm:p-5" : "pt-2")}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h4 className={cn("font-heading text-xl font-bold", step.state === "ahead" && "text-muted-foreground")}>
            <KeepWhole>{step.title}</KeepWhole>
          </h4>{" "}
          <span className={cn("px-2 py-0.5 text-sm font-semibold", chip.cls)}>{beside ? "In progress" : chip.words}</span>{" "}
          {step.state === "done" && closing?.value ? (
            <span className="text-sm text-muted-foreground">
              <KeepWhole>{`${closing.label} `}</KeepWhole>
              <span className="font-mono">{shortDate(closing.value) ?? closing.value}</span>
            </span>
          ) : null}{" "}
          {step.state === "done" && validUntil?.value ? (
            <span className="text-sm text-muted-foreground">
              {`${validUntil.label} `}
              <span className="font-mono">{shortDate(validUntil.value) ?? validUntil.value}</span>
            </span>
          ) : null}{" "}
          {!shown && (numbers.length > 0 || dates.length > 0) ? (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={panelId}
              onClick={() => setExpanded((x) => !x)}
              className={buttonVariants({ variant: "outline", size: "sm", className: "ml-auto" })}
            >
              {step.state === "done" ? <PencilSimpleIcon weight="bold" aria-hidden="true" /> : <PlusIcon weight="bold" aria-hidden="true" />}
              {step.state === "done" ? "See or change" : "Already started? Add it"}
              <CaretDownIcon className={cn("size-4 transition-transform duration-200 motion-reduce:transition-none", expanded && "rotate-180")} weight="bold" aria-hidden="true" />
            </button>
          ) : null}
        </div>{" "}
        {window ? (
          <WindowBar
            w={{ started: step.dates.find((d) => /FilingDate$/.test(d.field) && d.value)?.value ?? null, from: window.from, to: window.to, likely: null }}
            today={today}
            className="mt-4 max-w-xl"
          />
        ) : null}{" "}
        {lineCard && caseData ? (
          // Where the person is in line: their category and country, their priority date and where it came from, both
          // charts against it, the chart USCIS takes I-485s by this month, and the alert (the attorney side's own card).
          <div className="mt-3">
            <BulletinLineCard caseData={caseData as unknown as CaseDetailData} where="under About you" />{" "}
            <Link href={casePlaceHref(caseData as unknown as CaseDetailData)} className="link mt-2 inline-flex min-h-11 items-center gap-1 font-semibold">
              How many people are ahead of you <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
            </Link>
          </div>
        ) : null}{" "}
        {shown || expanded ? (
          <div id={panelId}>
            {tiles}{" "}
            {rfeForm && caseData ? <StepRfe caseId={caseId} caseData={caseData} form={rfeForm} /> : null}
          </div>
        ) : null}{" "}
        {step.numbers.map((n) =>
          RECEIPT_FIELDS.has(n.field) && n.value && checks[n.field as CaseReceiptField]?.receipt === n.value ? (
            <ReceiptRecord key={n.field} caseId={caseId} field={n.field as CaseReceiptField} check={checks[n.field as CaseReceiptField]!} />
          ) : null,
        )}{" "}
        {receipts.map((r) => (r.its ? <SavedEstimate key={`estimate-${r.field}`} thing={r.thing} saved={r.its} today={today} /> : null))}{" "}
        {receipts.map((r) => (r.lines.length > 0 ? <AccountUpdateList key={`updates-${r.field}`} thing={r.thing} lines={r.lines} readAt={r.its?.readAt} place={`${caseId}:${r.field}`} /> : null))}{" "}
        {offer && doors ? <AddAccountUpdates doors={doors} none={receipts.every((r) => r.lines.length === 0)} /> : null}{" "}
        {step.key === "pwd" && caseData ? <WagesBeside caseData={caseData} className="mt-3" /> : null}{" "}
        <StepExtra step={step} caseData={caseData} />{" "}
        {step.key === "asylum" && step.numbers.some((n) => n.field === "i589ReceiptNumber" && n.value) ? <AsylumReceiptAlert caseId={caseId} className="mt-3" /> : null}{" "}
        <StepInquiryLines inquiries={inquiries} asks={asksInquiry} className="mt-3" />
      </div>
    </li>
  );
}

/** The questions a request for evidence asks, one at a time, in the order of src/lib/myCase/stepRfe.ts. */
const RFE_ASKS: Record<StepRfeQuestion, { tile: string; question: string; help: string; optional?: true }> = {
  receivedDate: { tile: "Came", question: "What day did the request come?", help: "The date on the notice from USCIS." },
  responseDueDate: { tile: "Answer due", question: "When is your answer due?", help: "Type the due date printed on the notice." },
  responseSubmittedDate: {
    tile: "Answered",
    question: "What day did you send your answer?",
    help: "Leave it empty if you haven't answered yet.",
    optional: true,
  },
};
const PETITION_ASKS: Partial<Record<StepRfeQuestion, { question: string; help?: string }>> = {
  responseDueDate: { question: "When is the answer due?" },
  responseSubmittedDate: { question: "What day was the answer sent?", help: "Leave it empty if it hasn't been answered yet." },
};

/** What USCIS sent, as the step asks it, heads it and names it in a question. */
const SENT: Record<StepSent, { choice: string; head: string; word: string }> = {
  rfe: { choice: "A request for evidence", head: "Request for evidence", word: "request" },
  deny: { choice: "A notice of intent to deny", head: "Notice of intent to deny", word: "notice" },
  revoke: { choice: "A notice of intent to revoke", head: "Notice of intent to revoke", word: "notice" },
};

/**
 * A request for evidence on the petition, the I-485, the work permit or the travel document (src/lib/myCase/stepRfe.ts), saved
 * through the case's own update as an entry naming the form. Once the form is filed and undecided, "USCIS asked for
 * more evidence" adds one, a question at a
 * time: the day it came, the due date printed on the notice, and the day answered, which is optional. Once it's there,
 * each day is a tile that opens its own question, and the request can be removed. While a notice of intent to deny or
 * revoke can be kept (stepSentChoices), the first question is which one came, asked only when more than one can have.
 */
function StepRfe({ caseId, caseData, form }: { caseId: Id<"cases">; caseData: Record<string, unknown>; form: StepRfeForm }) {
  const update = useMutation(api.cases.update);
  const entry = stepRfeOf(caseData.rfeEntries, form);
  const pending = stepRfePending(form, caseData);
  const choices = stepSentChoices(form, caseData);
  // One step can hold three forms' requests, so each one's tiles and button carry its form.
  const RFE_TILE = (q: StepRfeQuestion) => `stepRfe-${form}-${q}`;
  const RFE_ADD = `stepRfe-${form}-add`;
  const inputId = useId();
  const helpId = useId();
  const noteId = useId();
  const headId = useId();
  // Nothing open; "new", the three questions in turn; or one question of the saved request.
  const [open, setOpen] = useState<"new" | StepRfeQuestion | null>(null);
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<StepSent | null>(null);
  const [draft, setDraft] = useState<StepRfeDraft>({ receivedDate: "", responseDueDate: "", responseSubmittedDate: null });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  // An O-1 case that keeps a request as two days of its own shows those instead (road.ts), until they're cleared.
  if (!stepRfeOffered(form) || (!entry && ((!pending && choices.length === 0) || (form === "I-129" && caseData.o1RfeIssuedDate)))) return null;

  const question: StepRfeQuestion = open === "new" ? STEP_RFE_QUESTIONS[at]! : open ?? "receivedDate";
  // The employer or its lawyer usually answers a petition's request, so its questions don't say "you".
  const sent: StepSent = open === "new" ? (picked ?? choices[0] ?? "rfe") : (entry?.notice ?? "rfe");
  const asked = { ...RFE_ASKS[question], ...(form === "I-140" ? PETITION_ASKS[question] : {}) };
  const ask = { ...asked, question: asked.question.replace("the request", `the ${SENT[sent].word}`) };
  // Which one came is asked first, and only when more than one can have.
  const asksWhich = open === "new" && picked === null && choices.length > 1;
  const askedBefore = choices.length > 1 ? 1 : 0;
  const finish = (focus: string) => {
    setOpen(null);
    setNote(null);
    refocus(focus);
  };
  const begin = (which: "new" | StepRfeQuestion) => {
    setDraft(
      which === "new" || !entry
        ? { receivedDate: "", responseDueDate: "", responseSubmittedDate: null }
        : { receivedDate: entry.receivedDate, responseDueDate: entry.responseDueDate, responseSubmittedDate: entry.responseSubmittedDate ?? null },
    );
    setAt(0);
    setPicked(null);
    setNote(null);
    setRemoving(false);
    setOpen(which);
  };
  const write = async (rfeEntries: ReturnType<typeof removingStepRfe>, focus: string, done: string) => {
    setBusy(true);
    try {
      await update({ id: caseId, rfeEntries });
      toast.success(done);
      finish(focus);
      return true;
    } catch (e) {
      setNote(plainError(e, "That couldn't be saved just now. Try again in a minute."));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const submit = async () => {
    const problems = stepRfeProblems(form, draft, stepRfeFiledOn(form, caseData), easternDay(), sent);
    // Asking in turn: a question moves on once nothing is wrong with it or the ones before it.
    const upTo = open === "new" ? at : STEP_RFE_QUESTIONS.length - 1;
    const problem = problems.find((p) => STEP_RFE_QUESTIONS.indexOf(p.question) <= upTo);
    if (problem) {
      if (open === "new") setAt(STEP_RFE_QUESTIONS.indexOf(problem.question));
      setNote(problem.message);
      return;
    }
    if (open === "new" && at < STEP_RFE_QUESTIONS.length - 1) {
      setAt(at + 1);
      setNote(null);
      return;
    }
    const id = open === "new" ? null : (entry?.id ?? null);
    await write(savingStepRfe(caseData.rfeEntries, form, id, draft, undefined, sent), tileId(RFE_TILE(question)), "Saved.");
  };
  const value = draft[question] ?? "";

  // The one way in: with nothing recorded it stands alone, with no heading over an empty section, and once the last one
  // is answered it follows it.
  const adds = (
    <button
      type="button"
      id={tileId(RFE_ADD)}
      onClick={() => begin("new")}
      className="mt-4 flex min-h-11 w-full items-center gap-2 border-2 border-dashed border-input px-3 py-2 text-left text-base font-semibold transition-colors hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <PlusIcon className="size-4 shrink-0" weight="bold" aria-hidden="true" />{" "}
      {choices[0] === "revoke" ? "USCIS sent a notice about this approval" : choices.length > 1 ? "USCIS sent a request or a notice" : "USCIS asked for more evidence"}
    </button>
  );
  if (!entry && !open) return adds;

  return (
    <div role="group" aria-labelledby={headId} className="mt-4">
      <h5 id={headId} className="font-heading text-lg font-bold">
        {asksWhich ? "From USCIS" : SENT[sent].head}
      </h5>{" "}
      {asksWhich ? (
        <div
          className="mt-2 border-2 border-foreground bg-card p-4"
          onKeyDown={(e) => {
            if (e.key === "Escape") finish(tileId(RFE_ADD));
          }}
        >
          <p className="text-sm font-semibold text-muted-foreground">{`Question 1 of ${STEP_RFE_QUESTIONS.length + 1}`}</p>{" "}
          <p id={helpId} className="mt-1 text-lg font-semibold">
            What did USCIS send?
          </p>{" "}
          <div role="group" aria-labelledby={helpId} className="mt-2 flex flex-wrap gap-2">
            {choices.map((s, i) => (
              <Button key={s} type="button" variant="outline" className="min-h-11" autoFocus={i === 0} onClick={() => setPicked(s)}>
                {SENT[s].choice}
              </Button>
            ))}{" "}
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => finish(tileId(RFE_ADD))}>
              Cancel
            </Button>
          </div>
        </div>
      ) : open ? (
        <form
          className="mt-2 border-2 border-foreground bg-card p-4"
          onKeyDown={(e) => {
            if (e.key === "Escape") finish(entry && open !== "new" ? tileId(RFE_TILE(question)) : tileId(RFE_ADD));
          }}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {open === "new" ? <p className="text-sm font-semibold text-muted-foreground">{`Question ${at + 1 + askedBefore} of ${STEP_RFE_QUESTIONS.length + askedBefore}`}</p> : null}{" "}
          <label htmlFor={inputId} className="mt-1 block text-lg font-semibold">
            {ask.question}
            {ask.optional ? <span className="font-normal text-muted-foreground"> (optional)</span> : null}
          </label>{" "}
          <p id={helpId} className="mt-1 text-base text-muted-foreground">
            {ask.help}
          </p>{" "}
          <div className="mt-2 sm:w-72">
            <input
              key={question}
              id={inputId}
              type="date"
              value={value}
              onChange={(e) => setDraft((d) => ({ ...d, [question]: question === "responseSubmittedDate" ? e.target.value || null : e.target.value }))}
              className={cn(CONTROL, "min-w-0")}
              aria-describedby={`${helpId} ${noteId}`}
              aria-required={!ask.optional}
              autoFocus
            />
          </div>{" "}
          <p id={noteId} role="status" className={cn("text-sm font-semibold text-data-warn-ink", note ? "mt-2" : "sr-only")}>
            {note ? <KeepWhole>{note}</KeepWhole> : ""}
          </p>{" "}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" loading={busy} className="min-h-11">
              {open === "new" && at < STEP_RFE_QUESTIONS.length - 1 ? "Next" : "Save"}
            </Button>{" "}
            {open === "new" && at > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11"
                disabled={busy}
                onClick={() => {
                  setAt(at - 1);
                  setNote(null);
                }}
              >
                Back
              </Button>
            ) : null}{" "}
            <Button type="button" variant="ghost" size="sm" className="min-h-11" disabled={busy} onClick={() => finish(entry && open !== "new" ? tileId(RFE_TILE(question)) : tileId(RFE_ADD))}>
              Cancel
            </Button>
          </div>
        </form>
      ) : entry ? (
        <>
          <div className="mt-2 grid grid-cols-1 gap-2 min-[440px]:grid-cols-2 sm:grid-cols-3 [&>*]:min-w-0">
            {STEP_RFE_QUESTIONS.map((q) => (
              <Tile key={q} f={{ field: RFE_TILE(q), label: RFE_ASKS[q].tile, kind: "date", value: entry[q] ?? null }} onOpen={() => begin(q)} short />
            ))}
          </div>{" "}
          {removing ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <p className="w-full text-base font-semibold">{`Remove this ${SENT[sent].head.toLowerCase()}?`}</p>{" "}
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="min-h-11"
                loading={busy}
                onClick={async () => {
                  if (await write(removingStepRfe(caseData.rfeEntries, form, entry.id), tileId(RFE_ADD), "Removed.")) setRemoving(false);
                }}
              >
                Remove
              </Button>{" "}
              <Button type="button" variant="ghost" size="sm" className="min-h-11" disabled={busy} onClick={() => setRemoving(false)}>
                Keep it
              </Button>
            </div>
          ) : (
            <button type="button" onClick={() => setRemoving(true)} className="mt-2 inline-flex min-h-11 items-center text-base font-semibold text-data-bad-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {`Remove this ${SENT[sent].word}`}
            </button>
          )}{" "}
          <p role="status" className={cn("text-sm font-semibold text-data-warn-ink", note ? "mt-2" : "sr-only")}>
            {note ? <KeepWhole>{note}</KeepWhole> : ""}
          </p>
          {/* Another, once this one is answered, only while notices can be kept: the older flow holds one a form. */}
          {LATER_DECISIONS_OPEN && choices.length > 0 ? adds : null}
        </>
      ) : null}
    </div>
  );
}

/**
 * How to add a receipt's updates from the person's own USCIS account, by the ways open: a paste on the account reader
 * saved to the case, or the Chrome extension's reading. Both keep only what the Privacy Policy already names.
 */
function AddAccountUpdates({ doors, none }: { doors: UpdateDoors; none: boolean }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-5">
      {doors.paste ? (
        <AccountPasteButton from="case" className="text-base font-semibold">
          {none ? "Add the updates from your USCIS account" : "Add newer updates"}
        </AccountPasteButton>
      ) : null}{" "}
      {none && doors.extension && CHROME_STORE_URL ? (
        <Link href="/extension" className="link inline-flex min-h-11 items-center text-base">
          Let our Chrome extension read them
        </Link>
      ) : null}
    </div>
  );
}

/**
 * What USCIS's own record says about a receipt on this step (convex/lib/receiptReconcile.ts): the form it's filed
 * under, the day USCIS received it and its status, with what the check moved or corrected and a way to keep yours.
 */
function ReceiptRecord({ caseId, field, check }: { caseId: Id<"cases">; field: CaseReceiptField; check: ReceiptCheck }) {
  const keep = useMutation(api.receiptChecks.keepMine);
  const [busy, setBusy] = useState(false);
  const run = async (what: "form" | "date") => {
    setBusy(true);
    try {
      const r = await keep({ caseId, field, what });
      if (r.ok) toast.success(r.message);
      else toast.error(r.message);
    } catch {
      toast.error("That couldn't be saved just now. Try again in a minute.");
    } finally {
      setBusy(false);
    }
  };
  const changed = check.changed?.[0];
  const differs = check.differs?.[0];
  const warn = !!check.wrongForm || !!differs;
  const facts = [
    check.form ? `Form ${check.form}` : null,
    check.receivedOn ? `received ${longDate(check.receivedOn) ?? check.receivedOn}` : null,
    check.status ?? null,
  ].filter(Boolean);
  return (
    <div className={cn("mt-3 border-2 p-3 text-base", warn ? "border-data-warn-ink bg-data-warn/10" : "border-border bg-tint")}>
      <p className="font-semibold">
        <KeepWhole>{`USCIS's record: ${facts.join(", ")}`}</KeepWhole>
      </p>{" "}
      {filingRejected(check.status) ? (
        <p className="mt-1">
          <KeepWhole>
            {"USCIS sent this filing back, so it counts as never filed and has no place in line. Fix what the rejection notice names and send it again. Then put the new receipt number and filing day here in place of these."}
          </KeepWhole>
        </p>
      ) : null}{" "}
      {check.movedFrom ? (
        <p className="mt-1">
          <KeepWhole>{`It was on your ${check.movedFrom} step. USCIS files it under Form ${check.form}, so it's here now.`}</KeepWhole>{" "}
          <Button variant="outline" size="sm" className="mt-2 min-h-11" disabled={busy} onClick={() => void run("form")}>
            <KeepWhole>{`Put it back on the ${check.movedFrom}`}</KeepWhole>
          </Button>
        </p>
      ) : null}{" "}
      {check.wrongForm ? (
        <p className="mt-1">
          <KeepWhole>{`USCIS files this receipt under Form ${check.wrongForm}, not this step's form. Check the number against your receipt notice.`}</KeepWhole>{" "}
          <Button variant="outline" size="sm" className="mt-2 min-h-11" disabled={busy} onClick={() => void run("form")}>
            {"The number's right, keep it"}
          </Button>
        </p>
      ) : null}{" "}
      {changed ? (
        <p className="mt-1">
          <KeepWhole>{`Your date said ${longDate(changed.from) ?? changed.from}. USCIS's record gives ${longDate(changed.to) ?? changed.to}, so that's what it says now.`}</KeepWhole>{" "}
          <Button variant="outline" size="sm" className="mt-2 min-h-11" disabled={busy} onClick={() => void run("date")}>
            Keep my date
          </Button>
        </p>
      ) : null}{" "}
      {differs ? (
        <p className="mt-1">
          <KeepWhole>{`This date says ${longDate(differs.typed) ?? differs.typed}, and USCIS's record gives ${check.receivedOn ? longDate(check.receivedOn) ?? check.receivedOn : "another day"}.`}</KeepWhole>{" "}
          <Button variant="outline" size="sm" className="mt-2 min-h-11" disabled={busy} onClick={() => void run("date")}>
            Keep this date
          </Button>
        </p>
      ) : null}
    </div>
  );
}

/**
 * What a step adds, and on a TPS, DACA or OPT case's first step the immigration court it's before. An OPT case isn't
 * asked about a court: its card shows once the case form holds one.
 */
function StepExtra({ step, caseData }: { step: MyRoadStep; caseData?: Record<string, unknown> }) {
  const basis = COURT_CARD_STEPS[step.key];
  const [editingCourt, setEditingCourt] = useState(false);
  const relativeOpen = useAsyleeRelativeOpen();
  const relative = useSavedFactUse("relativeWindow");
  const asksRelative =
    step.key === "asylum" && relativeOpen && relative.ask && !!caseData && holdsAsyleeRelative(caseData) && !asyleeRelativeFiled(caseData) && asyleeRelativeWindow(caseData) !== null;
  return (
    <>
      <StepFacts step={step} caseData={caseData} />{" "}
      {step.key === "asylum" && caseData ? <AnnualFeeNote caseData={caseData} today={easternDay()} className="mt-3 text-base leading-relaxed" /> : null}{" "}
      {step.key === "asylum" && caseData ? <AsyleeRelativeNote caseData={caseData} today={easternDay()} open={relativeOpen && relative.on} className="mt-3 text-base leading-relaxed" /> : null}{" "}
      {asksRelative ? <SavedFactAsk uses={["relativeWindow"]} className="mt-3" /> : null}{" "}
      {basis && caseData ? (
        <div className="mt-3 empty:hidden">
          <OwnCourt caseData={caseData} ask={basis !== "opt"} editing={editingCourt} onEditing={setEditingCourt} />
        </div>
      ) : null}
    </>
  );
}

/** The decision steps of the person's own filings that a denial stops (convex/lib/perm/calculators/deniedFiling.ts). */
const DENIED_FILING_STEPS: ReadonlySet<string> = new Set(["n400Decision", "i751Decision", "o1Decision", "k1Decision", "tpsDecision", "dacaDecision", "optDecision", "h4Decision"]);

/**
 * What a step's own facts add: the asylum work permit clock from the I-589's filing day (src/lib/asylumClock.ts, the
 * same rule as /tools/asylum-clock) while it's undecided, or in court from how each hearing ended (asylumCourtClock.ts),
 * and the field office's page once one is picked.
 */
function StepFacts({ step, caseData }: { step: MyRoadStep; caseData?: Record<string, unknown> }) {
  const premium = usePremiumFormsOpen();
  const courtClockOpen = useAsylumCourtClockOpen();
  const [editingCourt, setEditingCourt] = useState(false);
  const valueOf = (field: string) => [...step.numbers, ...step.dates].find((f) => f.field === field)?.value ?? null;
  if (step.key === "asylum") {
    const court = caseData ? <OwnCourt caseData={caseData} ask editing={editingCourt} onEditing={setEditingCourt} /> : null;
    // In court, the count is made from how each hearing ended, never from the filing day alone.
    const courtClock = courtClockOpen && caseData ? savedCourtClock(caseData, easternDay()) : null;
    if (courtClock) {
      return (
        <>
          <AsylumCourtClockNote clock={courtClock} onAddCodes={() => setEditingCourt(true)} className="mt-3" />{" "}
          <SavedFactAsk uses={["roadDays"]} className="mt-3" />{" "}
          {court ? <div className="mt-3">{court}</div> : null}
        </>
      );
    }
    const filed = valueOf("i589FilingDate");
    // Once the work permit is filed, the day it can be filed has nothing left to say.
    const applied = ["eadReceiptNumber", "eadFilingDate", "eadApprovalDate"].some(valueOf);
    // Referred to a judge, the claim is still undecided and its clock still counts.
    const clock = filed && !applied && asylumStanding({ asylumDecisionDate: valueOf("asylumDecisionDate"), ...caseData }) === "open" ? asylumClock({ filedOn: filed, today: easternDay() }) : null;
    const feeAtUscis = caseData ? annualFeeBy(caseData) === "uscis" : false;
    if (!clock || clock.error || !clock.applyOn) {
      return (
        <>
          {feeAtUscis ? <SavedFactAsk uses={["asylumFee"]} className="mt-3" /> : null}{" "}
          {court ? <div className="mt-3">{court}</div> : null}
        </>
      );
    }
    return (
      <>
      <p className="mt-3 text-base leading-relaxed">
        <KeepWhole>
          {clock.canApplyNow
            ? "You can apply for your work permit now, on Form I-765 under (c)(8)."
            : `You can apply for your work permit from ${longDate(clock.applyOn) ?? clock.applyOn}, if nothing stops the clock.`}
        </KeepWhole>{" "}
        <Link href="/tools/asylum-clock" className="link inline-flex min-h-11 items-center gap-1 font-semibold">
          How the clock counts <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
        </Link>
      </p>{" "}
      <SavedFactAsk uses={feeAtUscis ? ["roadDays", "asylumFee"] : ["roadDays"]} className="mt-3" />{" "}
      {court ? <div className="mt-3">{court}</div> : null}
      </>
    );
  }
  // The consulate step while it's under way: when the consulate is likely to schedule the interview, from State's own
  // scheduling table (the card the case manager sees too).
  if (step.key === "consulate" && step.state === "now" && caseData) {
    return (
      <div className="mt-3 space-y-3">
        {/* A consulate State says isn't holding immigrant visa interviews: where its cases go, and NVC's transfer form. */}
        <PostStatusNote slug={typeof caseData.consularPost === "string" ? caseData.consularPost : null} forCase />
        <ConsularInterviewEstimateCard caseData={caseData as never} />
        <PlaceStepsForCase caseData={caseData} />
      </div>
    );
  }
  if (step.key === "consulate" && caseData && typeof caseData.consularPost === "string") {
    return <PostStatusNote slug={caseData.consularPost} forCase className="mt-3" />;
  }
  // A TPS or DACA road's denied work permit: its own way on, while the main decision goes on.
  if ((step.key === "tpsWorkPermit" || step.key === "dacaWorkPermit") && caseData && laterDenialOn("eadDenialDate", caseData)) {
    return <FilingDeniedNote caseData={caseData} of="ead" className="mt-3" />;
  }
  // A denial comes first: a denied step has no clock or posted time left to show.
  if (step.state === "stopped" && caseData) {
    if (step.key === "petition") return <PetitionDeniedNote caseData={caseData} className="mt-3" />;
    if (step.key === "k1GreenCard") return <I485DeniedNote caseData={caseData} className="mt-3" />;
    if (step.key === "h4StayDecision") return <FilingDeniedNote caseData={caseData} of="i539" className="mt-3" />;
    if (DENIED_FILING_STEPS.has(step.key)) return <FilingDeniedNote caseData={caseData} className="mt-3" />;
  }
  // An I-140 marked premium: its clock from the case's own dates (the one rule, convex/lib/perm casePremium).
  if (step.key === "petition" && caseData && i140PremiumCounts(caseData)) {
    return <PremiumNote caseData={caseData} className="mt-3" />;
  }
  // A TPS road's last step: the country's designation and its re-registration window, from the Federal Register.
  if (step.key === "tpsReregistration" && caseData) return <TpsDesignationNote caseData={caseData} className="mt-3" />;
  // A DACA road's last step: the renewal window USCIS recommends, from the end date on the approval notice.
  if (step.key === "dacaRenewal" && caseData) return <DacaRenewalNote caseData={caseData} className="mt-3" />;
  // A first DACA request waiting on its decision: USCIS's own sentence on first requests (it posts no time for them).
  if (step.key === "dacaDecision" && caseData && caseData.dacaRequestType === "initial") return <DacaInitialNote caseData={caseData} className="mt-3" />;
  // A naturalization road's first step until it's filed: the first day to file, by the public calculator's rule.
  if (step.key === "n400Filed" && step.state === "now" && caseData) return <N400EligibilityNote caseData={caseData} className="mt-3" />;
  // An H-4 road's renewal: when it can be filed, and what the card allows until then.
  if (step.key === "h4Renewal" && step.state !== "ahead" && caseData) return <H4RenewalNote caseData={caseData} className="mt-3" />;
  // A K-1 road's wedding step: the day to marry by, by the public calculator's rule.
  if (step.key === "k1Wedding" && step.state === "now" && caseData) return <K1MarryNote caseData={caseData} className="mt-3" />;
  // An I-751 road's first step until it's filed: the 90 days to file, by the public calculator's rule.
  if (step.key === "i751Filed" && step.state === "now" && caseData) return <I751WindowNote caseData={caseData} className="mt-3" />;
  // An O-1 road's decision while a request for evidence waits for its answer: every clock waits with it.
  if (step.key === "o1Decision" && step.state === "now" && caseData && o1RfeWaiting(caseData)) return <O1RfeNote caseData={caseData} className="mt-3" />;
  // The premium clock of an O-1's petition or an OPT work permit, by the same rule, in place of the posted time.
  if ((step.key === "o1Decision" || step.key === "optDecision") && step.state !== "ahead" && caseData && premiumWords(caseData, easternDay(), premium)) {
    return <PremiumNote caseData={caseData} startOpen={premium} className="mt-3" />;
  }
  // An O-1 road's period: where it stands, when an extension is due, and the road on to a green card (EB-1A).
  if (step.key === "o1Period" && step.state !== "ahead" && caseData) return <O1PeriodNote caseData={caseData} className="mt-3" />;
  // An OPT road's period: the unemployment days used and left, the day it ends, a STEM extension's reports, the cap-gap.
  if (step.key === "optPeriod" && step.state !== "ahead" && caseData) return <OptPeriodNote caseData={caseData} className="mt-3" />;
  // A TPS or DACA road's pending work permit and decision, or the naturalization step the person is at: USCIS's posted
  // time, from the step's own filing.
  if ((OWN_ROAD_ESTIMATED_STEPS as ReadonlySet<string>).has(step.key) && step.state === "now" && caseData) {
    return <RoadStepEstimate caseData={caseData} step={step.key as CaseRoadStepId} className="mt-3" />;
  }
  // An approved I-485 waiting for its card (never a consulate's visa): how long the card took for the people who shared dates.
  // An EB-5's card has conditions, so its I-829 comes next, whether the card has arrived or not.
  if (step.key === "card" && caseData) {
    return (
      <>
        {step.state === "now" && caseData.i485ApprovalDate ? <CardMailNote caseData={caseData} className="mt-3" /> : null}{" "}
        {step.state === "now" && !caseData.i485ApprovalDate ? <AfterVisaNote caseData={caseData} className="mt-3" /> : null}{" "}
        <InvestorConditionsNote caseData={caseData} className="mt-3" />
      </>
    );
  }
  // How long the employer can ask DOL to look at the wage again.
  if (step.key === "pwd" && caseData) return <PwdReviewNote own caseData={caseData as PwdReviewInput} today={easternDay()} className="mt-3" />;
  // An audited, denied or appealed PERM: what DOL's record shows of that step, as the case manager's page shows it.
  if (step.key === "perm" && step.state !== "done" && caseData) {
    // By the case's dates or DOL's record, as the case manager's page reads it (calculators/denialReview.ts).
    const standing = denialStanding(caseData as DenialReviewInput & DolReviewInput);
    const denial = standing === "over" || standing === "certified" ? null : standing;
    return (
      <div className="mt-3 empty:hidden">
        {denial === "balca-decided" ? <p>{`${BALCA_DECIDED}.`}</p> : null}
        <DolStepNow
          step={denial ?? (openAudit(caseData as never, easternDay()) ? "audit" : null)}
          status={dolStepStatus(caseData)}
          since={denial === "at-balca" ? valueIn(caseData, "eta9089BalcaRequestDate") : denial === "reconsidering" ? valueIn(caseData, "eta9089ReconsiderationDate") : null}
          today={easternDay()}
        />
      </div>
    );
  }
  // An O-1 road's visa step, unless the status is changed inside the US: how long each consulate's interview wait is.
  if (step.key === "o1Visa" && step.state !== "done" && (valueOf("o1StatusPath") ?? "consular") === "consular") {
    return (
      <p className="mt-3 text-base">
        <Link href="/visa-wait-times" className="link inline-flex min-h-11 items-center gap-1 font-semibold">
          Visa interview wait times by consulate <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
        </Link>
      </p>
    );
  }
  // A green card road's pending petition (a family road's I-130, else the I-140): when it's likely decided, by the one
  // rule the home and the timeline read.
  if (step.key === "petition" && step.state === "now" && caseData) {
    return <RoadStepEstimate caseData={caseData} step={caseData.caseBasis === "family" ? "i130" : "i140"} className="mt-3" />;
  }
  // No path picked yet: which one it is stays the person's to say, beside their other facts.
  if (step.key === "undecided" && step.state === "now") {
    return (
      <p className="mt-3 text-base">
        <KeepWhole>{`Pick the path under ${aboutHeading(caseData ?? {})}: an I-485 in the US, or a visa at a consulate.`}</KeepWhole>
      </p>
    );
  }
  if (step.key === "adjustment") {
    const code = valueOf("i485FieldOffice");
    const href = code ? officeHref(code) : null;
    const office = code ? officeByCode(code) : undefined;
    const pending = step.state === "now" && caseData;
    const denied = Boolean(caseData?.i485DenialDate) && !caseData?.i485ApprovalDate;
    // USCIS posts one office's time for family-based I-485s alone, so only a family case is offered the follow of it.
    const follow = pending && caseData.caseBasis === "family" && code && followableOffice(code) ? officeRow("I-485") : undefined;
    if (!pending && !denied && (!href || !office)) return null;
    return (
      <div className="mt-3 space-y-2">
        {denied && caseData ? <I485DeniedNote caseData={caseData} /> : null}{" "}
        {pending ? <RoadStepEstimate caseData={caseData} step="i485" /> : null}{" "}
        {pending ? (
          <details className="group/fold border-2 border-border">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 text-base font-semibold gap-1.5">
              Where this comes from: USCIS, our count and people&apos;s reports
              {" "}
              <FoldCaret />
            </summary>
            <div className="p-3">
              <StepEstimatesCard caseData={caseData as never} />
            </div>
          </details>
        ) : null}{" "}
        {pending ? <PlaceStepsForCase caseData={caseData} /> : null}{" "}
        {href && office ? (
          <p className="text-base">
            <Link href={href} className="link inline-flex min-h-11 items-center gap-1 font-semibold">
              <KeepWhole>{`I-485s at ${office.name}: USCIS's own figures`}</KeepWhole> <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
            </Link>{" "}
            {follow ? (
              <Link href={`${href}${follow.anchor}`} className="link flex min-h-11 w-fit items-center font-semibold">
                {`Email me when USCIS posts a new time for ${office.name}`}
              </Link>
            ) : null}
          </p>
        ) : null}
      </div>
    );
  }
  return null;
}

/** A saved fact as a tile (its label small, its value large), or, missing, a dashed tile that adds it. */
export function Tile({ f, onOpen, mono = false, short = false, waiting = false }: { f: MyCaseField; onOpen: () => void; mono?: boolean; short?: boolean; waiting?: boolean }) {
  const value = f.value ? (short && f.kind === "date" ? shortDate(f.value) ?? f.value : shown(f)) : null;
  return (
    <button
      type="button"
      id={tileId(f.field)}
      onClick={onOpen}
      className={cn(
        "flex min-h-16 w-full flex-col justify-center px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        value ? "bg-tint hover:bg-accent" : waiting ? "bg-tint/60 hover:bg-accent" : "border-2 border-dashed border-input hover:border-foreground",
      )}
    >
      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
        {value || waiting ? null : <PlusIcon className="size-3.5" weight="bold" aria-hidden="true" />}
        <span className="sr-only">{value ? "Change " : "Add "}</span>
        <KeepWhole>{f.label}</KeepWhole>
        {value ? <PencilSimpleIcon className="ml-auto size-3.5 shrink-0" weight="bold" aria-hidden="true" /> : null}
      </span>{" "}
      {value ? (
        <span
          className={cn("block font-bold", f.kind === "number" || f.kind === "date" ? "font-mono" : "font-heading", f.kind === "date" && short && "whitespace-nowrap", mono ? "text-sm" : "text-base")}
          // A number, a wage or a name (a receipt, an employer) is the person's own: the privacy mask blurs it.
          data-private={f.kind === "number" || f.kind === "text" || f.kind === "money" || undefined}
        >
          {value}
        </span>
      ) : null}
      {!value && waiting ? (
        <span className="flex items-center gap-1.5 font-semibold text-data-warn-ink">
          <HourglassMediumIcon className="size-4" weight="bold" aria-hidden="true" /> Waiting
        </span>
      ) : null}
    </button>
  );
}

const valueIn = (c: Record<string, unknown>, field: string): string | null => (typeof c[field] === "string" ? (c[field] as string) : null);

/** "About you", or about the spouse or child whose case this is. */
function aboutHeading(c: { householdRole?: unknown }): string {
  return c.householdRole === "spouse" ? "About your spouse" : c.householdRole === "child" ? "About your child" : "About you";
}

/** The visa count reads the case's country only once the account allows that use (convex/lib/savedFactUses.ts). */
function SwitchedPausedCountNote({ caseData }: { caseData: Record<string, unknown> }) {
  const use = useSavedFactUse("visaCount");
  if (use.on) return <PausedCountNote caseData={caseData} className="mt-3" />;
  // Asked on any case through a consulate with a country saved, so the question itself says nothing about the country.
  const asks = use.ask && greenCardPathOf(caseData as GreenCardFields) === "consular" && !!(caseData.chargeabilityCountry || caseData.countryOfBirth);
  return asks ? <SavedFactAsk uses={["visaCount"]} className="mt-3" /> : null;
}

/** The caution reads the country of citizenship only while a case may keep it (CITIZENSHIP_OPEN). */
function SwitchedTravelBanNote({
  caseData,
  citizenship,
}: {
  caseData: Parameters<typeof TravelBanNote>[0]["caseData"];
  citizenship: boolean;
}) {
  const open = useQuery(api.myRoad.travelCautionOpen, {}) === true;
  if (!open) return null;
  return <TravelBanNote caseData={citizenship ? caseData : { ...caseData, citizenshipCountry: undefined }} className="mt-3" />;
}
