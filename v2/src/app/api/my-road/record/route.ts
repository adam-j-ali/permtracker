import { isAuthenticatedNextjs } from "@convex-dev/auth/nextjs/server";
import { lookupLcaCaseOutcome, lookupLcaDisclosed } from "@/lib/db/lcaCases";
import { NextResponse } from "next/server";

import { lookupCase } from "@/lib/db/caseLookup";
import { one } from "@/lib/db/client";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@convex/lib/time";
import { lookupPwdCaseOutcome } from "@/lib/db/pwdCases";
import { fillsFromDol, type DolCarried } from "@/lib/dolCarried";
import { isSeasonalApplication } from "@/lib/seasonalForms";
import { lookupSeasonalCaseOutcome, lookupSeasonalRecord } from "@/lib/db/seasonalCases";
import { parseCaseNumber } from "@/lib/permCaseNumber";
import { tidyCaseNumber } from "@/lib/tidyCaseNumber";

/**
 * GET /api/my-road/record?case=: DOL's public record for a PERM case, wage request, LCA, H-2 or CW-1 number someone put on their own
 * road, to fill its step (src/lib/myCase/fillFromDol.ts): the employer, the job title, the filed and decided days and
 * DOL's status, read the way the public case page reads them. With no record yet, the day DOL's number itself carries
 * (G-100-26212-... is July 31, 2026) stands in as the filing day. Public data only; a failed read answers 503, never an
 * empty record, and never asks DOL live (the sweep does).
 */
export const revalidate = 0;

const CACHED = { "Cache-Control": "private, max-age=300" };

export async function GET(req: Request): Promise<Response> {
  const raw = (new URL(req.url).searchParams.get("case") ?? "").slice(0, 64);
  const caseNumber = tidyCaseNumber(raw).toUpperCase();
  const isLca = /^I-20[0-3]-\d{5}-\d+$/.test(caseNumber);
  const isSeasonal = isSeasonalApplication(caseNumber);
  if (!fillsFromDol(caseNumber)) return NextResponse.json({ error: "Not a PERM case, wage request, LCA, H-2 or CW-1 number." }, { status: 400 });
  if (!(await isAuthenticatedNextjs())) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const fromNumber = parseCaseNumber(caseNumber)?.filingDate ?? null;
  try {
    let record: DolCarried = { caseNumber };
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
      const [{ row }, filed] = await Promise.all([lookupLcaCaseOutcome(caseNumber, { discover: false }), lookupLcaDisclosed(caseNumber)]);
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
      const { row } = await lookupPwdCaseOutcome(caseNumber, { discover: false });
      if (row) {
        record = {
          caseNumber,
          ...(row.employerName ? { employer: row.employerName } : {}),
          ...(row.jobTitle ? { title: row.jobTitle } : {}),
          ...(row.filingDate ? { filed: row.filingDate.slice(0, 10) } : {}),
          ...(row.status ? { outcome: row.status } : {}),
        };
      }
    } else {
      const found = await lookupCase(caseNumber, { discover: false });
      const live = found?.live ?? null;
      const decided = found?.decided ?? null;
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
    return NextResponse.json({ record, fromDol }, { headers: CACHED });
  } catch {
    return NextResponse.json({ error: "DOL's record couldn't be read just now." }, { status: 503 });
  }
}
