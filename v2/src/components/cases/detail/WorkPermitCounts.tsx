"use client";

/**
 * USCIS's own counts for the category a case's work permit falls under, folded under its step: the newest quarter's
 * waiting, received, approved and denied (/api/step-estimates?view=workpermit). Nothing for a category it holds no
 * row for.
 */

import Link from "next/link";

import { Fold } from "@/components/ui/fold";
import { KeepWhole } from "@/components/ui/keep-whole";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import type { I765CategoryRow } from "@/lib/db/uscisQuarterly";
import { formatInt, formatShare } from "@/lib/format";
import { i765CategoryCode } from "@/lib/uscisLoads";
import { quarterLabel } from "@/lib/uscisQuarterlyShape";
import { workPermitCode } from "@/lib/workPermitCategory";
import { approvedShareOfDecisions } from "@convex/lib/approval";

export function WorkPermitCounts({ caseData, step, className }: { caseData: Record<string, unknown>; step: string; className?: string }) {
  const code = workPermitCode(caseData, step);
  const got = usePublicQuery<{ rows: I765CategoryRow[] }>(code ? "/api/step-estimates?view=workpermit" : "skip");
  const row = got.data?.rows?.find((r) => r.code === code);
  if (!code || !row || row.pending === null) return null;
  const category = i765CategoryCode(code) ?? code;
  const rate = row.approved === null || row.denied === null ? null : approvedShareOfDecisions(row.approved, row.denied);
  const counts = [
    row.received === null ? null : `received ${formatInt(row.received)}`,
    row.approved === null ? null : `approved ${formatInt(row.approved)}`,
    row.denied === null ? null : `denied ${formatInt(row.denied)}`,
  ].filter(Boolean);
  return (
    <div className={className}>
      <Fold name="work-permit-counts" summary={`USCIS's counts for category ${category}`}>
        <p className="text-base">
          <KeepWhole>{`${formatInt(row.pending)} work permit applications were waiting under ${category} at the end of ${quarterLabel(row.fy, row.quarter)}.${counts.length > 0 ? ` In those months USCIS ${counts.join(", ")}.` : ""}${rate === null ? "" : ` It approved ${formatShare(rate)} of those it approved or denied.`}`}</KeepWhole>
        </p>{" "}
        <p className="mt-1 mb-2 text-base">
          <Link href="/uscis-processing-times/i-765" className="link inline-flex min-h-11 items-center">
            <KeepWhole>{"Every category's counts"}</KeepWhole>
          </Link>
        </p>
      </Fold>
    </div>
  );
}
