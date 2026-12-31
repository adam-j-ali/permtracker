import { IntentLink } from "@/components/ui/intent-link";
import { EyeIcon } from "@phosphor-icons/react/ssr";

import { readUpdates } from "@/lib/db/reportedSummary";
import { formatInt } from "@/lib/format";
import { softFail } from "@/lib/softRead";
import { updatesHref } from "@/lib/updateFigures";
import { cn } from "@/lib/utils";

/**
 * The way from any page about a USCIS wait to the person's own updates (/uscis-account-reader), and to how often others
 * noted one (/uscis-silent-updates): one line for someone whose public status hasn't moved. One part, so every page says
 * the same thing and none repeats it.
 */
export async function SilentUpdateLink({ className }: { className?: string }) {
  const silent = await readUpdates({ code: "silent" }).catch(softFail("silentUpdateLink", null));
  return (
    <aside aria-label="Your own USCIS updates" className={cn("flex items-start gap-3 border-l-4 border-data-info bg-soft-info px-4 py-3 text-base", className)}>
      <EyeIcon aria-hidden="true" weight="bold" className="mt-0.5 size-5 shrink-0" />
      <div>
        <p className="m-0">Status not moving? Your own USCIS account shows updates the public status leaves out.</p>{" "}
        {silent?.first ? (
          <p className="m-0 mt-1">{`Half of those who noted a silent update had their first by day ${formatInt(silent.first.median)} after filing.`}</p>
        ) : null}{" "}
        <span className="flex flex-wrap gap-x-6">
          <IntentLink href="/uscis-account-reader" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">
            Check for silent updates
          </IntentLink>{" "}
          <IntentLink href={updatesHref("all")} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">
            How often they come
          </IntentLink>
        </span>
      </div>
    </aside>
  );
}
