/**
 * The decision estimate for whatever a saved case is actually waiting on,
 * computed from the case's OWN dates — a DOL case number is optional.
 *
 * ## Why
 *
 * The public (beneficiary) side estimates from a filing date; the attorney side
 * already holds those dates (the PWD request filed, the ETA-9089 filed), so it
 * should estimate the same way without anyone typing a DOL number. The number,
 * when present, only adds DOL's live status and sharpens the read (the RFI
 * clock, "the queue has passed you", a final outcome). This dispatches to the
 * right step and the right central estimator, so the app and the public page
 * can't name different days:
 *
 * - **PERM filed** (an ETA-9089 filing date, or a G-100 number): the PERM
 *   decision estimate (`appCaseEstimate` → `buildCaseEstimate`), refined by the
 *   live PERM status.
 * - **Only the PWD filed** (a wage-request filing date, or a P-100 number, and
 *   no PERM yet): the wage-determination estimate (`estimatePwdDay`).
 * - **Recruitment, I-140, closed, or nothing filed with DOL**: no estimate.
 *
 * The filing date comes from the entered date first and the case number's
 * decoded day only as a fallback, because the entered date is the authoritative
 * "when DOL received it". The live status attaches to whichever program the
 * watched `caseNumber` is for.
 *
 * Pure (no `server-only`, no I/O): the corpus is handed down from the server and
 * the case's fields come from Convex, so this runs in a client component.
 *
 * @module
 */

import { appCaseEstimate, type AppCaseEstimateResult } from "@/lib/appCaseEstimate";
import { canonicalStatus } from "@/lib/caseStatusVocabulary";
import { estimatePwdDay, getActiveRfiEntry, RFI_STATUS, type PwdDayEstimate, type RfiDay, type RfiEntry } from "@/lib/perm";
import { dolFiledDays, pastDol } from "@/lib/dolWait";
import { programOf } from "@/lib/flagCaseNumber";
import type { AppCaseCorpus } from "@/lib/db/appCaseCorpus";
import { easternDay } from "@convex/lib/time";
import { isFinalDolStatus } from "@convex/lib/dolFinal";
import { auditAsOne, type AuditFacts } from "@convex/lib/perm/deadlines/auditAnswer";
import { eta9089Filed, type FiledInput } from "@convex/lib/perm/filed";

export { waitsOnDol } from "@/lib/dolWait";

export interface CaseStepInput {
  corpus: AppCaseCorpus | null;
  /** The firm's own stage, e.g. "pwd" | "recruitment" | "eta9089" | "i140" | "closed". */
  caseStatus?: string | null;
  /** The DOL number the sweep watches (any program); its live status is `liveStatus`. */
  caseNumber?: string | null;
  /** The per-step numbers, when the firm recorded them separately. */
  pwdCaseNumber?: string | null;
  eta9089CaseNumber?: string | null;
  /** The entered filing dates, `YYYY-MM-DD`. These drive the estimate. */
  pwdFilingDate?: string | null;
  pwdDeterminationDate?: string | null;
  eta9089FilingDate?: string | null;
  /** A PERM decision already recorded on the case (then it is not pending). */
  eta9089CertificationDate?: string | null;
  eta9089DenialDate?: string | null;
  /** DOL's live status for `caseNumber`, and whether it is a final decision. */
  liveStatus?: string | null;
  liveStatusIsFinal?: boolean | null;
  /** The day DOL's record says `caseNumber` was filed. */
  dolFiledOn?: string | null;
  /** The day the case's open RFI began, when known (rfiDayOf). */
  rfiDay?: RfiDay | null;
  /** The case holds a step after DOL (an I-140, an I-485, NVC): it waits on DOL no longer, so nothing is estimated. */
  pastDol?: boolean;
  today: string;
}

export type CaseStepResult =
  | {
      step: "perm";
      /** The filing date the PERM estimate ran from, `YYYY-MM-DD`. */
      filingDate: string;
      /** Where the case stands: DOL's live status when the watched number is a PERM one, else what the case itself says. */
      status: string | null;
      perm: AppCaseEstimateResult;
    }
  | {
      step: "pwd";
      filingDate: string;
      pwd: Extract<PwdDayEstimate, { kind: "estimate" }>;
    }
  | { step: null };

/** The saved case's fields the estimate reads. */
export interface CaseStepCase extends Omit<FiledInput, "caseBasis">, AuditFacts {
  caseStatus?: string | null;
  caseNumber?: string | null;
  pwdCaseNumber?: string | null;
  eta9089CaseNumber?: string | null;
  pwdFilingDate?: string | null;
  pwdDeterminationDate?: string | null;
  eta9089FilingDate?: string | null;
  eta9089CertificationDate?: string | null;
  eta9089DenialDate?: string | null;
  liveStatus?: string | null;
  liveStatusIsFinal?: boolean | null;
  /** ms: when the sweep saw the case move into its live status (never a first look); the RFI clock's start at RFI. */
  liveStatusChangedAt?: number | null;
  /** The day DOL's record says the watched number was filed. */
  dolFiledOn?: string | null;
  /** DOL's requests for information, as saved on the case. */
  rfiEntries?: readonly RfiDates[] | null;
  nvcSentDate?: string | null;
  nvcReceivedDate?: string | null;
  nvcCaseNumber?: string | null;
}

type RfiDates = Partial<Pick<RfiEntry, "receivedDate" | "responseDueDate" | "responseSubmittedDate">>;

/**
 * The day the case's open RFI began: the Eastern day the sweep saw DOL move it there (`liveStatusChangedAt`), the same
 * sighting the public case page reads from perm_case_events (rfiEnteredOn), else the day the request saved on the case
 * was received. A letter saved as the audit's too is the audit (auditAsOne), and an answered request is over. Null with
 * neither: a case first watched while already at its RFI has no known start, so the stage reading stands in rather than
 * a clock started on the wrong day.
 */
export function rfiDayOf(c: Pick<CaseStepCase, "liveStatus" | "liveStatusChangedAt" | "rfiEntries" | keyof AuditFacts>, today: string): RfiDay | null {
  if (c.liveStatus && canonicalStatus(c.liveStatus) === RFI_STATUS && typeof c.liveStatusChangedAt === "number" && c.liveStatusChangedAt > 0) {
    return { on: easternDay(c.liveStatusChangedAt), from: "record" };
  }
  const received = getActiveRfiEntry(auditAsOne(c).rfiEntries ?? [])?.receivedDate;
  return received && received <= today ? { on: received, from: "case" } : null;
}

/**
 * A saved case as the estimate takes it: the case page's DOL card and the green card home read one case the same way,
 * so they can't name different days. A case at RFI is dated from its own RFI day (rfiDayOf) by the RFI clock, as its
 * public page and the API date it.
 */
export function caseStepInputOf(c: CaseStepCase, corpus: AppCaseCorpus | null, today: string): CaseStepInput {
  return {
    corpus,
    caseStatus: c.caseStatus,
    caseNumber: c.caseNumber?.trim() || null,
    pwdCaseNumber: c.pwdCaseNumber,
    eta9089CaseNumber: c.eta9089CaseNumber,
    pwdFilingDate: c.pwdFilingDate,
    pwdDeterminationDate: c.pwdDeterminationDate,
    eta9089FilingDate: c.eta9089FilingDate,
    eta9089CertificationDate: c.eta9089CertificationDate,
    eta9089DenialDate: c.eta9089DenialDate,
    liveStatus: c.liveStatus,
    liveStatusIsFinal: c.liveStatusIsFinal,
    dolFiledOn: c.dolFiledOn,
    rfiDay: rfiDayOf(c, today),
    pastDol: pastDol(c),
    today,
  };
}

/**
 * The decision estimate for the step a saved case is waiting on. See the module
 * doc for the dispatch rules.
 */
export function caseStepEstimate(input: CaseStepInput): CaseStepResult {
  const { corpus, today } = input;
  if (!corpus) return { step: null };
  // A case the firm closed (withdrawn, abandoned, finished) waits on nothing, whatever dates it still holds; nor does
  // one already past DOL, its certification blank or not (a separate pending PERM on another case still shows).
  if (input.caseStatus === "closed" || input.pastDol) return { step: null };

  const watched = input.caseNumber?.trim() || null;
  const watchedProgram = watched ? programOf(watched) : null;

  const { perm: permFilingDate, pwd: pwdFilingDate } = dolFiledDays(input);

  const permLive = watchedProgram === "perm" ? input.liveStatus ?? null : null;

  // The PERM step: filed and (pending, or decided and worth showing the outcome).
  if (permFilingDate) {
    const decidedOnCase = !!(input.eta9089CertificationDate || input.eta9089DenialDate);
    // A status noted from DOL's record when the case was added carries no final flag of its own: read it from the status.
    const liveFinal = permLive != null && (input.liveStatusIsFinal === true || isFinalDolStatus(permLive));
    const isFinal = liveFinal || decidedOnCase;
    const status = permLive ?? (decidedOnCase ? (input.eta9089DenialDate ? "DENIED" : "CERTIFIED") : input.rfiDay?.from === "case" ? RFI_STATUS : null);
    const perm = appCaseEstimate({
      corpus,
      filingDate: permFilingDate,
      status,
      isFinal,
      rfiDay: input.rfiDay,
      today,
    });
    // Nothing to show (no date and no outcome worth a block): fall through.
    if (perm.estimate) return { step: "perm", filingDate: permFilingDate, status, perm };
  }

  // The PWD step: the wage request is filed, not yet determined, and the PERM
  // has not been filed (so the wage determination is what the case waits on).
  // A decided PERM, or one whose number gives no day, was filed too.
  const pwdDetermined = !!input.pwdDeterminationDate;
  if (!permFilingDate && !eta9089Filed(input) && pwdFilingDate && !pwdDetermined && corpus.pwdDay) {
    const pwd = estimatePwdDay({
      filingDate: pwdFilingDate,
      today,
      queue: corpus.pwdDay.queue,
      measuredRange: corpus.pwdDay.measuredRange,
    });
    if (pwd.kind === "estimate") return { step: "pwd", filingDate: pwdFilingDate, pwd };
  }

  return { step: null };
}
