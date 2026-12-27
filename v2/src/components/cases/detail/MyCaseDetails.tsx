"use client";

import { BALCA_DECIDED } from "@convex/lib/perm/calculators/denialReview";
import { laterDenialOn } from "@convex/lib/laterDecisions";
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
import { useUnsavedEdit } from "./UnsavedEdits";
import { holdsI539, I539_LABELS, I539_RECEIPT_FIELD, I539_RFE_DAYS, I539_RFE_MAIL_DAYS, i539Decided, i539Filed, type I539Facts, type I539Field } from "@convex/lib/i539";
import { isPermanentResident } from "@convex/lib/perm/deadlines/personalDocDeadlines";
import type { PersonalDocDateField } from "@convex/lib/personalDocDates";
import { caseRoadView, datedByEstimate, isH4StatusOnly, OWN_ROAD_ESTIMATED_STEPS, roadStepLines, type CaseRoadStepId, stepAt } from "@/lib/caseRoadView";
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
import type { CaseWithDates } from "@/lib/timeline";
import { CaseNumberPost } from "@/components/consular/CaseNumberPost";
import { RoadStepEstimate } from "./RoadStepEstimate";
import { PlaceStepsForCase } from "./PlaceStepsForCase";
import { StepAnswerCard } from "./StepAnswerCard";
import { StepEmail } from "./StepEmail";
import { StepEstimatesCard } from "./StepEstimatesCard";
import { AfterVisaNote } from "./AfterVisaNote";
import { CardMailNote, CardTracking } from "./CardMailNote";
import { StepWordsNote } from "./StepWordsNote";
import { PetitionKindTime } from "./PetitionKindTime";
import { DolStepNow, dolStepStatus } from "./DolStepNow";
import { PermReviewsAsk } from "./PermReviewsAsk";
import { PermStepRows } from "./PermStepRows";
import { PwdReviewNote } from "./PwdReviewNote";
import { ConsularInterviewEstimateCard } from "./ConsularInterviewEstimateCard";
import { VisaStatusCard } from "./VisaStatusCard";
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
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { AddToMyRoad } from "@/components/dashboard/AddToMyRoad";
import { useEditJump } from "@/hooks/useEditJump";
import {
  ArrowRightIcon,
  HourglassMediumIcon,
  CheckIcon,
  PencilSimpleIcon,
  PlusIcon,
  XIcon,
  CaretDownIcon,
} from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { ErrorBoundary } from "@/components/ui/error-boundary";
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
import { numberOf, NUMBER_LOOKS } from "@/lib/flagCaseNumber";
import { tileId, type MyCaseField } from "@/lib/myCase/fields";
import type { LookupEmployer } from "@/lib/api/employerLookup";
import { END, myCaseRoad, stepStarted, type MyRoadAsk, type MyRoadStep } from "@/lib/myCase/road";
import { EB_CATEGORIES, EB_CATEGORY_LABELS, GREEN_CARD_PATH_LABELS, GREEN_CARD_PATHS, i140PremiumCounts } from "@/lib/perm";
import { guidePageOf } from "@/lib/recruitment/guide";
import { cn } from "@/lib/utils";
import { MY_CASE_CHOICES, choiceLabel } from "@/lib/myCase/choices";
import { postNameFromSlug, useConsularPosts } from "@/lib/consular/useConsularPosts";
import { NVC_NUMBER_ASK, isNvcCaseNumber, tidyNvcCaseNumber } from "@convex/lib/nvcNumber";
import { greenCardPathOf } from "@convex/lib/perm/greenCard";
import { daysBetween, easternDay } from "@convex/lib/time";
import { useRoadEstimate } from "@/components/cases/useRoadWindow";
import { WINDOW_STEP } from "@/lib/myCase/windowStep";
import { afterVisa } from "@/lib/afterVisa";
import { awaitsInterview, finishesAbroad } from "@/lib/nvcOwnDay";
import { asylumClock } from "@/lib/asylumClock";
import { AsylumReceiptAlert } from "./AsylumReceiptAlert";
import { AnnualFeeNote } from "./AnnualFeeNote";
import { savedCourtClock } from "@/lib/asylumCourtClock";
import { useAsylumCourtClockOpen } from "@/hooks/useAsylumCourtClockOpen";
import { useCaseOutcomesOpen } from "@/hooks/useCaseOutcomesOpen";
import { useVisaRefusalOpen } from "@/hooks/useVisaRefusalOpen";
import { usePetitionKindOpen } from "@/hooks/usePetitionKindOpen";
import { useAsyleeRelativeOpen } from "@/hooks/useAsyleeRelativeOpen";
import { useSavedFactUse } from "@/hooks/useSavedFactUse";
import { asyleeRelativeFiled, asyleeRelativeWindow, holdsAsyleeRelative } from "@convex/lib/asyleeRelative";
import { useStepDetailsOpen } from "@/hooks/useStepDetailsOpen";
import { AsyleeRelativeNote } from "./AsyleeRelativeNote";
import { annualFeeBy, asylumStanding } from "@convex/lib/caseOutcomes";
import { permitFilingSentence } from "@convex/lib/roadDays";
import { COURT_CARD_STEPS } from "@convex/lib/courtHearings";
import { BASIS_CHOICES } from "@/lib/myCase/choices";
import { followableOffice, officeRow } from "@convex/lib/postedAlerts";
import { isCenter, officeByCode, officeHref, officePlace, USCIS_OFFICES } from "@/lib/uscisOffices";
import { MY_ROAD_STEP, type StepInquiry, waitsToAsk } from "@/lib/caseInquiry";
import { useCaseInquiries } from "@/hooks/useCaseInquiries";
import { StepInquiryLines } from "./StepInquiryLines";
import { WagesBeside } from "./WagesBeside";
import { JobLevelCard } from "./JobLevelCard";
import { RECRUITMENT_GUIDE, RecruitmentGuide } from "./recruitmentGuide/RecruitmentGuide";
import { RecruitmentRows, RecruitmentStepAnswer } from "./recruitmentGuide/RecruitmentRows";
import { useGuideAddress } from "./recruitmentGuide/useGuideAddress";
import { useOfferedWageOpen } from "@/hooks/useOfferedWageOpen";
import { dollars } from "@convex/lib/offeredWage";
import { deadlineLine, roadDeadlines } from "@/lib/greenCard/doNow";
import { CaseTimelineShare } from "@/components/cases/detail/CaseTimelineShare";
import { AsylumTimelineShare } from "@/components/cases/detail/AsylumTimelineShare";
import type { CaseForTimeline } from "@/lib/caseTimelinePrefill";
import { PostStatusNote } from "@/components/consular/PostStatusNote";
import { stepRfeOf, waitingStepRfe, type StepRfeForm } from "@/lib/myCase/stepRfe";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { StepRfe } from "./StepRfe";
import { YourMonths, YourTimeline } from "./YourTimeline";
import { FoldCaret } from "@/components/data/Fold";
import { Fold } from "@/components/ui/fold";

const CONTROL =
  "h-12 w-full min-w-0 border-2 border-input bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

const RECEIPT_FIELDS = new Set<string>(CASE_RECEIPT_FIELDS.map((f) => f.field));

/** A value as typed, checked and tidied for its field; a sentence when it can't be saved. */
export function cleanValue(f: Pick<MyCaseField, "field" | "kind">, raw: string): { ok: true; value: string } | { ok: false; message: string } {
  const typed = raw.trim();
  if (!typed) return { ok: false, message: "Type a value first." };
  if (f.field === "nvcCaseNumber") {
    const tight = tidyNvcCaseNumber(typed);
    return isNvcCaseNumber(tight) ? { ok: true, value: tight } : { ok: false, message: NVC_NUMBER_ASK };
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
  const program = f.field === "pwdCaseNumber" ? "pwd" : "perm";
  const number = numberOf(program, typed);
  return number ? { ok: true, value: number } : { ok: false, message: NUMBER_LOOKS[program] };
}

/** How a saved value reads. */
function shown(f: Pick<MyCaseField, "kind" | "value" | "reads"> & { field?: string }): string | null {
  if (!f.value) return null;
  if (f.reads) return f.reads;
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
      // The older I-140 category follows the category; left behind, it would keep dating the case by one taken off it.
      const older = f.field === "ebCategory" && saved === null ? { i140Category: null } : {};
      await update({ id: caseId, [f.field]: forUpdate(f, saved), ...older } as Parameters<typeof update>[0]);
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

/** Back to the tile a field was opened from, once its editor is gone. */
function refocus(field: string) {
  requestAnimationFrame(() => document.getElementById(tileId(field))?.focus());
}

/** A field opened in place: its input, Save, Cancel and, when set, Remove. */
export function FieldEditor({ caseId, f, onDone: close, inRow = false }: { caseId: Id<"cases">; f: MyCaseField; onDone: () => void; /** Inside a list that already has its box. */ inRow?: boolean }) {
  const onDone = () => {
    close();
    refocus(f.field);
  };
  const save = useSaveField(caseId);
  const inputId = useId();
  const noteId = useId();
  const [draft, setDraft] = useState(f.value ?? "");
  useUnsavedEdit(draft !== (f.value ?? ""));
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
      className={cn("col-span-full bg-card p-4", inRow ? "sm:px-5" : "border-2 border-foreground")}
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
 * A person's own case, as their road, edited where it's read (cases.update, never the case manager's form): when the
 * step they're at should end, then one question for the most useful thing missing, then each step with its numbers and
 * dates, theirs lit, and the facts that place them in line. A number added here starts its alert. Under the road, the case can be shared
 * read-only with someone the person chooses (ShareYourCaseCard).
 */
export function MyCaseDetails({
  caseId,
  caseData,
  answer = null,
  after = null,
  editing = 0,
  employer = null,
}: {
  caseId: Id<"cases">;
  caseData: Record<string, unknown>;
  /** The employer's public page, when its name matches exactly (useEmployerPage), for its layoff notices. */
  employer?: LookupEmployer | null;
  /** How often Edit was pressed (useEditJump): every step then shows its dates, ready to change. */
  editing?: number;
  /** When DOL likely decides the step the person is at (the case page's estimate), first on the page. */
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
  const road = myCaseRoad(roadData, { skip, i485j: useI485jReceiptsOpen(), citizenship, premium: usePremiumFormsOpen(), stemReports: useStemReportsOpen(), outcomes: useCaseOutcomesOpen(), refusal: useVisaRefusalOpen(), kind: usePetitionKindOpen(), relative: useAsyleeRelativeOpen(), details: useStepDetailsOpen(), wage: useOfferedWageOpen() });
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
  // When the step they're at is likely decided: the cases list's and the timeline's own estimate. The DOL card draws
  // the PERM's and the wage request's (answer), so the card here draws every other step's.
  const { window: estimate, figures } = useRoadEstimate(roadData);
  const dated = estimate && estimate.step !== "perm" && estimate.step !== "pwd" ? estimate : null;
  const datedStep = dated ? road.steps.find((s) => s.state === "now" && s.key === WINDOW_STEP[dated.step]) : undefined;
  const datedLine = dated && datedStep ? roadStepLines(figures, roadData, (d) => longDate(d) ?? d, today)[dated.step] : undefined;
  const current = road.steps.findIndex((x) => x.state === "now" || x.state === "stopped");
  // Several steps can be under way at once: the one the road is at (stepAt) is where the case is, the others are in progress.
  const at = stepAt(road.steps.map((x) => ({ id: x.key, state: x.state })))?.id ?? null;
  // A date just saved that clears a step is said at once, and only once: the home reads the same record by case id.
  const roadView = caseRoadView(roadData as never);
  const journey = roadView.map((s) => s.name);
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
        {answer}{" "}
        {dated && datedStep && datedLine ? (
          <StepAnswerCard
            caseData={roadData}
            step={{ id: dated.step, name: datedByEstimate(roadData, dated.step) ?? datedStep.title }}
            window={dated}
            line={datedLine}
            started={datedStep.dates.find((d) => /FilingDate$/.test(d.field) && d.value)?.value ?? null}
            today={today}
          />
        ) : null}{" "}
        {road.ask ? (
          <AskCard key={road.ask.field} caseId={caseId} ask={road.ask as MyRoadAsk & { kind: MyCaseField["kind"] }} filled={road.filled} total={road.total} about={aboutHeading(caseData)} journey={journey} onSkip={addSkip} />
        ) : (
          <CaughtUp caseId={caseId} caseData={roadData} nowStep={road.steps.find((s) => s.key === at && s.state === "now") ?? nowStep} />
        )}{" "}
        <section aria-labelledby="your-road">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <h3 id="your-road" ref={roadHeading} tabIndex={-1} className={cn(SECTION_TITLE, "scroll-mt-4 outline-none")}>
              Your road
            </h3>{" "}
            {/* The question above says how many are in while there's one to ask. */}
            {road.ask || road.filled >= road.total ? null : <Progress filled={road.filled} total={road.total} />}
          </div>{" "}
          {editing > 0 ? <p className="mt-1 text-base">Press any date or number to change it. One with a plus is still to add.</p> : null}{" "}
          <ol className="mt-4" aria-label="Your case, step by step">
            {road.steps.map((s, i) => (
              <RoadStep
                key={s.key}
                caseId={caseId}
                caseData={roadData}
                employer={employer}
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
                answered={!!datedLine && s.key === datedStep?.key}
                today={today}
              />
            ))}
          </ol>
          {road.steps.some((s) => s.key === "recruitment") ? <RecruitmentGuide caseId={caseId} caseData={caseData} /> : null}
        </section>{" "}
        <YourTimeline caseData={roadData as CaseWithDates} today={today} />{" "}
        {/* What the road reads from the person: after the road itself, which is what they came for. */}
        <section aria-labelledby="about-you">
          <h3 id="about-you" className={SECTION_TITLE}>
            {aboutHeading(caseData)}
          </h3>{" "}
          <ul className="object mt-5 divide-y-2 divide-border overflow-clip">
            {road.about.map((f) => (
              <li key={f.field}>{open === f.field ? <FieldEditor caseId={caseId} f={f} onDone={() => setOpen(null)} inRow /> : <AboutRow f={f} onOpen={() => toggle(f.field)} />}</li>
            ))}
          </ul>{" "}
          {/* Beside the countries it's read from: a case abroad whose country the travel proclamation lists. Closed
              until the Privacy Policy names that use of the country of birth (TRAVEL_CAUTION_OPEN). */}
          <SwitchedTravelBanNote caseData={caseData} citizenship={citizenship} />{" "}
          <TravelBanNoticeAsk caseData={caseData} />{" "}
          <SwitchedPausedCountNote caseData={caseData} />
        </section>{" "}
        {/* Optional, and only on a PERM's road: the case page's own questions, never setup's. */}
        {caseData.isSample !== true && road.steps.some((s) => s.key === "pwd") ? <JobLevelCard caseData={caseData} /> : null}{" "}
        <div className="empty:hidden">
          <YourMonths caseData={roadData as CaseWithDates} today={today} />
          <YourDocuments caseId={caseId} caseData={caseData} open={open} onToggle={toggle} onClose={() => setOpen(null)} />
          <YourI539 caseId={caseId} caseData={caseData} today={today} open={open} onToggle={toggle} onClose={() => setOpen(null)} />
        </div>{" "}
      </section>
      <ShareYourCaseCard caseId={caseId} caseData={caseData} />
      {caseData.isSample === true ? null : <CaseTimelineShare caseData={caseData as unknown as CaseForTimeline} own caseId={caseId} />}{" "}
      {caseData.isSample === true ? null : <AsylumTimelineShare caseData={caseData} />}{" "}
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
    <details className="group fold-row fold-row-wide" open={kept || undefined} data-fold="your-documents">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <CaretDownIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 text-muted-foreground fold-caret" />
        <h3 className="font-heading text-lg font-bold">Your documents</h3>
      </summary>{" "}
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        <KeepWhole>{"Optional. Add the day each one ends and we'll remind you before it does. We never ask for a passport or I-94 number."}</KeepWhole>
      </p>{" "}
      <ul className="mt-3 grid grid-cols-1 gap-3 pb-4 sm:grid-cols-3 [&>*]:min-w-0">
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
    <details className="group fold-row fold-row-wide" open={filed || fields.some((f) => f.field === open) || undefined} data-fold="your-i539">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <CaretDownIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 text-muted-foreground fold-caret" />
        <h3 className="font-heading text-lg font-bold">
          <KeepWhole>Your I-539</KeepWhole>
        </h3>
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
      <ul className="mt-3 grid grid-cols-1 gap-3 pb-4 sm:grid-cols-3 [&>*]:min-w-0">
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

/** What two of them mean, said while they're empty: neither name explains itself. */
const ABOUT_HINT: Partial<Record<string, string>> = {
  chargeabilityCountry: "Only if it isn't the country you were born in",
  greenCardPath: "In the US with an I-485, or at a consulate",
};

/** One fact about the person on its own line: what it is, what's saved, and the whole line opens it. */
function AboutRow({ f, onOpen }: { f: MyCaseField; onOpen: () => void }) {
  const full = shown(f);
  const value = f.kind === "category" && full ? (f.value === "EB-2-NIW" ? "EB-2 NIW" : full.split(",")[0]) : full;
  return (
    <button
      type="button"
      id={tileId(f.field)}
      onClick={onOpen}
      title={full ?? undefined}
      className="grid min-h-14 w-full grid-cols-[minmax(0,5fr)_minmax(0,7fr)_auto] items-center gap-x-4 px-4 py-3 text-left text-base transition-colors hover:bg-tint focus-visible:-outline-offset-4 motion-reduce:transition-none sm:grid-cols-[14rem_minmax(0,1fr)_auto] sm:px-5 [&>*]:min-w-0"
    >
      <span className="text-muted-foreground">
        <span className="sr-only">{value ? "Change " : "Add "}</span>
        {f.label}
      </span>{" "}
      {value ? (
        <span className="break-words font-semibold">
          <KeepWhole>{value}</KeepWhole>
        </span>
      ) : (
        <span>
          {/* Hidden: a screen reader has heard "Add Citizen of" from the name. */}
          <span className="font-semibold text-primary-text" aria-hidden="true">
            Add
          </span>{" "}
          {ABOUT_HINT[f.field] ? (
            <span className="block text-sm text-muted-foreground">
              <KeepWhole>{ABOUT_HINT[f.field]!}</KeepWhole>
            </span>
          ) : null}
        </span>
      )}{" "}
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
  useUnsavedEdit(draft !== "");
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
  // The employer's own steps: no agency moves them.
  recruitment: null,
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

function CaughtUp({ caseId, caseData, nowStep }: { caseId: Id<"cases">; caseData: Record<string, unknown>; nowStep: MyRoadStep | null }) {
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
  if (!next || !nowStep) return null;
  return <StepEmail caseId={caseId} caseData={caseData} step={nowStep} line={next} />;
}

function Progress({ filled, total }: { filled: number; total: number }) {
  const share = total > 0 ? filled / total : 0;
  const words = `${filled} of ${total} details added`;
  return <ProgressStrip label="Details added" share={share} done={share} words={words} valueText={words} className="w-40" />;
}

const STATE_CHIP: Record<MyRoadStep["state"], { words: string; cls: string }> = {
  done: { words: "Done", cls: "bg-tint text-foreground" },
  now: { words: "You're here", cls: "bg-foreground text-background" },
  ahead: { words: "Ahead", cls: "text-muted-foreground" },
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
  answered = false,
  today,
  editing = 0,
  employer,
}: {
  employer: LookupEmployer | null;
  /** How often Edit was pressed: each press opens the step's dates. */
  editing?: number;
  /** The page's first card already says when this step should end (StepAnswerCard). */
  answered?: boolean;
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
  const guide = useGuideAddress(RECRUITMENT_GUIDE);
  // A fact the recruitment guide asks for is filled in there, on the page that holds every rule about it.
  const press = (field: string) => {
    const page = guidePageOf(field);
    if (page) guide.open(page.key, field);
    else onToggle(field);
  };
  // Fields folded under their own heading (road.ts `folds`): kept out of the step's main tiles.
  const folded = new Set((step.folds ?? []).flatMap((f) => f.fields));
  const numbers = step.numbers.filter((n) => n.field !== asked && !folded.has(n.field));
  // The day that closes the step: a family road's petition is the I-130, closed by its approval (road.ts's own rule).
  const endField = step.key === "petition" && step.dates.some((d) => d.field === "i130ApprovalDate") ? "i130ApprovalDate" : END[step.key];
  // A denied step doesn't offer its approval to fill in: its denial is the day that closed it.
  const stopped = step.state === "stopped";
  const dates = step.dates.filter((d) => d.field !== asked && !folded.has(d.field) && !(stopped && d.field === endField && !d.value));
  const closing = step.dates.find((d) => d.field === endField);
  // The dates nobody has filled in wait behind one button, so a step isn't a run of empty boxes. A filled one stays on
  // the page, as does the day a step is waiting on; a single empty one is already one box.
  const unfilled = dates.filter((d) => !d.value && !(step.state === "now" && d.field === endField));
  const emptyDates = unfilled.length > 1 ? unfilled : [];
  const keptDates = dates.filter((d) => !emptyDates.includes(d));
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
  // A step USCIS can be asked about today says so; one whose day is still ahead waits behind its own line.
  const askNow = inquiries.filter((q) => !waitsToAsk(q));
  const askLater = inquiries.filter(waitsToAsk);
  const tiles = (
    <>
      {numbers.length > 0 ? (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 [&>*]:min-w-0">
          {numbers.map((n) =>
            open === n.field ? <FieldEditor key={n.field} caseId={caseId} f={n} onDone={onClose} /> : <Tile key={n.field} f={n} onOpen={() => press(n.field)} mono />,
          )}
        </div>
      ) : null}{" "}
      {nvc ? <CaseNumberPost number={nvc} className="mt-2 text-base" /> : null}{" "}
      {keptDates.length > 0 ? (
        <div className={DATE_GRID}>
          {keptDates.map((d) =>
            open === d.field ? (
              <FieldEditor key={d.field} caseId={caseId} f={d} onDone={onClose} />
            ) : (
              <Tile key={d.field} f={d} onOpen={() => press(d.field)} short waiting={step.state === "now" && d.field === endField} />
            ),
          )}
        </div>
      ) : null}{" "}
      {emptyDates.length === 0 ? null : guidePageOf(emptyDates[0]!.field) ? (
        <Button type="button" variant="outline" size="sm" className="mt-3 min-h-11" onClick={() => press(emptyDates[0]!.field)}>
          <PlusIcon weight="bold" aria-hidden="true" />
          Add a date<span className="sr-only">{` to ${step.title}`}</span>
        </Button>
      ) : (
        <AddDates caseId={caseId} step={step.title} fields={emptyDates} open={open} onToggle={onToggle} onClose={onClose} />
      )}{" "}
      {(step.folds ?? []).map((fold) => {
        const fields = [...step.numbers, ...step.dates].filter((f) => fold.fields.includes(f.field) && f.field !== asked);
        if (fields.length === 0) return null;
        // Open when it holds anything, or its editor is open: a saved fact is never hidden behind a fold.
        const form = FOLD_RFE[fold.key];
        // As on the step itself, two or more empty dates wait behind one button.
        const blank = fields.filter((f) => f.kind === "date" && !f.value);
        const hidden = blank.length > 1 ? blank : [];
        const opened = fields.some((f) => f.value) || fields.some((f) => f.field === open) || (!!form && !!stepRfeOf(caseData?.rfeEntries, form));
        return (
          <details key={fold.key} open={opened} className="group mt-4 border-t-2 border-border pt-1">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-base font-semibold [&::-webkit-details-marker]:hidden">
              <CaretDownIcon className="size-4 fold-caret" weight="bold" aria-hidden="true" />{" "}
              <KeepWhole>{fold.title}</KeepWhole>
            </summary>
            <div className="mt-1 grid grid-cols-1 gap-2 min-[440px]:grid-cols-2 [&>*]:min-w-0">
              {fields.filter((f) => !hidden.includes(f)).map((f) =>
                open === f.field ? (
                  <FieldEditor key={f.field} caseId={caseId} f={f} onDone={onClose} />
                ) : (
                  <Tile key={f.field} f={f} onOpen={() => onToggle(f.field)} short={f.kind === "date"} mono={f.kind === "number"} />
                ),
              )}
            </div>{" "}
            {hidden.length > 0 ? (
              <div>
                <AddDates caseId={caseId} step={fold.title} fields={hidden} open={open} onToggle={onToggle} onClose={onClose} />
              </div>
            ) : null}{" "}
            {form && caseData ? (
              <div>
                <StepRfe caseId={caseId} caseData={caseData} form={form} />
              </div>
            ) : null}{" "}
            {fold.key === "relative" && caseData ? <FilingDeniedNote caseData={caseData} className="mt-3" /> : null}{" "}
            {fold.key === "ead" && caseData ? <FilingDeniedNote caseData={caseData} of="ead" className="mt-3" /> : null}{" "}
            {fold.key === "ap" && caseData ? <FilingDeniedNote caseData={caseData} of="ap" className="mt-3" /> : null}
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
      <div className={cn("min-w-0", step.state === "now" ? "object object-mine p-4 sm:p-5" : stopped ? "object p-4 sm:p-5" : "")}>
        {/* The step's name with its link beside it; the days it closed go under the name on a phone, whole, and beside it on a computer. */}
        <div className="grid grid-cols-1 items-center gap-x-3 min-[360px]:grid-cols-[minmax(0,1fr)_auto] sm:flex sm:min-h-11 [&>*]:min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-1">
            <h4 className={cn("font-heading text-xl font-bold", step.state === "ahead" && "text-muted-foreground")}>
              <KeepWhole>{step.title}</KeepWhole>
            </h4>{" "}
            {/* "Done" is for a screen reader alone once the closing day says it beside the tick. */}
            <span className={step.state === "done" && closing?.value ? "sr-only" : cn("py-0.5 text-sm font-semibold", step.state !== "ahead" && "px-2", chip.cls)}>
              {beside ? "In progress" : chip.words}
            </span>
          </div>{" "}
          {step.state === "done" && (closing?.value || validUntil?.value) ? (
            <p className="flex flex-wrap gap-x-3 text-base min-[360px]:order-last min-[360px]:col-span-2 text-muted-foreground sm:order-none">
              {[closing, validUntil].map((d) =>
                d?.value ? (
                  <span key={d.field}>
                    <KeepWhole>{d.label}</KeepWhole>{" "}
                    <span className="whitespace-nowrap font-mono">{shortDate(d.value) ?? d.value}</span>
                  </span>
                ) : null,
              )}
            </p>
          ) : null}{" "}
          {!shown && (numbers.length > 0 || dates.length > 0) ? (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={panelId}
              onClick={() => setExpanded((x) => !x)}
              className="link inline-flex min-h-11 shrink-0 items-center gap-1.5 text-base font-semibold sm:ml-auto"
            >
              {step.state === "done" ? "See or change" : "Add it"}
              <span className="sr-only">{`: ${step.title}`}</span>
              <CaretDownIcon className="fold-caret size-4" weight="bold" aria-hidden="true" />
            </button>
          ) : null}
        </div>{" "}
        {lineCard && caseData ? (
          // Where the person is in line: their category and country, their priority date and where it came from, both
          // charts against it, the chart USCIS takes I-485s by this month, and the alert (the attorney side's own card).
          <LineHere folded={step.state === "done"}>
            <BulletinLineCard caseData={caseData as unknown as CaseDetailData} where="under About you" />{" "}
            <Link href={casePlaceHref(caseData as unknown as CaseDetailData)} className="link mt-2 inline-flex min-h-11 items-center gap-1 font-semibold">
              How many people are ahead of you <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
            </Link>
          </LineHere>
        ) : null}{" "}
        {/* Its answer shows whether its rows are open or not, once it has begun or it's where the case is. */}
        {step.key === "recruitment" && caseData && (step.state !== "ahead" || stepStarted(step)) ? <RecruitmentStepAnswer caseData={caseData} className="mt-2" /> : null}{" "}
        {shown || expanded ? (
          <div id={panelId}>
            {step.key === "recruitment" && caseData ? <RecruitmentRows caseData={caseData} /> : tiles}{" "}
            {step.key === "perm" && caseData ? <PermStepRows caseData={caseData} employer={employer} /> : null}{" "}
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
        <StepExtra step={step} caseData={caseData} answered={answered} />{" "}
        {step.key === "asylum" && step.numbers.some((n) => n.field === "i589ReceiptNumber" && n.value) ? <AsylumReceiptAlert caseId={caseId} className="mt-3" /> : null}{" "}
        <StepInquiryLines inquiries={askNow} className="mt-3" />{" "}
        {askLater.length > 0 ? (
          <Fold name="inquiry" summary="When you can ask USCIS about it">
            <StepInquiryLines inquiries={askLater} className="mt-1 pb-2" />
          </Fold>
        ) : null}{" "}
        {asksInquiry ? <SavedFactAsk uses={["inquiry"]} className="mt-3" /> : null}
      </div>
    </li>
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
function StepExtra({ step, caseData, answered }: { step: MyRoadStep; caseData?: Record<string, unknown>; answered: boolean }) {
  const basis = COURT_CARD_STEPS[step.key];
  const [editingCourt, setEditingCourt] = useState(false);
  const relativeOpen = useAsyleeRelativeOpen();
  const relative = useSavedFactUse("relativeWindow");
  const asksRelative =
    step.key === "asylum" && relativeOpen && relative.ask && !!caseData && holdsAsyleeRelative(caseData) && !asyleeRelativeFiled(caseData) && asyleeRelativeWindow(caseData) !== null;
  return (
    <>
      <StepFacts step={step} caseData={caseData} answered={answered} />{" "}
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
function StepFacts({ step, caseData, answered }: { step: MyRoadStep; caseData?: Record<string, unknown>; /** When it's likely decided is said by the page's first card. */ answered: boolean }) {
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
          {step.state === "now" && caseData ? <StepWordsNote caseData={caseData} className="mt-3" /> : null}{" "}
          {feeAtUscis ? <SavedFactAsk uses={["asylumFee"]} className="mt-3" /> : null}{" "}
          {court ? <div className="mt-3">{court}</div> : null}
        </>
      );
    }
    return (
      <>
      <p className="mt-3 text-base leading-relaxed">
        <KeepWhole>
          {permitFilingSentence(clock.applyOn, easternDay(), (d) => longDate(d) ?? d)}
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
        {typeof caseData._id === "string" ? (
          <ErrorBoundary fallback={<></>}>
            <VisaStatusCard caseId={caseData._id as Id<"cases">} caseData={caseData} kind="iv" />
          </ErrorBoundary>
        ) : null}
        <ConsularInterviewEstimateCard caseData={caseData as never} />
        <PlaceStepsForCase caseData={caseData} />{" "}
        {/* Whether to email them when people report interviews there again (convex/lib/caseNotices.ts). */}
        {caseData.consularPost && !caseData.householdRole && awaitsInterview(caseData, easternDay()) ? <SavedFactAsk uses={["interviewsAgain"]} /> : null}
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
  // An approved work permit still in the mail: the pages that follow the card.
  if ((step.key === "optCard" || step.key === "h4Card") && step.state === "now") return <CardTracking className="mt-3 text-base" />;
  // A K-1's green card before the I-485 is in: that it can be filed.
  if (step.key === "k1GreenCard" && step.state === "now" && caseData && !valueOf("i485FilingDate") && !valueOf("i485ReceiptNumber")) {
    return <StepWordsNote caseData={caseData} className="mt-3" />;
  }
  // A TPS or DACA road's pending work permit and decision, or the naturalization step the person is at: USCIS's posted
  // time, from the step's own filing.
  if ((OWN_ROAD_ESTIMATED_STEPS as ReadonlySet<string>).has(step.key) && step.state === "now" && caseData) {
    return answered ? null : <RoadStepEstimate caseData={caseData} step={step.key as CaseRoadStepId} className="mt-3" />;
  }
  // An approved I-485 waiting for its card (never a consulate's visa): how long the card took for the people who shared dates.
  // An EB-5's card has conditions, so its I-829 comes next, whether the card has arrived or not.
  if (step.key === "card" && caseData) {
    return (
      <>
        {step.state === "now" && caseData.i485ApprovalDate ? <CardMailNote caseData={caseData} className="mt-3" /> : null}{" "}
        {step.state === "now" && !caseData.i485ApprovalDate ? <AfterVisaNote caseData={caseData} className="mt-3" /> : null}{" "}
        {step.state === "now" && !caseData.householdRole && afterVisa(caseData)?.stage === "enter" ? <SavedFactAsk uses={["visaIssued"]} className="mt-3" /> : null}{" "}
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
        />{" "}
        <PermReviewsAsk caseData={caseData} className="mt-3" />
      </div>
    );
  }
  if (step.key === "perm" && caseData) return <PermReviewsAsk caseData={caseData} className="mt-3" />;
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
    return (
      <>
        {answered ? null : <RoadStepEstimate caseData={caseData} step={caseData.caseBasis === "family" ? "i130" : "i140"} className="mt-3" />}{" "}
        <PetitionKindTime caseData={caseData} className="mt-3" dated />{" "}
        <StepWordsNote caseData={caseData} className="mt-3" />
      </>
    );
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
        {pending && !answered ? <RoadStepEstimate caseData={caseData} step="i485" /> : null}{" "}
        {pending ? <StepWordsNote caseData={caseData} /> : null}{" "}
        {pending && !answered ? (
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
  // Any other step nothing dates (the oath, a K-1's visa and entry): what it waits on, and the page that says so.
  return step.state === "now" && caseData ? <StepWordsNote caseData={caseData} className="mt-3" /> : null;
}

// Two to a row only where a date fits on one line ("Apr 14, 2026" broke after its comma on a phone).
const DATE_GRID = "mt-3 grid grid-cols-1 gap-2 min-[440px]:grid-cols-2 sm:grid-cols-3 [&>*]:min-w-0";

/** The person's line in the visa bulletin: open while they wait on it, and behind its own name once it's current. */
function LineHere({ folded, children }: { folded: boolean; children: ReactNode }) {
  if (!folded) return <div className="mt-3">{children}</div>;
  return (
    <Fold name="line" summary="Your line in the visa bulletin">
      <div className="pb-2 pt-1">{children}</div>
    </Fold>
  );
}

/** A step's empty dates behind one button: it lists them, each opening its own input, and takes focus back after. */
function AddDates({ caseId, step, fields, open, onToggle, onClose }: { caseId: Id<"cases">; step: string; fields: MyRoadStep["dates"]; open: string | null; onToggle: (field: string) => void; onClose: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const shown = expanded || fields.some((f) => f.field === open);
  // Two frames on: the editor asks for its own tile first (refocus), which is gone from view once the list shuts.
  const close = () => {
    onClose();
    setExpanded(false);
    requestAnimationFrame(() => requestAnimationFrame(() => button.current?.focus()));
  };
  return (
    <div className="mt-3">
      <button
        ref={button}
        type="button"
        aria-expanded={shown}
        aria-controls={listId}
        onClick={() => {
          if (shown) onClose();
          setExpanded(!shown);
        }}
        className={buttonVariants({ variant: "outline", size: "sm", className: "min-h-11" })}
      >
        <PlusIcon weight="bold" aria-hidden="true" />
        Add a date<span className="sr-only">{` to ${step}`}</span>
        <CaretDownIcon className={"fold-caret size-4"} weight="bold" aria-hidden="true" />
      </button>
      <div id={listId} className={cn(shown ? DATE_GRID : "hidden")}>
        {shown
          ? fields.map((d) =>
              open === d.field ? (
                <FieldEditor key={d.field} caseId={caseId} f={d} onDone={close} />
              ) : (
                <Tile key={d.field} f={d} onOpen={() => onToggle(d.field)} short />
              ),
            )
          : null}
      </div>
    </div>
  );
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

/**
 * Whether to email them when a travel proclamation adds or removes the country on this case (convex/lib/caseNotices.ts).
 * Asked on any case of their own that ends at a consulate with a country saved, so it says nothing about that country.
 */
function TravelBanNoticeAsk({ caseData }: { caseData: Record<string, unknown> }) {
  const asks = finishesAbroad(caseData) && !caseData.householdRole && !caseData.usEntryDate && !!(caseData.citizenshipCountry || caseData.countryOfBirth);
  return asks ? <SavedFactAsk uses={["travelBan"]} className="mt-3" /> : null;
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
