"use client";

/**
 * How USCIS has been deciding the step's form, folded under it: the share approved in its newest quarter, and the share
 * of cases we checked that were asked for evidence (/api/step-estimates?view=form). A form USCIS splits over several
 * lines gets no approval share here: its page shows each.
 */

import Link from "next/link";

import { Fold } from "@/components/ui/fold";
import { KeepWhole } from "@/components/ui/keep-whole";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { formatInt, formatShare } from "@/lib/format";
import { quarterLabel } from "@/lib/uscisQuarterlyShape";
import type { FormFacts } from "@/lib/formFacts";
import { approvedShareOfDecisions } from "@convex/lib/approval";

export function FormShares({ form }: { form: string }) {
  const got = usePublicQuery<FormFacts>(`/api/step-estimates?${new URLSearchParams({ view: "form", form })}`);
  const { quarter, evidence } = got.data ?? {};
  const rate = quarter ? approvedShareOfDecisions(quarter.approved, quarter.denied) : null;
  if (rate === null && !evidence) return null;
  return (
    <Fold name="form-shares" summary={`How USCIS decides ${form}s`}>
      <ul className="space-y-1 text-base">
        {quarter && rate !== null ? (
          <li>
            <KeepWhole>{`It approved ${formatShare(rate)} of the ${formatInt(quarter.approved + quarter.denied)} ${form}s it approved or denied in ${quarterLabel(quarter.fy, quarter.quarter)}.`}</KeepWhole>{" "}
          </li>
        ) : null}{" "}
        {evidence ? (
          <li>
            <KeepWhole>{`${formatShare(evidence.share / 100)} of the ${formatInt(evidence.cases)} ${form}s we checked were asked for evidence.`}</KeepWhole>{" "}
          </li>
        ) : null}
      </ul>{" "}
      <p className="mt-1 mb-2 text-base">
        <Link href={`/uscis-processing-times/${form.toLowerCase()}`} className="link inline-flex min-h-11 items-center">
          <KeepWhole>{`${form} processing time`}</KeepWhole>
        </Link>
      </p>
    </Fold>
  );
}
