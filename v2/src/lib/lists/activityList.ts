/**
 * The two tables of /perm-decision-activity, what they sort, filter and search by: the cases our daily check saw
 * change (/api/case-changes) and the cases DOL's files say it decided (/api/decided-cases). A plain module: the
 * tables draw their headers from these columns and the routes page with them, so a sort is one rule on both sides.
 */
import { PROGRAM_LABEL } from "@/lib/changeProgram";
// One line, deliberately: no-server-only-in-client.test.ts checks each import line on its own.
import type { CaseChange } from "@/lib/db/changes";
import type { DecidedCase } from "@/lib/db/decidedDays";
import { DECIDED_FILTER_FIELDS, applyDecidedFilters, type DecidedFilters } from "@/lib/decidedFilter";
import type { SortColumn } from "@/lib/tableSort";
import { comparableWage } from "@/lib/wageFormat";

import { FACET_VALUE_MAX, type ListSpec } from "./serverList";

/** Every column the change table sorts on. */
export const CHANGE_COLUMNS: SortColumn<CaseChange>[] = [
  { key: "case", label: "Case", get: (r) => r.caseNumber },
  { key: "to", label: "Changed to", get: (r) => r.toStatus },
  { key: "program", label: "Program", get: (r) => PROGRAM_LABEL[r.program], fold: "tablet" },
  { key: "employer", label: "Employer", get: (r) => r.employerName, fold: "tablet" },
  { key: "title", label: "Job title", get: (r) => r.jobTitle, fold: "tablet" },
  { key: "filed", label: "Filed", descFirst: true, get: (r) => r.filingDate, fold: "tablet" },
  { key: "from", label: "Changed from", get: (r) => r.fromStatus, fold: "tablet" },
];

/** The same columns with the day first, for a range of days: a row's day is part of what it says. */
export const CHANGE_COLUMNS_WITH_DAY: SortColumn<CaseChange>[] = [
  { key: "seen", label: "Seen", descFirst: true, get: (r) => r.observedOn, fold: "tablet" },
  ...CHANGE_COLUMNS,
];

/** Every column the decided table sorts on. */
export const DECIDED_COLUMNS: SortColumn<DecidedCase>[] = [
  { key: "case", label: "Case", get: (r) => r.caseNumber },
  { key: "program", label: "Program", get: (r) => PROGRAM_LABEL[r.program], fold: true },
  { key: "decided", label: "Decided", descFirst: true, get: (r) => r.decidedOn, fold: true },
  { key: "employer", label: "Employer", get: (r) => r.employerName, fold: true },
  { key: "title", label: "Job title", get: (r) => r.jobTitle, fold: true },
  { key: "soc", label: "Occupation", get: (r) => r.socTitle ?? r.socCode, fold: true },
  { key: "state", label: "State", get: (r) => r.state, fold: true },
  { key: "city", label: "City", get: (r) => r.worksiteCity, fold: true },
  { key: "wage", label: "Wage", descFirst: true, get: (r) => comparableWage(r.wage, r.wageUnit), fold: true },
  { key: "firm", label: "Law firm", get: (r) => r.attorneyName, fold: true },
  { key: "citizenship", label: "Citizenship", get: (r) => r.citizenship, fold: true },
  { key: "visa", label: "Visa", get: (r) => r.visaClass, fold: true },
  { key: "education", label: "Education", get: (r) => r.education, fold: true },
  { key: "status", label: "Outcome", get: (r) => r.status },
];

function sortsOf<T>(columns: SortColumn<T>[]): ListSpec<T>["sorts"] {
  return Object.fromEntries(columns.map((c) => [c.key, c.get]));
}

/**
 * The change feed: the program, the status a case moved from and the one it moved to are filters; the search reads
 * the case number, the employer and the job title, each on its own; "did you mean" offers the day's employers.
 */
export const CHANGE_SPEC: ListSpec<CaseChange> = {
  sorts: sortsOf(CHANGE_COLUMNS_WITH_DAY),
  facets: { program: (r) => r.program, from: (r) => r.fromStatus, to: (r) => r.toStatus },
  searchFields: (r) => [r.caseNumber, r.employerName, r.jobTitle],
  suggestText: (r) => r.employerName,
  suggestWithFilters: true,
};

/**
 * The decided panel's filters travel as `d-<filter>` and its wage bounds as `d-wmin` and `d-wmax`: apart from the
 * route's own `state`, `firm` and the rest, which narrow what's read from the database, not what's shown of it.
 */
export const DECIDED_PARAM_PREFIX = "d-";
export const DECIDED_WAGE_PARAMS = { min: "d-wmin", max: "d-wmax" } as const;

/** Every name the panel's filters travel under: the route's parameters, and the page's address beside them. */
export const DECIDED_FILTER_PARAMS: readonly string[] = [
  ...DECIDED_FILTER_FIELDS.map((d) => `${DECIDED_PARAM_PREFIX}${d.key}`),
  DECIDED_WAGE_PARAMS.min,
  DECIDED_WAGE_PARAMS.max,
];

/** The panel's filters as the route's parameters. */
export function decidedFilterParams(f: DecidedFilters): Record<string, string> {
  const out: Record<string, string> = {};
  for (const d of DECIDED_FILTER_FIELDS) {
    const v = f[d.key];
    if (v) out[`${DECIDED_PARAM_PREFIX}${d.key}`] = v;
  }
  if (f.wageMin !== undefined) out[DECIDED_WAGE_PARAMS.min] = String(f.wageMin);
  if (f.wageMax !== undefined) out[DECIDED_WAGE_PARAMS.max] = String(f.wageMax);
  return out;
}

/**
 * The panel's filters read back from those names, by the route and by the page from its address alike: one rule, so
 * a link opens the panel on exactly the rows the route then answers with. A value is trimmed and one past the route's
 * length cap is no filter; a wage bound counts only as a number.
 */
export function decidedFiltersFrom(get: (name: string) => string | null | undefined): DecidedFilters {
  const read = (name: string) => {
    const v = (get(name) ?? "").trim();
    return v.length <= FACET_VALUE_MAX ? v : "";
  };
  const f: DecidedFilters = {};
  for (const d of DECIDED_FILTER_FIELDS) {
    const v = read(`${DECIDED_PARAM_PREFIX}${d.key}`);
    if (v) f[d.key] = v;
  }
  const minRaw = read(DECIDED_WAGE_PARAMS.min);
  const maxRaw = read(DECIDED_WAGE_PARAMS.max);
  if (minRaw && Number.isFinite(Number(minRaw))) f.wageMin = Number(minRaw);
  if (maxRaw && Number.isFinite(Number(maxRaw))) f.wageMax = Number(maxRaw);
  return f;
}

/** The panel's filters for an address: every one of its names, a filter that isn't set clearing its own. */
export function decidedFilterPatch(f: DecidedFilters): Record<string, string | null> {
  const set = decidedFilterParams(f);
  return Object.fromEntries(DECIDED_FILTER_PARAMS.map((name) => [name, set[name] ?? null]));
}

function decidedRefine(rows: DecidedCase[], extra: Readonly<Record<string, string>>): DecidedCase[] {
  return applyDecidedFilters(rows, decidedFiltersFrom((name) => extra[name]));
}

/**
 * The decided feed: the program and the outcome are filters, and every published field the panel offers
 * (`DECIDED_FILTER_FIELDS`, the wage bounds) narrows through `applyDecidedFilters`, the panel's own rule. The search
 * reads the case number, the employer, the job title, the occupation and the state, each on its own.
 */
export const DECIDED_SPEC: ListSpec<DecidedCase> = {
  sorts: sortsOf(DECIDED_COLUMNS),
  facets: { program: (r) => r.program, status: (r) => r.status },
  searchFields: (r) => [r.caseNumber, r.employerName, r.jobTitle, r.socTitle, r.state],
  suggestText: (r) => r.employerName,
  suggestWithFilters: true,
  extraParams: DECIDED_FILTER_PARAMS,
  refine: decidedRefine,
};
