import type { ReactNode } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { afterVisa, IMMIGRANT_FEE_PAGE } from "@/lib/afterVisa";
import { cn } from "@/lib/utils";

/** Under the green card step of a case finishing abroad: the fee and the entry once the visa is issued, then the card. */
export function AfterVisaNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const next = afterVisa(caseData);
  if (!next) return null;
  return (
    <div className={cn("text-base leading-relaxed", className)}>
      <p>
        <KeepWhole>{next.text}</KeepWhole>
      </p>{" "}
      <NewTabLink href={IMMIGRANT_FEE_PAGE} className="min-h-11 font-semibold">
        How to pay the fee, on USCIS&apos;s site
      </NewTabLink>
    </div>
  );
}
