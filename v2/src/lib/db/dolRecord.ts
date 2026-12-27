import "server-only";

import { easternDay } from "@convex/lib/time";
import { lookupCase } from "@/lib/db/caseLookup";
import { one } from "@/lib/db/client";
import { lookupLcaCaseOutcome, lookupLcaDisclosed, readLcaPay } from "@/lib/db/lcaCases";
import { lookupPwdCaseOutcome, lookupPwdDetermination } from "@/lib/db/pwdCases";
import { readPwdDetail } from "@/lib/db/pwdDetail";
import { lookupSeasonalCaseOutcome, lookupSeasonalRecord } from "@/lib/db/seasonalCases";
import { appealOf, wageRequestFileFacts, type DolCarried } from "@/lib/dolCarried";
import { parseCaseNumber } from "@/lib/permCaseNumber";
import type { DolRecordAnswer } from "@/lib/dolRecordAnswer";
import { flagFilingDay } from "@convex/lib/filingDay";
import { isSeasonalApplication } from "@/lib/seasonalForms";
import { softFail } from "@/lib/softRead";

/**
 * DOL's public record for one tidied, upper-cased number a case can be filled from (fillsFromDol), read the way the
 * public case page reads it. With no record yet, the day DOL's number itself carries stands in as the filing day and
 * `fromDol` is false. Never asks DOL live, and a failed read throws. Used by /api/my-road/record and the assistant.
 */
export async function readDolRecord(caseNumber: string): Promise<DolRecordAnswer> {
  const isLca = /^I-20[0-3]-\d{5}-\d+$/.test(caseNumber);
  const isSeasonal = isSeasonalApplication(caseNumber);
  const fromNumber = flagFilingDay(caseNumber, null, parseCaseNumber(caseNumber)?.filingDate);
  let record: DolCarried = { caseNumber };
  let pay: DolRecordAnswer["pay"] = null;
  if (isSeasonal) {
    // An H-2A, H-2B or CW-1 application: DOL's live status, and its days from DOL's file. The live record's filing day
    // is DOL's own; a decision's day comes from the file alone, never from the day our checks first saw it.
    const [{ row }, file] = await Promise.all([lookupSeasonalCaseOutcome(caseNumber, { discover: false }), lookupSeasonalRecord(caseNumber)]);
    if (row || file) {
      const filed = file?.receivedDate ?? row?.filingDate ?? null;
      record = {
        caseNumber,
        ...(row?.employerName || file?.employerName ? { employer: (row?.employerName ?? file?.employerName)! } : {}),
        ...(row?.jobTitle || file?.jobTitle ? { title: (row?.jobTitle ?? file?.jobTitle)! } : {}),
        ...(filed ? { filed: filed.slice(0, 10) } : {}),
        ...(file?.decisionDate ? { decided: file.decisionDate.slice(0, 10) } : {}),
        ...(row?.status || file?.status ? { outcome: (row?.status ?? file!.status).toUpperCase() } : {}),
      };
    }
  } else if (isLca) {
    // An LCA on the person's own H-1B: DOL's live record, and its decision day from DOL's file once it's there.
    const [{ row }, filed, paid] = await Promise.all([lookupLcaCaseOutcome(caseNumber, { discover: false }), lookupLcaDisclosed(caseNumber), readLcaPay([caseNumber])]);
    pay = paid.get(caseNumber) ?? null;
    if (row || filed) {
      const decided = filed?.decisionDate ?? null;
      record = {
        caseNumber,
        ...(row?.employerName ? { employer: row.employerName } : {}),
        ...(row?.jobTitle ? { title: row.jobTitle } : {}),
        ...(row?.filingDate || filed?.receivedDate ? { filed: (row?.filingDate ?? filed!.receivedDate)!.slice(0, 10) } : {}),
        ...(decided ? { decided: decided.slice(0, 10) } : {}),
        ...(row?.status ? { outcome: row.status } : {}),
      };
    }
  } else if (caseNumber.startsWith("P-")) {
    const [{ row }, file, detail] = await Promise.all([lookupPwdCaseOutcome(caseNumber, { discover: false }), lookupPwdDetermination(caseNumber), readPwdDetail(caseNumber)]);
    const employer = row?.employerName ?? file?.employerName;
    const title = row?.jobTitle ?? file?.jobTitle;
    const filed = row?.filingDate ?? file?.receivedDate;
    const outcome = row?.status ?? file?.status.toUpperCase();
    if (row || file) {
      record = {
        caseNumber,
        ...(employer ? { employer } : {}),
        ...(title ? { title } : {}),
        ...(filed ? { filed: filed.slice(0, 10) } : {}),
        ...wageRequestFileFacts(file, detail),
        ...(outcome ? { outcome } : {}),
      };
    }
  } else {
    const found = await lookupCase(caseNumber, { discover: false });
    const live = found?.live ?? null;
    const file = found?.decided ?? null;
    const appealed = live ? appealOf({ caseNumber, outcome: live.status }) : false;
    // Under appeal, only a denial's day is the decision being appealed.
    const decided = file && appealed && file.status.toUpperCase() !== "DENIED" ? { ...file, decisionDate: null } : file;
    const status = live?.status ?? (decided ? decided.status.toUpperCase() : null);
    const filed = live?.filingDate ?? decided?.receivedDate ?? null;
    // A decision DOL's published files don't hold yet: the day the hourly checks saw it become final (perm_case_events),
    // said in words beside the record; the person adds the day printed on their own papers.
    const seenFinal =
      !decided?.decisionDate && live?.isFinal
        ? await one<{ at: number | string | null }>(
            "SELECT MAX(changed_at) AS at FROM perm_case_events WHERE case_number = ? AND to_final = 1",
            [caseNumber],
          ).catch(softFail("my-road/record.seenFinal", null))
        : null;
    const seenDay = seenFinal?.at ? easternDay(Number(seenFinal.at)) : null;
    record = {
      caseNumber,
      ...(live?.employerName || decided?.employerName ? { employer: (live?.employerName ?? decided?.employerName)! } : {}),
      ...(live?.jobTitle || decided?.jobTitle ? { title: (live?.jobTitle ?? decided?.jobTitle)! } : {}),
      ...(filed ? { filed: filed.slice(0, 10) } : {}),
      // The day our checks saw it is never the decision's day: it travels apart (DolCarried.seenDecided).
      ...(decided?.decisionDate ? { decided: decided.decisionDate.slice(0, 10) } : seenDay ? { seenDecided: seenDay } : {}),
      ...(status ? { outcome: status } : {}),
    };
  }
  const fromDol = Object.keys(record).length > 1;
  if (!record.filed && fromNumber) record = { ...record, filed: fromNumber };
  return { record, fromDol, pay };
}
