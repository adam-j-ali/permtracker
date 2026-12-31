import { IntentLink } from "@/components/ui/intent-link";

import { PageSection } from "@/components/data/PageSection";
import { keepWhole } from "@/components/ui/keep-whole";
import { holdsAt, postHoldWords, type VisaHolds } from "@/lib/visaHolds";

/** A consulate page's 221(g) part: how long one lasted there as people report it, or the ask for a reader's own dates. */
export function HoldsAtPost({ holds, post }: { holds: VisaHolds | null; post: string }) {
  const here = holdsAt(holds, post);
  return (
    <PageSection
      id="221g"
      title="After a 221(g) here"
      lede={here ? postHoldWords(here) : "Too few people have reported a 221(g) at this consulate to give a time. Yours would help the next person."}
    >
      <p className="flex flex-wrap gap-x-6 gap-y-2">
        <IntentLink href="/221g-administrative-processing" className="link inline-flex min-h-11 items-center text-base font-semibold">
          {keepWhole("How long a 221(g) takes, and what to do")}
        </IntentLink>{" "}
        <IntentLink href="/ceac-visa-status" className="link inline-flex min-h-11 items-center text-base font-semibold">
          {keepWhole("What State's status page is telling you")}
        </IntentLink>{" "}
        <a href="#share" className="link inline-flex min-h-11 items-center text-base font-semibold">
          Add your dates
        </a>
      </p>
    </PageSection>
  );
}
