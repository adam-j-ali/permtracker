import { IntentLink } from "@/components/ui/intent-link";
import { PlusCircleIcon } from "@phosphor-icons/react/ssr";

import { UnlessOwnCase } from "@/components/tools/OwnCaseSwap";

import { dolCarryHref, type DolCarried } from "@/lib/dolCarried";

/**
 * "Add to my cases" under a public PERM case or PERM wage request: the case into the app, filled from DOL's public
 * record (src/lib/dolCarried.ts). Signing in on the way keeps the record, and the form shows it to check before saving.
 * Nothing for a number the app doesn't track, or one already on a case of the signed-in reader's.
 */
export function AddToMyCases({ record }: { record: DolCarried }) {
  const href = dolCarryHref(record);
  if (!href) return null;
  return (
    <UnlessOwnCase number={record.caseNumber}>
      <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-base">
        <PlusCircleIcon aria-hidden="true" className="size-5 shrink-0 text-primary-text" />{" "}
        {/* Never pre-loaded: a signed-out reader's is only a redirect to sign-in, 6,200 times a day (Dec 28 2026). */}
        <IntentLink href={href} prefetch={false} className="link -my-2 inline-flex min-h-11 items-center font-semibold">
          Add to my cases
        </IntentLink>{" "}
        <span className="text-muted-foreground">Keep it with its deadlines in a free account, filled from DOL&apos;s record.</span>
      </p>
    </UnlessOwnCase>
  );
}
