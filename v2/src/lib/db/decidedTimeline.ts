import "server-only";

import type { DecidedRecord } from "@/lib/decidedTimeline";

import { typicalEmployerSize, SIZE_SAMPLE, type EmployerSize, type EmployerSizeRow } from "@/lib/employerSize";

import { one, rows } from "./client";
import { finiteNumberOrNull, nonBlankString } from "@convex/lib/readValues";

/**
 * One decided case's own dates from DOL's current published file, joined to the wage request it
 * names. perm_cases only: DOL's older files print the recruitment dates under other column names, and
 * scripts/ingest_perm_history.py hasn't loaded them; an older case's wage request is `olderPwd` (permCaseDetail.ts).
 * Null when the file doesn't hold the case.
 */
export interface DecidedTimelineRead {
  record: DecidedRecord;
  /** What the employer put on the application: its headcount and the year it began. */
  employer: { employees: number | null; since: number | null };
}

/** The employer's headcount and founding year as typed on a form; 0 employees is its own answer, a year before 1700 a slip. */
function employerFacts(payroll: unknown, year: unknown): DecidedTimelineRead["employer"] {
  const employees = finiteNumberOrNull(payroll);
  const since = finiteNumberOrNull(year);
  return { employees: employees !== null && employees >= 0 ? employees : null, since: since && since >= 1700 ? since : null };
}

export async function getDecidedTimeline(caseNumber: string): Promise<DecidedTimelineRead | null> {
  const r = await one<Record<string, unknown>>(
    `SELECT p.received_date, p.decision_date, p.status, p.job_order_start, p.job_order_end,
            p.paper1, p.ad1, p.paper2, p.ad2, p.sunday_edition, p.ad_type, p.recr_steps, p.pwd_number, p.emp_payroll, p.emp_year,
            w.case_number AS pwd_case, w.received_date AS pwd_filed, w.determined_on, w.decision_date AS pwd_decided,
            w.wage_level, w.wage AS pwd_wage, w.wage_unit AS pwd_unit, w.pw_expires
       FROM perm_cases p LEFT JOIN pwd_cases w ON w.case_number = p.pwd_number
      WHERE p.case_number = ?`,
    [caseNumber],
  );
  if (!r) return null;
  const pwdCase = nonBlankString(r.pwd_case);
  return {
    record: {
      receivedDate: nonBlankString(r.received_date),
      decisionDate: nonBlankString(r.decision_date),
      status: nonBlankString(r.status),
      jobOrderStart: nonBlankString(r.job_order_start),
      jobOrderEnd: nonBlankString(r.job_order_end),
      paper1: nonBlankString(r.paper1),
      ad1: nonBlankString(r.ad1),
      paper2: nonBlankString(r.paper2),
      ad2: nonBlankString(r.ad2),
      sundayEdition: nonBlankString(r.sunday_edition),
      secondAdType: nonBlankString(r.ad_type),
      recrSteps: nonBlankString(r.recr_steps),
      pwd: pwdCase
        ? {
            number: pwdCase,
            filed: nonBlankString(r.pwd_filed),
            // The first determination; DOL's newest decision date where the file predates the column.
            determined: nonBlankString(r.determined_on) ?? nonBlankString(r.pwd_decided),
            level: nonBlankString(r.wage_level),
            // The wage request's file prints the determined wage in `wage`; `pw_*` is the LCA file's column set.
            wage: finiteNumberOrNull(r.pwd_wage),
            unit: nonBlankString(r.pwd_unit),
            expires: nonBlankString(r.pw_expires),
          }
        : null,
    },
    employer: employerFacts(r.emp_payroll, r.emp_year),
  };
}

/** A decided PERM that names a wage request: the link back from the wage request's own page. */
export interface PermNamingPwd {
  caseNumber: string;
  status: string;
  decisionDate: string | null;
}

/**
 * The decided PERM cases in DOL's published file that name this wage request, newest first, on
 * `idx_pc_pwd_number`. A pending PERM's live record doesn't name its wage request, so an empty
 * answer means no decided PERM names it yet, never that none was filed.
 */
export async function getPermsNamingPwd(pwdNumber: string): Promise<PermNamingPwd[]> {
  const got = await rows<Record<string, unknown>>(
    "SELECT case_number, status, decision_date FROM perm_cases WHERE pwd_number = ? ORDER BY decision_date DESC LIMIT 5",
    [pwdNumber],
  );
  return got.flatMap((r) => {
    const caseNumber = nonBlankString(r.case_number);
    const status = nonBlankString(r.status);
    return caseNumber && status ? [{ caseNumber, status, decisionDate: nonBlankString(r.decision_date) }] : [];
  });
}

/**
 * What an employer put on its newest decided PERM application: its headcount and the year it
 * began. On `idx_pc_emp_dec`, newest first, so it reads back only as far as the first application
 * that filled them in. Null when none did.
 */
export async function getEmployerSize(slug: string): Promise<(EmployerSize & { asOf: string | null }) | null> {
  const found = await rows<EmployerSizeRow & { decision_date: unknown }>(
    `SELECT emp_payroll, emp_year, decision_date FROM perm_cases
      WHERE employer_slug = ? AND (emp_payroll IS NOT NULL OR emp_year IS NOT NULL)
      ORDER BY decision_date DESC LIMIT ${SIZE_SAMPLE}`,
    [slug],
  );
  const size = typicalEmployerSize(found);
  return size ? { ...size, asOf: nonBlankString(found[0]?.decision_date) } : null;
}
