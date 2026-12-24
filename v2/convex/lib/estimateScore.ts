/**
 * Scoring the estimates a person was shown for their own case's steps (PT-13): each shown window is kept once a week
 * (convex/estimateRecords.ts) and, once the step's decision is on the case, read against it. A decision inside the
 * window is a hit; before or after it, a miss by the days to the nearest edge. A step that met a request for evidence,
 * a request for information, an audit, a denial later reversed or a move to another USCIS office is an exception: scored
 * apart, never counted against the normal estimate.
 * Only totals are ever published, never a case.
 */
import { daysBetween, namedRfeForm, type RfeEntryForm } from "./perm";

/**
 * The steps whose shown estimate is scored, and the case fields that decide each one (the first set wins). A DACA,
 * naturalization, O-1, OPT, K-1, I-751 or H-4 road's step is dated too but isn't scored: the Privacy Policy names what
 * those cases' dates are used for, and scoring isn't among it. No step is dated past a consulate's interview, so a
 * 221(g), which follows one, has no estimate to set apart.
 */
export const DECIDED_BY: Readonly<Record<string, readonly string[]>> = {
  pwd: ["pwdDeterminationDate"],
  perm: ["eta9089CertificationDate", "eta9089DenialDate"],
  i130: ["i130ApprovalDate", "i130DenialDate"],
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
  /** The step met an RFE (or a notice of intent to deny, entered with them), an RFI, an audit, a reversed denial or an office move after the estimate was shown. */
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
const RFE_STEP_FORM: Readonly<Record<string, RfeEntryForm>> = {
  i130: "I-130",
  i140: "I-140",
  i485: "I-485",
  tpsDecision: "I-821",
  tpsWorkPermit: "I-765",
};

/** The steps a request naming no form can be on: entered before requests named one, it's the petition's or the I-485's. */
const UNNAMED_ON: ReadonlySet<string> = new Set(["i130", "i140", "i485"]);

/**
 * The RFEs a step can meet: one naming its form only on that form's step, one naming none on a petition's or the
 * I-485's (rfeForms.ts).
 */
function rfesFor(entries: unknown, step: string): unknown[] {
  const form = RFE_STEP_FORM[step];
  if (!form || !Array.isArray(entries)) return [];
  return entries.filter((e) => {
    const named = namedRfeForm(e as { form?: string | null });
    return named === form || (named === null && UNNAMED_ON.has(step));
  });
}

/**
 * Whether the step met something its estimate never dated, from the week it was shown to `until` (the decision's day,
 * or today on a step still waiting).
 */
export function metException(shown: EstimateShown, c: Record<string, unknown>, until: string): boolean {
  const perm = shown.step === "perm";
  const during = (v: unknown) => {
    const d = day(v);
    return d !== null && d >= shown.week && d <= until;
  };
  // DOL's status reads CERTIFIED or DENIED by the time a decision is on the case, so the audit letter's own day says it.
  const audit = perm && (during(c.eta9089AuditDate) || (typeof c.liveStatus === "string" && /audit/i.test(c.liveStatus)));
  // Certified after a denial: the day is the end of a reconsideration or an appeal, which the estimate never dated.
  const reversed = perm && day(c.eta9089CertificationDate) !== null && during(c.eta9089DenialDate);
  return (
    audit ||
    reversed ||
    (shown.step === "i485" && during(c.i485TransferDate)) ||
    (perm && metAfter(c.rfiEntries, shown.week, until)) ||
    metAfter(rfesFor(c.rfeEntries, shown.step), shown.week, until)
  );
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
  return { outcome, missDays, exception: metException(shown, c, decidedOn), decidedOn };
}
