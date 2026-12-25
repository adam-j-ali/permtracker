/**
 * Which step figures a case is dated from (src/lib/caseStepFigures.ts buildStepFigures): the one rule the case page and
 * the home ask /api/step-estimates by (src/hooks/useStepFigures.ts), the route answers by, and the Monday email reads
 * for each road (convex/scheduledJobs.ts), so a screen and the email never date a case from different people. Plain,
 * with relative imports, so Convex loads it too.
 */
import type { ReportedGroup } from "./reportedSummary";
import { officeByCode } from "./uscisOffices";

/** What a page asks for, from a case: its field office's USCIS code and its basis, each only when it's well formed. */
export function stepFiguresQuery(office: unknown, basis: unknown): { office?: string; basis?: string } {
  const code = typeof office === "string" && /^[A-Za-z]{3}$/.test(office.trim()) ? office.trim().toUpperCase() : "";
  const kind = typeof basis === "string" && /^[a-z0-9]{2,12}$/.test(basis) ? basis : "";
  return { ...(code ? { office: code } : {}), ...(kind ? { basis: kind } : {}) };
}

/** Which figures a request is answered with: whose reports date the case, and its field office. */
export interface StepFiguresRequest {
  /** Null for a basis no reports are held for. */
  reported: ReportedGroup | null;
  /** A known field office, whose own figures come along; null with none asked or a code the office list doesn't know. */
  office: { code: string; name: string } | null;
  /**
   * USCIS's quarterly counts a road's step shows beside its estimate: a naturalization road's field office's N-400s, a
   * DACA road's I-821D median, or a family road's I-130 medians; null for every other road.
   */
  quarterly: "n400" | "daca" | "family" | null;
}

/**
 * A request's figures. People's reports are kept by basis: a family case is dated from family cases, an employment
 * case (or one that doesn't say) from employment cases, and any other basis (asylum, TPS...) from no one's, since none
 * are held for it. An office counts only when the office list knows its code.
 */
export function stepFiguresRequest(q: { office?: string | null; basis?: string | null }): StepFiguresRequest {
  const code = q.office?.trim().toUpperCase() ?? "";
  const known = /^[A-Z]{3}$/.test(code) ? officeByCode(code) : undefined;
  const basis = q.basis ?? "employment";
  return {
    reported: basis === "family" ? "family" : basis === "employment" ? "employment" : null,
    office: known ? { code: known.code, name: known.name } : null,
    quarterly: basis === "n400" || basis === "daca" || basis === "family" ? basis : null,
  };
}

/** A saved case's request: what its pages ask for, answered as the route answers it. */
export const stepFiguresRequestOf = (c: { i485FieldOffice?: unknown; caseBasis?: unknown }): StepFiguresRequest =>
  stepFiguresRequest(stepFiguresQuery(c.i485FieldOffice, c.caseBasis));
