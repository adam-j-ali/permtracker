import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { KeepWhole } from "@/components/ui/keep-whole";
import { asyleeRelativeFiled, asyleeRelativeWindow, holdsAsyleeRelative } from "@convex/lib/asyleeRelative";
import { longDate } from "@convex/lib/months";

/**
 * On a decided asylum case: the last day to file Form I-730 for a spouse or child, two years from the grant
 * (convex/lib/asyleeRelative.ts, 8 CFR 208.21). Once one is filed there's no day to file by, only its wait.
 */
export function AsyleeRelativeNote({ caseData, today, open, className }: { caseData: Record<string, unknown>; today: string; open: boolean; className?: string }) {
  if (!holdsAsyleeRelative(caseData)) return null;
  const filed = asyleeRelativeFiled(caseData);
  const window = asyleeRelativeWindow(caseData);
  if (!filed && (!open || !window)) return null;
  if (filed && (caseData.i730ApprovalDate || caseData.i730DenialDate)) return null;
  const page = (
    <Link href="/uscis-processing-times/i-730" className="link inline-flex min-h-11 items-center gap-1 font-semibold">
      <KeepWhole>How long an I-730 takes</KeepWhole> <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
    </Link>
  );
  if (filed || !window) return <p className={className}>{page}</p>;
  const day = longDate(window.by);
  return (
    <p className={className}>
      <KeepWhole>
        {window.by >= today
          ? `${window.known ? "You" : "If asylum was granted, you"} can ask for your spouse or child to have asylum too, on Form I-730. File one for each of them by ${day}, two years from the grant.`
          : `The two years to file Form I-730 for a spouse or child${window.known ? "" : ", if asylum was granted,"} ended ${day}. USCIS can extend them for humanitarian reasons.`}
      </KeepWhole>{" "}
      <a href="https://www.ecfr.gov/current/title-8/section-208.21" target="_blank" rel="noopener noreferrer" className="link">
        The rule, 8 CFR 208.21
      </a>{" "}
      {page}
    </p>
  );
}
