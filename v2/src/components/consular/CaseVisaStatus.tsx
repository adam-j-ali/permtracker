"use client";

import { useQuery } from "convex/react";

import { VisaStatusChip } from "@/components/consular/VisaStatusParts";
import { readerToday } from "@/lib/readerToday";
import { api } from "@convex/_generated/api";

/** The visa status (CEAC) a case keeps, beside its consulate step wherever the step is answered; nothing while it keeps none. */
export function CaseVisaStatus({ caseId, className }: { caseId: string; className?: string }) {
  const row = useQuery(api.visaStatus.mine)?.find((r) => r.caseId === caseId);
  if (!row) return null;
  return (
    <p className={className}>
      <VisaStatusChip status={row.status} changedOn={row.changedOn} checkedOn={row.checkedOn} today={readerToday()} className="text-sm" />
    </p>
  );
}
