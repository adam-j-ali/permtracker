"use client";

/**
 * What a work visa case holds, step by step: the LCA or the labor certification, the petition, and an H-1B's time in
 * status, each with its days as a leg and its facts changed in place by the case form's own rules (FactEditor).
 */
import type { RefObject } from "react";

import { SavedLcaPay } from "@/components/lca/SavedLcaPay";
import { plainLegs, type PlainLeg } from "@/components/timeline/useRoadLegs";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { stepAnchor } from "@/lib/cases/stepLink";
import { dolCasePageHref, receiptPageHref } from "@/lib/cases/publicLinks";
import type { FactField } from "@/lib/cases/factEdit";
import { visaTimelineOf } from "@/lib/myCase/accountCalendar";
import { tileId, type MyCaseField } from "@/lib/myCase/fields";
import { CARD_TITLE } from "@/lib/pageTitle";
import { workVisaFieldLabel, type CaseType, type WorkVisaDeadlineCase, type WorkVisaTextField } from "@/lib/perm";
import type { Id } from "@convex/_generated/dataModel";
import { LATER_DECISION_LABELS, laterDecisionOffered, type LaterDecisionFacts } from "@convex/lib/laterDecisions";
import { PETITION_KIND_LABEL, petitionKindChoices, petitionKindOf } from "@convex/lib/petitionKind";
import { PREMIUM_START_LABELS } from "@convex/lib/premiumForms";
import { STEP_DETAIL_LABELS } from "@convex/lib/stepDetails";
import { H2_APPEAL_FIELDS, WORK_VISA_DETAIL_FIELDS } from "@convex/lib/workVisaDetails";
import { refocus } from "./CaseField";
import { CaseStep } from "./CaseStep";
import { FactEditor, type FactKind } from "./Fact";
import { LcaClosedNote } from "./LcaClosedNote";
import { PetitionRequests } from "./WorkVisaRfe";

type WorkVisaKind = Exclude<CaseType, "green-card">;
type Field = WorkVisaTextField | "petitionRevokedDate" | "h2PetitionDenialDate" | "h1bRecapturedDays" | "premiumStartDate" | "i907ReceiptNumber" | "petitionKind";

/** What the case holds: its deadline fields, and the I-907's receipt, which sets no deadline. */
export type WorkVisaCase = WorkVisaDeadlineCase & LaterDecisionFacts & { i907ReceiptNumber?: string | null; petitionKind?: string | null };

/** The facts the case may keep yet, by the switches their Privacy Policy lines wait on. */
export interface WorkVisaOpen {
  /** The day USCIS received its I-907 (convex/lib/premiumForms.ts). */
  premium: boolean;
  /** The facts the Privacy Policy doesn't name yet (convex/lib/workVisaDetails.ts). */
  details: boolean;
  /** DOL's decision against the application and its appeal (the same file). */
  appeal: boolean;
  /** The I-907's own receipt number (convex/lib/stepDetails.ts). */
  stepDetails: boolean;
  /** An H-1B's kind of petition (usePetitionKindOpen). */
  petitionKind: boolean;
}

/** The labor certification of an H-2A, H-2B or CW-1; an H-2A's job order goes to the state first. */
const certification = (jobOrder: boolean): Field[] => [
  "h2CaseNumber", "h2DateOfNeed", "h2EndDate", ...(jobOrder ? (["h2JobOrderDate"] as const) : []), "h2ApplicationDate", "h2DeficiencyDate", "h2DeficiencyResponseDate",
  "h2DenialDate", "h2ReviewRequestDate", "h2RecruitmentReportDue", "h2CertificationDate",
];
const FIELDS: Record<WorkVisaKind, Record<string, Field[]>> = {
  h1b: {
    lca: ["lcaCaseNumber", "lcaFilingDate", "lcaCertificationDate", "lcaStartDate", "lcaEndDate"],
    petition: ["h1bReceiptNumber", "petitionKind", "h1bFilingDate", "premiumStartDate", "i907ReceiptNumber", "h1bApprovalDate", "h1bDenialDate", "petitionRevokedDate"],
    status: ["h1bStartDate", "h1bEndDate", "h1bFirstStatusDate", "h1bRecapturedDays", "h1bExtensionFilingDate", "h1bJobEndedDate"],
  },
  h2a: { certification: certification(true), petition: ["h2ReceiptNumber", "h2PetitionFilingDate", "h2PetitionApprovalDate", "h2PetitionDenialDate", "petitionRevokedDate", "h2FirstStatusDate", "h2JobEndedDate"] },
  cw1: { certification: certification(false), petition: ["h2ReceiptNumber", "h2PetitionFilingDate", "h2PetitionApprovalDate", "h2PetitionDenialDate", "petitionRevokedDate", "h2JobEndedDate"] },
  h2b: { certification: certification(false), petition: ["h2ReceiptNumber", "h2PetitionFilingDate", "premiumStartDate", "i907ReceiptNumber", "h2PetitionApprovalDate", "h2PetitionDenialDate", "petitionRevokedDate", "h2FirstStatusDate", "h2JobEndedDate"] },
};

const isDay = (field: Field) => field.endsWith("Date") || field === "h2DateOfNeed" || field === "h2RecruitmentReportDue";

function labelOf(field: Field, kind: WorkVisaKind): string {
  if (field === "petitionRevokedDate" || field === "h2PetitionDenialDate") return LATER_DECISION_LABELS[field];
  if (field === "premiumStartDate") return PREMIUM_START_LABELS["I-129"];
  if (field === "i907ReceiptNumber") return STEP_DETAIL_LABELS.i907ReceiptNumber;
  return field === "petitionKind" ? PETITION_KIND_LABEL : workVisaFieldLabel(field, kind);
}

function factOf(c: WorkVisaCase, field: Field, kind: WorkVisaKind): MyCaseField {
  const label = labelOf(field, kind);
  if (field === "h1bRecapturedDays") return { field, label, kind: "days", value: typeof c.h1bRecapturedDays === "number" ? String(c.h1bRecapturedDays) : null };
  if (field === "petitionKind") {
    const picked = petitionKindOf({ ...c, caseType: "h1b" });
    return { field, label, kind: "choice", value: picked?.value ?? null, reads: picked?.label, personal: true };
  }
  return { field, label, kind: isDay(field) ? "date" : "number", value: c[field] || null };
}

/** Whether a fact is asked for: one whose switch is off shows only on a case that already holds it. */
function offered(c: WorkVisaCase & { caseType: WorkVisaKind }, f: MyCaseField, open: WorkVisaOpen): boolean {
  const field = f.field as Field;
  if (field === "petitionRevokedDate" || field === "h2PetitionDenialDate") return laterDecisionOffered(field, c, "form");
  if (f.value) return true;
  if (field === "petitionKind") return open.petitionKind;
  if (field === "i907ReceiptNumber") return open.stepDetails && !!c.premiumStartDate;
  if (field === "premiumStartDate") return open.premium;
  if ((WORK_VISA_DETAIL_FIELDS as readonly string[]).includes(field)) return open.details;
  return (H2_APPEAL_FIELDS as readonly string[]).includes(field) ? open.appeal : true;
}

const editorKind = (f: MyCaseField): FactKind => (f.field === "petitionKind" ? petitionKindChoices("h1b") : (f.kind as "date" | "days" | "number"));

/** The agency's own page for the number a step holds. */
function RecordLink({ href, children }: { href: string | null; children: string }) {
  return href ? (
    <p className="mt-2">
      <NewTabLink href={href} className="link inline-flex min-h-11 items-center">
        {children}
      </NewTabLink>
    </p>
  ) : null;
}

/** The case's own steps, each with its days; a request USCIS sent is part of the petition (WorkVisaRfe.tsx). */
export const workVisaLines = (c: WorkVisaCase & { caseType: WorkVisaKind }, today: string): PlainLeg[] =>
  plainLegs(visaTimelineOf(c as Record<string, unknown>, today)!, today).filter((l) => l.step.key in FIELDS[c.caseType]);

export function WorkVisaSteps({ caseId, kind, caseData, lines, today, open, editing, mine, heading }: {
  caseId: string;
  kind: WorkVisaKind;
  caseData: WorkVisaCase;
  /** Its steps (workVisaLines). */
  lines: readonly PlainLeg[];
  today: string;
  open: WorkVisaOpen;
  editing: number;
  mine: boolean;
  /** Where Edit brings the reader (useEditJump). */
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  const c = { ...caseData, caseType: kind };
  const id = caseId as Id<"cases">;
  return (
    <section aria-labelledby="work-visa-holds">
      <h2 id="work-visa-holds" ref={heading} tabIndex={-1} className={`scroll-mt-4 ${CARD_TITLE}`}>
        {mine ? "Your case, step by step" : "The case, step by step"}
      </h2>{" "}
      {editing > 0 ? <p className="mt-1 text-base">Press anything here to make a change.</p> : null}{" "}
      <ol className="mt-4">
        {lines.map((line, i) => {
          const { key } = line.step;
          return (
            <CaseStep
              key={key}
              id={stepAnchor(key)}
              caseId={id}
              line={line}
              mine={mine}
              fields={FIELDS[kind][key]!.map((f) => factOf(caseData, f, kind)).filter((f) => offered(c, f, open))}
              today={today}
              last={i === lines.length - 1}
              editing={editing}
              edit={(f, onDone) => (
                <div key={f.field} className="col-span-full border-2 border-foreground bg-card p-4">
                  <FactEditor
                    caseData={{ ...caseData, _id: id }}
                    field={f.field as FactField}
                    label={f.label}
                    kind={editorKind(f)}
                    onDone={() => {
                      onDone();
                      refocus(tileId(f.field));
                    }}
                  />
                </div>
              )}
            >
              {(key as string) === "lca" ? (
                <>
                  <LcaClosedNote status={(caseData as { liveStatus?: string }).liveStatus} className="mt-3" />{" "}
                  {dolCasePageHref(caseData.lcaCaseNumber) ? <SavedLcaPay caseNumber={caseData.lcaCaseNumber!} className="mt-3" /> : null}{" "}
                  <RecordLink href={dolCasePageHref(caseData.lcaCaseNumber)}>{"DOL's record of this LCA"}</RecordLink>
                </>
              ) : (key as string) === "certification" ? (
                <RecordLink href={dolCasePageHref(caseData.h2CaseNumber)}>{"DOL's record of this application"}</RecordLink>
              ) : key === "petition" ? (
                <>
                  <RecordLink href={receiptPageHref(kind === "h1b" ? caseData.h1bReceiptNumber : caseData.h2ReceiptNumber)}>{"This receipt's status with USCIS"}</RecordLink>{" "}
                  <PetitionRequests caseId={caseId} kind={kind} caseData={caseData} />
                </>
              ) : null}
            </CaseStep>
          );
        })}
      </ol>
    </section>
  );
}
