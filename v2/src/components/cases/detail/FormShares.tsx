"use client";

/**
 * How USCIS has been deciding the step's form, folded under it: the share approved in its newest quarter, and the share
 * of cases we checked that were asked for evidence (/api/step-estimates?view=form). A form USCIS splits over several
 * lines gets no approval share here: its page shows each.
 */

import Link from "next/link";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { Fold } from "@/components/ui/fold";
import { KeepWhole } from "@/components/ui/keep-whole";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { formatInt, formatShare } from "@/lib/format";
import { estimatePending, type EstimateCaseDates, type EstimateStep } from "@/lib/caseStepEstimates";
import { quarterLabel } from "@/lib/uscisQuarterlyShape";
import type { FormFacts } from "@/lib/formFacts";
import { approvedShareOfDecisions } from "@convex/lib/approval";

/** The I-485's own forms, the petition aside: the green card tab lists all three, the person's road its two permits. */
export const I485_PERMIT_FORMS = [["ead", "I-765"], ["ap", "I-131"]] as const;
export const I485_FORMS = [["i485", "I-485"], ...I485_PERMIT_FORMS] as const;

/** The shares of each form the case has filed and not had decided, on the pages with no step of their own to sit under. */
export function PendingFormShares({ caseData, forms }: { caseData: EstimateCaseDates; forms: readonly (readonly [EstimateStep, string])[] }) {
  return forms.filter(([step]) => estimatePending(step, caseData)).map(([step, form]) => <FormShares key={step} form={form} />);
}

export function FormShares({ form }: { form: string }) {
  const got = usePublicQuery<FormFacts>(`/api/step-estimates?${new URLSearchParams({ view: "form", form })}`);
  const { quarter, evidence } = got.data ?? {};
  const rate = quarter ? approvedShareOfDecisions(quarter.approved, quarter.denied) : null;
  if (rate === null && !evidence) return null;
  const rows: BarRow[] = [
    ...(quarter && rate !== null
      ? [{ key: "approved", label: "Approved", value: rate * 100, text: formatShare(rate), tone: "green" as const, sub: `Of the ${formatInt(quarter.approved + quarter.denied)} ${form}s USCIS approved or denied in ${quarterLabel(quarter.fy, quarter.quarter)}` }]
      : []),
    ...(evidence
      ? [{ key: "evidence", label: "Asked for evidence", value: evidence.share, text: formatShare(evidence.share / 100), tone: "yellow" as const, sub: `Of the ${formatInt(evidence.cases)} ${form}s we checked` }]
      : []),
  ];
  const title = rate === null ? `How often USCIS asks for evidence on ${form}s` : `How USCIS decides ${form}s`;
  return (
    <Fold name="form-shares" summary={title}>
      <BarRows label={title} max={100} className="max-w-xl" rows={rows} />{" "}
      <p className="mt-1 mb-2 text-base">
        <Link href={`/uscis-processing-times/${form.toLowerCase()}`} className="link inline-flex min-h-11 items-center">
          <KeepWhole>{`${form} processing time`}</KeepWhole>
        </Link>
      </p>
    </Fold>
  );
}
