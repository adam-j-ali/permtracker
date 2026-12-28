/** Many case numbers at once, for /v1/cases/batch and get_case's caseNumbers. */
import "server-only";

import { SITE_URL } from "@/lib/constants/site";

import { CASE_BATCH_MAX, batchEntries, type BatchAsked, type CaseBatch } from "./caseBatchShape";
import { caseAsked, readCases, type ReadResult } from "./reads";

export const BATCH_SOURCE = "U.S. Department of Labor, FLAG case status (flag.dol.gov) and OFLC disclosure files";
/** How much of what was sent an entry repeats back: the longest a case number may be. */
const ASKED_MAX = 40;

/** Each number as it was sent, and the distinct case numbers among them: what gets read and charged. */
export function askedNumbers(numbers: readonly string[]) {
  const asked = numbers.map((raw): BatchAsked => {
    const got = caseAsked(raw);
    return { asked: raw.slice(0, ASKED_MAX), ...(got.ok ? { ref: got.ref, refusal: null } : { ref: null, refusal: got }) };
  });
  const refs = [...new Map(asked.flatMap((a) => (a.ref ? [[a.ref.caseNumber, a.ref] as const] : []))).values()];
  return { asked, refs };
}

/** The case numbers in one argument, however they were separated. */
export const caseNumbersIn = (v: string | number | undefined) => String(v ?? "").split(/[\s,;"'[\]]+/).filter(Boolean);

/** Why a list is too short or too long to read, or null. Asked before anything is charged. */
export const listRefusal = (numbers: readonly string[]) =>
  numbers.length < 1 || numbers.length > CASE_BATCH_MAX ? `Send 1 to ${CASE_BATCH_MAX} case numbers in caseNumbers.` : null;

/** get_case with caseNumbers: each number answered as /v1/cases/batch answers it. */
export async function readCaseList(sent: string | number | undefined): Promise<ReadResult<CaseBatch>> {
  const numbers = caseNumbersIn(sent);
  const refusal = listRefusal(numbers);
  if (refusal) return { ok: false, status: 400, code: "bad_request", message: refusal };
  const { asked, refs } = askedNumbers(numbers);
  const answers = await readCases(refs);
  const unread = [...answers.values()].filter((r) => !r.ok && r.status === 503).length;
  return {
    ok: true,
    data: { cases: batchEntries(asked, answers), counted: refs.length - unread },
    meta: { source: BATCH_SOURCE, asOf: null, url: `${SITE_URL}/perm-case-status` },
  };
}
