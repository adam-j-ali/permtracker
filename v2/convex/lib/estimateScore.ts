/**
 * Scoring the estimates a person was shown for their own case's steps (PT-13): each shown window is kept once a week
 * (convex/estimateRecords.ts) and, once the step's decision is on the case, read against it. A decision inside the
 * window is a hit; before or after it, a miss by the days to the nearest edge. A step that met a request for evidence,
 * a request for information, an audit or a move to another USCIS office is an exception: scored apart, never counted against the normal estimate.
 * Only totals are ever published, never a case.
 */
import { daysBetween, namedRfeForm, type RfeEntryForm } from "./perm";

/** The steps an estimate dates, and the case fields that decide each one (the first set wins). */
export const DECIDED_BY: Readonly<Record<string, readonly string[]>> = {
  pwd: ["pwdDeterminationDate"],
  perm: ["eta9089CertificationDate", "eta9089DenialDate"],
  i140: ["i140ApprovalDate", "i140DenialDate"],
  i485: ["i485ApprovalDate", "i485DenialDate"],
  tpsDecision: ["i821ApprovalDate", "i821DenialDate"],
  tpsWorkPermit: ["eadApprovalDate"],
};

export const SCORED_STEPS = Object.keys(DECIDED_BY);

export interface EstimateShown {
  step: string;
  from: string;
  to: string;
  /** The Monday of the week it was shown, Eastern. */
  week: string;
}

export interface EstimateScore {
  outcome: "inside" | "early" | "late";
  /** Days from the decision to the window's nearest edge; 0 inside it. */
  missDays: number;
  /** The step met an RFE (or a notice of intent to deny, entered with them), an RFI, an audit or an office move after the estimate was shown. */
  exception: boolean;
  decidedOn: string;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: unknown): string | null => (typeof v === "string" && ISO.test(v) ? v : null);

/** The entries (RFE or RFI) received on or after the week the estimate was shown and by the decision. */
function metAfter(entries: unknown, from: string, to: string): boolean {
  if (!Array.isArray(entries)) return false;
  return entries.some((e) => {
    const got = day((e as { receivedDate?: unknown })?.receivedDate);
    return got !== null && got >= from && got <= to;
  });
}

/** The form each step's own requests for evidence are on. */
const RFE_STEP_FORM: Readonly<Record<string, RfeEntryForm>> = { i140: "I-140", i485: "I-485", tpsWorkPermit: "I-765" };

/**
 * The RFEs a step can meet: one naming its form only on that form's step, one naming none on the I-140's or the
 * I-485's (rfeForms.ts).
 */
function rfesFor(entries: unknown, step: string): unknown[] {
  const form = RFE_STEP_FORM[step];
  if (!form || !Array.isArray(entries)) return [];
  return entries.filter((e) => {
    const named = namedRfeForm(e as { form?: string | null });
    return named === form || (named === null && (form === "I-140" || form === "I-485"));
  });
}

/** A shown estimate against the case as it stands: its score once the step is decided, else null. */
export function scoreEstimate(shown: EstimateShown, c: Record<string, unknown>): EstimateScore | null {
  const fields = DECIDED_BY[shown.step];
  if (!fields) return null;
  const decidedOn = fields.map((f) => day(c[f])).find((d) => d !== null) ?? null;
  // A decision dated before the week it was shown was already known: nothing to score.
  if (!decidedOn || decidedOn < shown.week) return null;
  const outcome = decidedOn < shown.from ? "early" : decidedOn > shown.to ? "late" : "inside";
  const missDays = outcome === "early" ? daysBetween(decidedOn, shown.from) : outcome === "late" ? daysBetween(shown.to, decidedOn) : 0;
  const audit = shown.step === "perm" && typeof c.liveStatus === "string" && /audit/i.test(c.liveStatus);
  const moved = shown.step === "i485" ? day(c.i485TransferDate) : null;
  const exception =
    audit ||
    (moved !== null && moved >= shown.week && moved <= decidedOn) ||
    (shown.step === "perm" && metAfter(c.rfiEntries, shown.week, decidedOn)) ||
    metAfter(rfesFor(c.rfeEntries, shown.step), shown.week, decidedOn);
  return { outcome, missDays, exception, decidedOn };
}
