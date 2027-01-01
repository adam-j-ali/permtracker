import { wagesBeside } from "@convex/lib/offeredWage";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { cn } from "@/lib/utils";

const RULE = "https://www.ecfr.gov/current/title-20/chapter-V/part-656/subpart-C/section-656.10";

/**
 * On a person's own case: the wage the employer offers beside the prevailing wage DOL's determination gives, how far
 * apart they are, and the rule they're held to. Nothing with either one missing.
 */
export function WagesBeside({ caseData, className }: { caseData: Record<string, unknown>; className?: string }) {
  const w = wagesBeside(caseData);
  if (!w) return null;
  return (
    <div className={cn("bg-tint p-3", className)}>
      <dl className="grid grid-cols-1 gap-2 min-[440px]:grid-cols-2 [&>*]:min-w-0">
        <div>
          <dt className="text-sm text-muted-foreground">The employer offers</dt>{" "}
          <dd className="font-heading text-lg font-bold" data-private>{`${w.offered} a year`}</dd>
        </div>{" "}
        <div>
          <dt className="text-sm text-muted-foreground">DOL&apos;s prevailing wage</dt>{" "}
          <dd className="font-heading text-lg font-bold" data-private>{`${w.prevailing} a year`}</dd>
        </div>
      </dl>{" "}
      <p className={cn("mt-2 text-base font-semibold", w.under && "text-data-bad-ink")}>{w.verdict}</p>{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        {"In a PERM, the offered wage has to equal or exceed the prevailing wage. "}
        {w.under ? "Ask the employer or the employer's attorney whether both figures are right. " : null}
        <NewTabLink href={RULE}>Read the rule, 20 CFR 656.10(c)(1)</NewTabLink>
      </p>{" "}
      <p className="mt-1 text-sm text-muted-foreground">Both figures are the ones saved on this case.</p>
    </div>
  );
}
