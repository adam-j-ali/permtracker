import { IntentLink } from "@/components/ui/intent-link";
import { EyeIcon } from "@phosphor-icons/react/ssr";

import { cn } from "@/lib/utils";

/**
 * The way from any page about a USCIS wait to the person's own updates (/uscis-account-reader): one line for someone
 * whose public status hasn't moved. One part, so every page says the same thing and none repeats it.
 */
export function SilentUpdateLink({ className }: { className?: string }) {
  return (
    <aside aria-label="Your own USCIS updates" className={cn("flex items-start gap-3 border-l-4 border-data-info bg-soft-info px-4 py-3 text-base", className)}>
      <EyeIcon aria-hidden="true" weight="bold" className="mt-0.5 size-5 shrink-0" />
      <div>
        <p className="m-0">Status not moving? Your own USCIS account shows updates the public status leaves out.</p>{" "}
        <IntentLink href="/uscis-account-reader" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">
          Check for silent updates
        </IntentLink>
      </div>
    </aside>
  );
}
