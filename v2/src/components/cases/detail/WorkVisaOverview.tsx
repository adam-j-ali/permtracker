"use client";

/**
 * An H-1B or H-2 case's overview: what's ahead first (each filing window, the stay's end, the limit on time in
 * status, from convex/lib/perm/deadlines/workVisaDeadlines.ts), then what the case holds, each line changed in place
 * (Fact). Shown in place of the green card overview for a case of those kinds (WORK_VISA_CASES_OPEN).
 */

import type { ReactNode } from "react";
import Link from "next/link";
import { H1bWaitNote } from "./H1bWaitNote";
import { H2WaitNote } from "./H2WaitNote";
import { FilingDeniedNote } from "./FilingDeniedNote";
import { PremiumNote } from "./PremiumNote";
import { SavedFactAsk } from "./SavedFactAsk";
import { WorkVisaRfe } from "./WorkVisaRfe";

import { RoadStations } from "@/components/greenCard/JourneyMap";
import { keepWhole } from "@/components/ui/keep-whole";
import { useEditJump } from "@/hooks/useEditJump";
import { buildEditUrl } from "@/lib/cases/editDeepLinks";
import {
  CASE_TYPE_LABELS,
  workVisaDeadlines,
  workVisaFieldLabel,
  type CaseType,
  type WorkVisaDeadline,
  type WorkVisaDeadlineCase,
  type WorkVisaTextField,
} from "@/lib/perm";
import { PREMIUM_START_LABELS, type PremiumStartField } from "@convex/lib/premiumForms";
import { STEP_DETAIL_LABELS } from "@convex/lib/stepDetails";
import { H2_APPEAL_FIELDS, WORK_VISA_DETAIL_FIELDS } from "@convex/lib/workVisaDetails";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { dolCasePageHref, receiptPageHref } from "@/lib/cases/publicLinks";
import { LcaClosedNote } from "./LcaClosedNote";
import { LATER_DECISION_LABELS, laterDecisionOffered, petitionRevokedOn, type LaterDecisionFacts } from "@convex/lib/laterDecisions";
import { h1bDeniedOn } from "@convex/lib/perm/workVisa";
import { PETITION_KIND_LABEL, petitionKindChoices, petitionKindOf } from "@convex/lib/petitionKind";
import { seasonalSteps } from "@/lib/myCase/seasonalSteps";
import { stepAfter } from "@/lib/stepAfter";
import { shortDate } from "@convex/lib/months";
import { h1bSteps } from "@convex/lib/road/h1bSteps";
import { watchedNumberOf } from "@convex/lib/watchedNumber";
import { PublicNumber } from "./PublicNumber";
import { fmtISODate } from "./case-detail-utils";
import { FactEditor, useFactEditing } from "./Fact";
import type { Id } from "@convex/_generated/dataModel";
import { cn } from "@/lib/utils";
import { CARD_TITLE } from "@/lib/pageTitle";

type Field = "petitionRevokedDate" | "h2PetitionDenialDate" | WorkVisaTextField | "h1bRecapturedDays" | PremiumStartField | "i907ReceiptNumber" | "petitionKind";

const labelOf = (field: Field, kind: CaseType): string => 
  field === "petitionRevokedDate" || field === "h2PetitionDenialDate" ? LATER_DECISION_LABELS[field] : field === "premiumStartDate" ? PREMIUM_START_LABELS["I-129"] : field === "i907ReceiptNumber" ? STEP_DETAIL_LABELS.i907ReceiptNumber : field === "petitionKind" ? PETITION_KIND_LABEL : workVisaFieldLabel(field, kind);

const GROUPS: Record<Exclude<CaseType, "green-card">, { title: string; fields: Field[] }[]> = {
  h1b: [
    { title: "The LCA", fields: ["lcaCaseNumber", "lcaFilingDate", "lcaCertificationDate", "lcaStartDate", "lcaEndDate"] },
    { title: "The H-1B petition", fields: ["petitionKind", "h1bReceiptNumber", "h1bFilingDate", "premiumStartDate", "i907ReceiptNumber", "h1bApprovalDate", "h1bDenialDate", "petitionRevokedDate", "h1bStartDate", "h1bEndDate"] },
    { title: "After the approval", fields: ["h1bExtensionFilingDate", "h1bJobEndedDate"] },
    { title: "The six years", fields: ["h1bFirstStatusDate", "h1bRecapturedDays"] },
  ],
  h2a: [
    { title: "The labor certification", fields: ["h2CaseNumber", "h2DateOfNeed", "h2EndDate", "h2JobOrderDate", "h2ApplicationDate", "h2DeficiencyDate", "h2DeficiencyResponseDate", "h2DenialDate", "h2ReviewRequestDate", "h2RecruitmentReportDue", "h2CertificationDate"] },
    { title: "The H-2A petition", fields: ["h2ReceiptNumber", "h2PetitionFilingDate", "h2PetitionApprovalDate", "h2PetitionDenialDate", "petitionRevokedDate", "h2FirstStatusDate", "h2JobEndedDate"] },
  ],
  cw1: [
    { title: "The labor certification", fields: ["h2CaseNumber", "h2DateOfNeed", "h2EndDate", "h2ApplicationDate", "h2DeficiencyDate", "h2DeficiencyResponseDate", "h2DenialDate", "h2ReviewRequestDate", "h2RecruitmentReportDue", "h2CertificationDate"] },
    { title: "The CW-1 petition", fields: ["h2ReceiptNumber", "h2PetitionFilingDate", "h2PetitionApprovalDate", "h2PetitionDenialDate", "petitionRevokedDate", "h2JobEndedDate"] },
  ],
  h2b: [
    { title: "The labor certification", fields: ["h2CaseNumber", "h2DateOfNeed", "h2EndDate", "h2ApplicationDate", "h2DeficiencyDate", "h2DeficiencyResponseDate", "h2DenialDate", "h2ReviewRequestDate", "h2RecruitmentReportDue", "h2CertificationDate"] },
    { title: "The H-2B petition", fields: ["h2ReceiptNumber", "h2PetitionFilingDate", "premiumStartDate", "i907ReceiptNumber", "h2PetitionApprovalDate", "h2PetitionDenialDate", "petitionRevokedDate", "h2FirstStatusDate", "h2JobEndedDate"] },
  ],
};

/**
 * An H-1B's LCA and its petition are two numbers on one case: under the LCA, where the petition stands and its
 * receipt's page, or the box to add the receipt to. Nothing before there's an LCA number.
 */
function LcaPetition({ caseId, c }: { caseId: string; c: WorkVisaDeadlineCase }) {
  if (!c.lcaCaseNumber) return null;
  const lcaPage = dolCasePageHref(c.lcaCaseNumber);
  const revoked = petitionRevokedOn(c);
  const stands = revoked
    ? `approval revoked ${fmtISODate(revoked)}`
    : h1bDeniedOn(c)
    ? `denied ${fmtISODate(h1bDeniedOn(c)!)}`
    : c.h1bApprovalDate
      ? `approved ${fmtISODate(c.h1bApprovalDate)}`
      : c.h1bFilingDate
        ? `filed ${fmtISODate(c.h1bFilingDate)}`
        : null;
  return (
    <div className="mt-2 text-sm">
      <LcaClosedNote status={(c as { liveStatus?: string }).liveStatus} className="mb-2" />{" "}
      {lcaPage ? (
        <p>
          <NewTabLink href={lcaPage} className="link inline-flex min-h-11 items-center">
            {"DOL's record of this LCA"}
          </NewTabLink>
        </p>
      ) : null}{" "}
      <p className="flex min-h-11 flex-wrap items-center gap-x-1.5">
        <span>{keepWhole(`Its H-1B petition${stands ? `, ${stands}` : ""}:`)}</span>{" "}
        {c.h1bReceiptNumber ? (
          <PublicNumber value={c.h1bReceiptNumber} href={receiptPageHref(c.h1bReceiptNumber)} className="link font-mono" isPrivate />
        ) : (
          <Link className="link inline-flex min-h-11 items-center" href={buildEditUrl(caseId, "h1bReceiptNumber")}>
            Add its receipt number
          </Link>
        )}
      </p>
    </div>
  );
}

/** A date's kind, for its dot: an opening (blue, information), a window's close or a due day (yellow), an end (ink). */
function kindOf(d: Pick<WorkVisaDeadline, "type">): "opens" | "due" | "ends" {
  if (d.type.endsWith("_opens")) return "opens";
  if (d.type.endsWith("_closes") || d.type.endsWith("_due")) return "due";
  return "ends";
}
const KIND_DOT = { opens: "bg-data-info", due: "bg-data-warn", ends: "bg-foreground" } as const;

/** How near a date is, for its chip: open now (blue), within 30 days (yellow), passed (muted), later (the tint). */
function toneOf(d: Pick<WorkVisaDeadline, "type" | "daysUntil">): "open" | "soon" | "past" | "later" {
  if (d.daysUntil < 0) return d.type.endsWith("_opens") ? "open" : "past";
  return d.daysUntil <= 30 ? "soon" : "later";
}
const TONE_CHIP = {
  open: "bg-soft-info text-data-info-ink",
  soon: "bg-data-warn/25 text-data-warn-ink",
  past: "bg-muted text-muted-foreground",
  later: "bg-tint text-foreground",
} as const;

/** How far off a date is, in words; an opening that has passed is open now. */
export function whenInWords(d: Pick<WorkVisaDeadline, "type" | "daysUntil">): string {
  const n = d.daysUntil;
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  // Past about three months a count of days is hard to picture: months, then years to the half.
  if (n >= 730) return `in about ${Math.round((n / 365) * 2) / 2} years`;
  if (n >= 100) return `in about ${Math.round(n / 30.44)} months`;
  if (n > 1) return `in ${n} days`;
  if (d.type.endsWith("_opens")) return "open now";
  return n === -1 ? "yesterday" : `${-n} days ago`;
}

/** What the case holds: its deadline fields, and the I-907's receipt, which sets no deadline. */
type OverviewCase = WorkVisaDeadlineCase & LaterDecisionFacts & { i907ReceiptNumber?: string | null; petitionKind?: string | null };

function shown(c: OverviewCase, field: Field): string | null {
  if (field === "h1bRecapturedDays") return typeof c.h1bRecapturedDays === "number" ? `${c.h1bRecapturedDays} days` : null;
  if (field === "petitionKind") return petitionKindOf({ ...c, caseType: "h1b" })?.label ?? null;
  const value = c[field];
  if (!value) return null;
  return isDay(field) ? fmtISODate(value) : value;
}

const isDay = (field: Field) => field.endsWith("Date") || field === "h2DateOfNeed" || field === "h2RecruitmentReportDue";

/** One saved fact, changed in place: pressing its value opens its box in the row (Fact). */
function HeldRow({ caseId, caseData, field, label }: { caseId: string; caseData: OverviewCase; field: Field; label: string }) {
  const { open, root, start, done } = useFactEditing();
  const value = shown(caseData, field);
  const kind = field === "petitionKind" ? petitionKindChoices("h1b") : isDay(field) ? "date" : field === "h1bRecapturedDays" ? "days" : "number";
  return (
    <div ref={root} className={open ? "py-3" : "flex items-center justify-between gap-4"}>
      <dt className={open ? "sr-only" : "text-sm"}>{keepWhole(label)}</dt>{" "}
      <dd className={open ? undefined : "text-right"}>
        {open ? (
          <FactEditor caseData={{ ...caseData, _id: caseId as Id<"cases"> }} field={field} label={label} kind={kind} onDone={done} />
        ) : (
          <button type="button" data-fact={field} onClick={() => start(field)} className="link inline-flex min-h-11 min-w-11 items-center justify-end font-mono text-sm">
            {/* A receipt or case number is the client's: the privacy mask blurs it. */}
            {value && /(ReceiptNumber|CaseNumber|petitionKind)$/.test(field) ? <span data-private>{value}</span> : (value ?? "Add")}
            {/* The visible words first, so a spoken name holds what the eye reads. */}
            <span className="sr-only">{value ? `, change ${label}` : ` ${label}`}</span>
          </button>
        )}
      </dd>
    </div>
  );
}

export interface WorkVisaOverviewProps {
  caseId: string;
  kind: Exclude<CaseType, "green-card">;
  caseData: OverviewCase;
  /** The reader's day, YYYY-MM-DD. */
  today: string;
  /** Whether the case may keep the day USCIS received its I-907 yet (convex/lib/premiumForms.ts). */
  premiumOpen?: boolean;
  /** Whether it may keep the facts the Privacy Policy doesn't name yet (convex/lib/workVisaDetails.ts). */
  detailsOpen?: boolean;
  /** Whether it may keep DOL's decision against the application and its appeal (the same file). */
  appealOpen?: boolean;
  /** Whether it may keep the I-907's own receipt number yet (convex/lib/stepDetails.ts). */
  stepDetailsOpen?: boolean;
  /** Whether an H-1B case may keep its kind of petition yet (usePetitionKindOpen). */
  kindOpen?: boolean;
  /** How often Edit was pressed on the person's own case (useEditJump). */
  editing?: number;
  /** The reader's own case ("You're here"), or one they keep for someone else. */
  mine?: boolean;
  /** Shown after what's ahead: what bears on those dates (an H-1B case's ways past six years). */
  children?: ReactNode;
}

export function WorkVisaOverview({ caseId, kind, caseData, today, premiumOpen = false, detailsOpen = false, appealOpen = false, stepDetailsOpen = false, kindOpen = false, editing = 0, mine = false, children }: WorkVisaOverviewProps) {
  const holds = useEditJump(editing);
  const visaCase = { ...caseData, caseType: kind };
  // A saved wage request or job order an application may follow (convex/savedCaseMatches.ts tells of it).
  const watched = watchedNumberOf(caseData as Record<string, unknown>);
  const nextFollows = watched !== null && (stepAfter(watched)?.id ?? "perm") !== "perm";
  // USCIS's premium day has its own note under the list: it isn't among the days sent to a calendar and reminded ahead.
  const ahead = workVisaDeadlines(visaCase, today).filter((d) => d.type !== "premium_action_due");
  const name = CASE_TYPE_LABELS[kind];
  // The same steps the journey map and the lists draw.
  const steps = kind === "h1b" ? h1bSteps(visaCase as Record<string, unknown>, today) : seasonalSteps(visaCase as Record<string, unknown>);
  // A fact whose switch is off shows only on a case that already holds it.
  const offered = (f: Field) =>
    f === "petitionKind" ? kindOpen || petitionKindOf(visaCase) !== null :
    f === "petitionRevokedDate" || f === "h2PetitionDenialDate" ? laterDecisionOffered(f, visaCase, "form") : f === "i907ReceiptNumber" ? !!caseData.i907ReceiptNumber || (stepDetailsOpen && !!caseData.premiumStartDate) : f === "premiumStartDate" ? premiumOpen || !!caseData.premiumStartDate : (WORK_VISA_DETAIL_FIELDS as readonly string[]).includes(f) ? detailsOpen || !!shown(caseData, f) : (H2_APPEAL_FIELDS as readonly string[]).includes(f) ? appealOpen || !!shown(caseData, f) : true;
  // What USCIS asked for on the petition (rfeForms.ts), once one is recorded; the case form's petition part adds them.

  return (
    <div className="space-y-6">
      <section aria-labelledby="work-visa-ahead" className="object p-4 sm:p-6">
        <h2 id="work-visa-ahead" className={CARD_TITLE}>
          {keepWhole(`What's ahead on this ${name} case`)}
        </h2>{" "}
        <RoadStations
          steps={steps.map((s) => ({ key: s.key, name: s.name, state: s.state, day: s.state === "now" ? shortDate(s.started) : null }))}
          label={mine ? "Your case, step by step" : "The case, step by step"}
          mine={mine}
          className="mt-4"
        />{" "}
        <p className="mt-5 border-t-2 border-border pt-4 text-base text-soft">
          {keepWhole("Each one is on your calendar, and a reminder email comes before it.")}
        </p>{" "}
        {kind === "h1b" ? (
          <div className="mt-3">
            <H1bWaitNote today={today} caseData={visaCase as Record<string, unknown>} premiumKept={premiumOpen} kindOpen={kindOpen} caseId={caseId} />
          </div>
        ) : (
          <div className="mt-3 empty:hidden">
            <H2WaitNote caseId={caseId} today={today} caseData={visaCase as Record<string, unknown>} />
          </div>
        )}{" "}
        {nextFollows ? <SavedFactAsk uses={["seasonalNext"]} className="mt-4" /> : null}{" "}
        {ahead.length === 0 ? (
          <p className="mt-3 text-soft">
            {keepWhole("Nothing ahead yet. Add the case's dates and each filing window, end date and limit shows here.")}{" "}
            <Link className="link" href={buildEditUrl(caseId, kind === "h1b" ? "lcaStartDate" : "h2DateOfNeed")}>
              Add the dates
            </Link>
          </p>
        ) : (
          <ol aria-label="The days ahead" className="mt-4 space-y-3">
            {ahead.map((d) => {
              const [mon, day, year] = fmtISODate(d.date).replace(",", "").split(" ");
              const tone = toneOf(d);
              return (
                <li key={d.type} className="flex items-center gap-3">
                  {/* The day as a block, so the list reads as a calendar at a glance. */}
                  <span className="flex w-14 shrink-0 flex-col items-center border-2 border-foreground bg-card">
                    <span className="w-full bg-foreground text-center text-xs font-bold text-background">{mon}</span>{" "}
                    <span className="font-mono text-xl font-bold leading-tight">{day}</span>{" "}
                    <span className="font-mono text-sm leading-none text-soft">{year}</span>
                  </span>{" "}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-semibold">
                      <span aria-hidden="true" className={cn("size-2.5 shrink-0", KIND_DOT[kindOf(d)])} />
                      {keepWhole(d.label)}
                    </span>{" "}
                    <span className={cn("mt-1 inline-block px-1.5 py-0.5 text-sm font-semibold", TONE_CHIP[tone])}>{whenInWords(d)}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>{" "}
      <FilingDeniedNote caseData={visaCase as Record<string, unknown>} />{" "}
      <PremiumNote caseData={visaCase as Record<string, unknown>} startOpen={premiumOpen} className="object p-4 sm:p-6" />{" "}
      <WorkVisaRfe caseId={caseId} kind={kind} caseData={caseData} />{" "}
      {children}{children ? " " : null}
      <section aria-labelledby="work-visa-holds" className="object p-4 sm:p-6">
        <h2 id="work-visa-holds" ref={holds} tabIndex={-1} className={`scroll-mt-4 ${CARD_TITLE}`}>
          What the case holds
        </h2>{" "}
        {editing > 0 ? <p className="mt-1 text-base">Press any of them to change it, or Add to fill one in.</p> : null}{" "}
        <div className="mt-4 grid grid-cols-1 gap-6 [&>*]:min-w-0 md:grid-cols-2">
          {GROUPS[kind].map((group) => (
            <div key={group.title}>
              <h3 className="font-heading text-base font-semibold">{keepWhole(group.title)}</h3>{" "}
              <dl className="mt-2 divide-y divide-border">
                {group.fields.filter(offered).map((field) => (
                  <HeldRow key={field} caseId={caseId} caseData={caseData} field={field} label={labelOf(field, kind)} />
                ))}
              </dl>{" "}
              {kind === "h1b" && group.fields[0] === "lcaCaseNumber" ? <LcaPetition caseId={caseId} c={caseData} /> : null}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
