import { PhonePart } from "@/components/ui/phone-part";
import { IntentLink } from "@/components/ui/intent-link";
import { ADD_UPDATES_HREF } from "@/components/updates/UpdatesHere";
import { readUpdates } from "@/lib/db/reportedSummary";
import { formatInt } from "@/lib/format";
import { softFail } from "@/lib/softRead";
import { updatesHref } from "@/lib/updateFigures";

/** A form page's silent updates as one closed line that says its answer: /uscis-silent-updates holds the detail. */
export async function SilentUpdatesLine({ form }: { form: "I-485" | "I-140" }) {
  const figures = await readUpdates({ form }).catch(softFail("silentUpdatesLine", null));
  if (!figures?.first) return null;
  return (
    <div id="account-updates" className="mt-12 scroll-mt-24">
      <PhonePart shutOn="both" title="Silent updates before a decision" line={`Half of those who noted one had their first by day ${formatInt(figures.first.median)} after filing.`}>
        <p className="mt-2 flex flex-wrap gap-x-5">
          <IntentLink href={updatesHref({ form })} className="link inline-flex min-h-11 items-center font-bold">
            Every silent update, by office and country
          </IntentLink>{" "}
          <IntentLink href="/uscis-account-reader" className="link inline-flex min-h-11 items-center font-bold">
            Check for yours
          </IntentLink>{" "}
          <IntentLink href={ADD_UPDATES_HREF} className="link inline-flex min-h-11 items-center font-bold">
            Add your updates
          </IntentLink>
        </p>
      </PhonePart>
    </div>
  );
}
