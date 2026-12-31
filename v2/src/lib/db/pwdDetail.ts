import "server-only";

import { softFail } from "@/lib/softRead";
import { rows } from "./client";
import { textOrNull } from "@convex/lib/readValues";

/**
 * The parts of a decided wage request DOL's file prints that the shared disclosed-row reader leaves out, because
 * the LCA and seasonal tables don't carry them: the level DOL set, its own expiration date and determination day,
 * the job's requirements as the request stated them (and the alternative ones), the ACWIA flag, and the worksite city
 * and industry, so either read fills a field the other lacks.
 * One keyed read by case number; null when the file holds no such row, and a failed read is null too, so the page
 * keeps what the shared reader gave.
 */
export interface PwdDetail {
  level: string | null;
  /** DOL's file's date, a day before the determination's own on 99.8% of rows: never shown as the expiry. */
  expires: string | null;
  determinedOn: string | null;
  education: string | null;
  experienceMonths: number | null;
  altEducation: string | null;
  altExperienceMonths: number | null;
  /** ACWIA: an institution of higher education or a related nonprofit, which DOL prices on a separate survey. */
  acwia: string | null;
  worksiteCity: string | null;
  naics: string | null;
}

const int = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

export async function getPwdDetail(caseNumber: string): Promise<PwdDetail | null> {
  return readPwdDetail(caseNumber).catch(softFail("pwdDetail.read", null));
}

/** The same read for a caller that has to tell a failed read from a row that isn't there: it throws. */
export async function readPwdDetail(caseNumber: string): Promise<PwdDetail | null> {
  const got = await rows<Record<string, unknown>>(
    `SELECT wage_level, pw_expires, determined_on, req_education, req_experience_months, alt_education,
            alt_experience_months, acwia, acwia_kind, worksite_city, naics
       FROM pwd_cases WHERE case_number = ? LIMIT 1`,
    [caseNumber],
  );
  const r = got[0];
  if (!r) return null;
  const acwia = textOrNull(r.acwia);
  return {
    level: textOrNull(r.wage_level),
    expires: textOrNull(r.pw_expires)?.slice(0, 10) ?? null,
    determinedOn: textOrNull(r.determined_on)?.slice(0, 10) ?? null,
    education: textOrNull(r.req_education),
    experienceMonths: int(r.req_experience_months),
    altEducation: textOrNull(r.alt_education),
    altExperienceMonths: int(r.alt_experience_months),
    acwia: acwia && /^(y|yes|true|1)$/i.test(acwia) ? textOrNull(r.acwia_kind) ?? "Yes" : null,
    worksiteCity: textOrNull(r.worksite_city),
    naics: textOrNull(r.naics),
  };
}
