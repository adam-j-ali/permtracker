import { PWD_VISA_CLASS } from "@/lib/changeProgram";
import { PWD_NUMBER_RE } from "@/lib/flagCaseNumber";
import { pwdOwnSql } from "@/lib/wageRequestRanges";
import "server-only";
import { makeFlagProgram, type FlagSummary } from "./flagCases";

export type {
  FlagDisclosedRow as PwdDisclosedRow,
  FlagDisclosureSummary as PwdDisclosureSummary,
  FlagCaseRow as PwdCaseRow,
  FlagListPage as PwdListPage,
  FlagMonth as PwdMonth,
  FlagSummary as PwdSummary,
  FlagKind as PwdKind,
  FlagVisaScope as PwdVisaScope,
  SearchFlagArgs as SearchPwdArgs,
  ListFlagArgs as ListPwdArgs,
} from "./flagCases";
export {
  FLAG_DEFAULT_ITEMS as PWD_DEFAULT_ITEMS,
  FLAG_KINDS as PWD_KINDS,
  FLAG_MAX_ITEMS as PWD_MAX_ITEMS,
  isFlagKind as isPwdKind,
  parseFlagSummaryDoc as parsePwdSummaryDoc,
} from "./flagCases";

/**
 * Prevailing wage requests (ETA-9141), the step before the PERM.
 *
 * Built from the shared FLAG-program factory; see flagCases.ts for why the
 * programs are separate tables and one read layer. The 9141 is also filed
 * for H-1B and H-2B wages, so every list here is PERM-only unless asked
 * otherwise: a PERM tracker showing an H-1B wage request under an employer
 * is a wrong answer that looks like a right one.
 */

/** Must stay identical to PROGRAMS["pwd"]["final"] in scripts/ingest_pwd_status_direct.py. */
export const PWD_FINAL_STATUSES: ReadonlySet<string> = new Set([
  "DETERMINATION ISSUED",
  "REDETERMINATION AFFIRMED",
  "REDETERMINATION MODIFIED",
  "WITHDRAWN",
  "DENIED",
  "RETURNED UNPROCESSED",
  "CENTER DIRECTOR REVIEW AFFIRMED DETERMINATION",
  "CENTER DIRECTOR REVIEW MODIFIED DETERMINATION",
  // The Board's decisions are the last administrative word (20 CFR 656.26).
  "BALCA AFFIRMED",
  "BALCA OVERTURNED",
  "BALCA DISMISSED",
]);

export const PWD_DISCOVERY_SOURCE = "flag.dol.gov/recaptcha/caseStatus (DOL, via lookup)";

export const pwd = makeFlagProgram({
  key: "pwd",
  table: "pwd_case_status",
  // P-100 and P-200 to P-203 (PERM, H-1B, H-1B1 and E-3 jobs); P-400 and P-500 (H-2B and CW-1) are seasonalCases.ts's.
  numberRe: PWD_NUMBER_RE,
  finalStatuses: PWD_FINAL_STATUSES,
  filedByTime: true,
  docKey: "pwd_live_summary",
  discoverySource: PWD_DISCOVERY_SOURCE,
  budgetPrefix: "pwd_discovery_budget_",
  defaultVisaType: PWD_VISA_CLASS,
  // DOL's quarterly PW file: the determination itself, wage included.
  disclosureTable: "pwd_cases",
  disclosureDocKey: "flag_disclosure_summary_pw",
  defaultVisaClass: PWD_VISA_CLASS,
  byKindIndex: { live: "pwd_case_status_emp_kind", disclosed: "pwd_cases_emp_kind" },
  // The file's H-2B and CW-1 wage requests are the seasonal programs', even when every visa is asked for.
  disclosureOwn: pwdOwnSql,
});

export const normalisePwdCaseNumber = pwd.normalise;
export const isPwdCaseNumber = pwd.isNumber;
export const lookupPwdCase = pwd.lookup;
export const lookupPwdCaseOutcome = pwd.lookupOutcome;
export const searchPwdCases = pwd.search;
export const listPwdCases = pwd.list;
export const getPwdSummary = pwd.getSummary;
export const lookupPwdDetermination = pwd.lookupDisclosed;
export const searchPwdDeterminations = pwd.searchDisclosed;
export const getPwdDisclosureSummary = pwd.getDisclosureSummary;

/**
 * The summary as PERM wage requests alone, when the doc carries its PERM block: the pages about PERM count these,
 * and say how many H-1B, H-1B1 and E-3 requests wait apart. An older doc without the block is used whole.
 */
export function permScope(
  s: FlagSummary | null,
): (FlagSummary & { otherFormsPending: number | null }) | null {
  if (!s) return null;
  if (!s.perm) return { ...s, otherFormsPending: null };
  return {
    ...s,
    total: s.perm.total,
    pending: s.perm.pending,
    decided: s.perm.decided,
    byMonth: s.perm.byMonth,
    otherFormsPending: Math.max(0, s.pending - s.perm.pending),
  };
}

/**
 * PERM wage requests waiting, the one count every page shows: the PERM block, or on a doc written before it, the
 * P-100 requests, and only then the whole table.
 */
export function permPending(s: FlagSummary | null | undefined): number | null {
  if (!s) return null;
  return s.perm?.pending ?? s.pendingByPrefix?.["P-100"] ?? s.pending;
}
