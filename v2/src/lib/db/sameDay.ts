import "server-only";

import { cache } from "react";

import { parseCaseNumber } from "@/lib/permCaseNumber";
import { assembleSameDay, codesOn, dayKey, type SameDay, type SameDayCase } from "@/lib/sameDay";
import { rows } from "@/lib/db/client";

/** Every PERM office code DOL issues numbers under. */
const PERM_OFFICES = ["G-100", "G-200", "G-300", "G-400"] as const;

/**
 * The PERM cases filed on the same day as `caseNumber`, from our copy of DOL's
 * status records.
 *
 * Eight primary-key range reads (one per office code and day code), each bounded to one
 * day's serials: a few hundred rows in all, never a scan. `~` sorts after
 * every digit, so `<prefix>~` closes the range.
 */
export const getSameDay = cache(async (caseNumber: string): Promise<SameDay | null> => {
  const key = dayKey(caseNumber);
  const parsed = parseCaseNumber(caseNumber);
  if (!key || !parsed) return null;
  const all: SameDayCase[] = [];
  const readCode = async (code: string, codeDay: string) => {
    for (const office of PERM_OFFICES) {
      const prefix = `${office}-${code}-`;
      const got = await rows<{ case_number: string; current_status: string | null; employer_name: string | null; filing_date: string | null }>(
        `SELECT case_number, current_status, employer_name, filing_date FROM perm_case_status
          WHERE case_number >= ? AND case_number < ?`,
        [prefix, `${prefix}~`],
      );
      for (const r of got) {
        all.push({ caseNumber: r.case_number, status: r.current_status, employerName: r.employer_name, filedOn: r.filing_date ?? codeDay });
      }
    }
  };
  await readCode(key.code, parsed.filingDate);
  if (all.length === 0) return null;
  // The case's own day, which its number can be a day past (one filed in the evening), then the other code that day used.
  const day = all.find((c) => c.caseNumber === parsed.caseNumber)?.filedOn ?? parsed.filingDate;
  for (const code of codesOn(day)) if (code !== key.code) await readCode(code, day);
  return assembleSameDay(parsed.caseNumber, day, all);
});
