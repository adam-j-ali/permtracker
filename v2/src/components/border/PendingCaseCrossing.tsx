import { IntentLink } from "@/components/ui/intent-link";

import { PageSection } from "@/components/data/PageSection";
import { KeepWhole } from "@/components/ui/keep-whole";

/**
 * What a person with a case pending, or an expired visa, should know before crossing: each line as the guide it links
 * says it, with the guide holding the conditions and the sources.
 */
export function PendingCaseCrossing() {
  return (
    <PageSection id="pending-case" title="Crossing while a case is pending" lede="Read before a day trip turns into a case problem.">
      <ul className="max-w-3xl space-y-3 text-base leading-relaxed">
        <li>
          <KeepWhole>
            With an I-485 pending, you need advance parole you got before leaving, unless you can come back on a valid H or L visa (a few others can too). Without either, USCIS treats the I-485 as abandoned.
          </KeepWhole>{" "}
          <IntentLink href="/guides/travel-while-i-485-is-pending" className="link">
            <KeepWhole>{"Traveling with an I-485 pending"}</KeepWhole>
          </IntentLink>
        </li>{" "}
        <li>
          <KeepWhole>
            {"An expired visa can still get you back from a trip of 30 days or less to Canada or Mexico, when all " +
              "seven conditions of automatic revalidation are met. Applying for a new visa on the trip ends it. " +
              "Carry your I-94 on paper and your approval notice."}
          </KeepWhole>{" "}
          <IntentLink href="/guides/automatic-visa-revalidation" className="link">
            Automatic visa revalidation
          </IntentLink>
        </li>{" "}
        <li>
          <KeepWhole>You need a new H-1B stamp only to come back from a trip abroad.</KeepWhole>{" "}
          <IntentLink href="/guides/h1b-visa-stamping" className="link">
            <KeepWhole>H-1B visa stamping</KeepWhole>
          </IntentLink>
        </li>
      </ul>
    </PageSection>
  );
}
