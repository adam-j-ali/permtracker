import "server-only";

import { readCases } from "@/lib/api/reads";
import { normaliseFlagCaseNumber } from "@/lib/flagCaseNumber";
import type { NumberStatusesPayload } from "@/lib/numberStatuses";

import { statusSinceOf } from "./searchStatusSince";
import { getReceiptsLastStatus } from "./uscisSample";

/**
 * Where a page of an account's own numbers stands in our copies of the agencies' records: DOL's status for a case
 * number with the day it was decided or moved there, and the last status our sample saw for a receipt. DOL and USCIS
 * are never asked. A number no read answered for is left out (NumberStatusesPayload).
 */
export async function readNumberStatuses(cases: readonly string[], receipts: readonly string[]): Promise<NumberStatusesPayload> {
  const [dol, seen] = await Promise.all([
    dolStatuses(cases),
    getReceiptsLastStatus(receipts).catch((e: unknown) => {
      console.error("[account-numbers] receipts couldn't be read", e);
      return null;
    }),
  ]);
  return { dol, receipts: seen ? Object.fromEntries(receipts.map((r) => [r, seen[r] ?? null])) : {} };
}

/** `readCases` names each number a failed read covers, so one table's fault leaves the others' numbers standing. */
async function dolStatuses(numbers: readonly string[]): Promise<NumberStatusesPayload["dol"]> {
  const refs = numbers.flatMap((n) => normaliseFlagCaseNumber(n) ?? []);
  if (refs.length === 0) return {};
  const answers = await readCases(refs);
  const held = refs.flatMap((r) => {
    const a = answers.get(r.caseNumber);
    return a?.ok ? [{ program: r.program, caseNumber: r.caseNumber, status: a.data.status, decided: a.data.decision?.decisionDate }] : [];
  });
  const since = await statusSinceOf(held);
  const out: NumberStatusesPayload["dol"] = {};
  for (const h of held) {
    out[h.caseNumber] = { status: h.status, since: typeof h.decided === "string" ? h.decided : (since.get(h.caseNumber)?.since ?? null) };
  }
  for (const r of refs) {
    const a = answers.get(r.caseNumber);
    if (a && !a.ok && a.code === "not_found") out[r.caseNumber] = null;
  }
  return out;
}
