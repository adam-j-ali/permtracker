/**
 * What the case search's results table sorts and filters by. A plain module: the table draws its headers from these
 * columns and /api/case-search pages its answer with them, so a sort is one rule on both sides.
 */
import { PROGRAM_LABEL, type ChangeProgram } from "@/lib/changeProgram";
import type { UnifiedCase } from "@/lib/db/unifiedSearch";
import { seasonalForm } from "@/lib/seasonalForms";
import type { SortColumn } from "@/lib/tableSort";
import { comparableWage } from "@/lib/wageFormat";

import type { ListSpec } from "./serverList";

/** A row's program, naming the seasonal form ("H-2A job order") where the number says which. */
export function rowProgramLabel(r: { program: ChangeProgram; caseNumber: string }): string {
  return (r.program === "seasonal" ? seasonalForm(r.caseNumber)?.label : undefined) ?? PROGRAM_LABEL[r.program];
}

/**
 * The sortable columns. `descFirst` on the date, money and duration columns:
 * those are read newest-first and highest-first, and defaulting them to
 * ascending makes the first click on each feel like a bug.
 */
export const CASE_SEARCH_COLUMNS: SortColumn<UnifiedCase>[] = [
  { key: "program", label: "Program", get: (r) => rowProgramLabel(r) },
  { key: "status", label: "Status", get: (r) => r.status },
  { key: "employer", label: "Employer", get: (r) => r.employerName },
  { key: "title", label: "Job title", get: (r) => r.jobTitle },
  { key: "occupation", label: "Occupation", get: (r) => r.socTitle },
  { key: "state", label: "State", get: (r) => r.state },
  { key: "firm", label: "Law firm", get: (r) => r.firmName },
  { key: "wage", label: "Wage", descFirst: true, get: (r) => comparableWage(r.wage, r.wageUnit) },
  { key: "filed", label: "Filed", descFirst: true, get: (r) => r.filedOn },
  { key: "decided", label: "Decided", descFirst: true, get: (r) => r.decidedOn },
  { key: "days", label: "Days", descFirst: true, get: (r) => r.days },
];

/** The table's stage choice ("All", "Still open", "Decided") travels as `f-stage`, apart from the search's `stage`. */
export type ResultStage = "all" | "pending" | "decided";

/**
 * The results table: every column sorts, and the one filter is whether a case is still open or decided. The search
 * itself is the route's (its `q` and every box), so the table has no search of its own.
 */
export const CASE_SEARCH_SPEC: ListSpec<UnifiedCase> = {
  sorts: Object.fromEntries(CASE_SEARCH_COLUMNS.map((c) => [c.key, c.get])),
  facets: { stage: (r) => (r.isFinal ? "decided" : "pending") },
};

/** The table parameters a results page adds to a search, which the search itself never reads. */
export const RESULT_PAGE_PARAMS = ["sort", "dir", "offset", "f-stage"] as const;
