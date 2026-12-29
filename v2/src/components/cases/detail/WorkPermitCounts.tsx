"use client";

/**
 * USCIS's own counts for the category a case's work permit falls under, folded under its step: the newest quarter's
 * waiting, received, approved and denied (/api/step-estimates?view=workpermit). Nothing for a category it holds no
 * row for.
 */

import Link from "next/link";

import { BarRows, type BarRow } from "@/components/data/BarRows";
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
  const bar = (key: string, label: string, value: number | null, tone: BarRow["tone"], sub?: string): BarRow => ({ key, label, value, text: value === null ? "" : formatInt(value), tone, sub });
  const rows = [
    bar("waiting", "Waiting", row.pending, "yellow", `At the end of ${quarterLabel(row.fy, row.quarter)}`),
    bar("received", "Received", row.received, "blue", "In those three months, like the two below"),
    bar("approved", "Approved", row.approved, "green", rate === null ? undefined : `${formatShare(rate)} of those approved or denied`),
    bar("denied", "Denied", row.denied, "red"),
  ];
  return (
    <div className={className}>
      <Fold name="work-permit-counts" summary={`USCIS's counts for category ${category}`}>
        <BarRows label={`Work permit applications under ${category}`} className="max-w-xl" rows={rows} />{" "}
        <p className="mt-1 mb-2 text-base">
          <Link href="/uscis-processing-times/i-765#categories" className="link inline-flex min-h-11 items-center">
            <KeepWhole>{"Every category's counts"}</KeepWhole>
          </Link>
        </p>
      </Fold>
    </div>
  );
}
