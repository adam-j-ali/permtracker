import type { ReactNode } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { keepWhole } from "@/components/ui/keep-whole";
import { longDate } from "@convex/lib/months";
import { entityHref } from "@/lib/entityPayload";
import { nameChangesOf } from "@/lib/formerNames";
import { cn } from "@/lib/utils";

/** An employer that filed under another name: a line and a link to that name's page (src/lib/formerNames.ts). */
export function NameChanges({ slug, className }: { slug: string; className?: string }): ReactNode {
  const changes = nameChangesOf(slug);
  if (changes.length === 0) return null;
  return (
    <ul className={cn("space-y-2 text-base", className)}>
      {changes.map((c) => {
        const link = (
          <IntentLink href={entityHref("employer", c.slug)} className="link font-semibold" translate="no">
            {keepWhole(c.name)}
          </IntentLink>
        );
        // A name ending "Inc." already carries the sentence's period.
        const stop = c.name.endsWith(".") ? "" : ".";
        return (
          <li key={c.slug} className="[overflow-wrap:anywhere]">
            {c.printed ? (
              // What the filing prints and nothing more: a company that took over another also writes "formerly".
              <>
                {"A filing names this employer as “"}
                <span translate="no">{keepWhole(c.printed)}</span>
                {`”. Filings under the ${c.is === "was" ? "older" : "newer"} name are on the page for `}
                {link}{stop}
              </>
            ) : c.is === "was" ? (
              <>
                {c.until ? `Until ${longDate(c.until)}, this company filed as ` : "This company used to file as "}
                {link}{stop}
              </>
            ) : (
              <>
                {c.until ? `The company changed this name on ${longDate(c.until)}. Its newer filings are under ` : "The company changed this name. Its newer filings are under "}
                {link}{stop}
              </>
            )}{" "}
          </li>
        );
      })}
    </ul>
  );
}
