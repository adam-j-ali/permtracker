import { IntentLink } from "@/components/ui/intent-link";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PAST_FILINGS_NOTE } from "@/lib/pastFilingsNote";

/**
 * The employer page's note under its answer line: these are past filings, and sponsorship now depends on the job and
 * the employer. Most people on an employer page work there, so the note ends with the one link for someone leaving
 * the job or laid off from it.
 */
export function PastFilingsNote() {
  return (
    <>
      <KeepWhole>{PAST_FILINGS_NOTE}</KeepWhole>{" "}
      <span className="max-sm:mt-1 max-sm:block">Leaving this employer, or laid off?</span>{" "}
      <IntentLink href="/tools/job-change-check" className="link">
        See what happens to your green card case
      </IntentLink>
      .
    </>
  );
}
