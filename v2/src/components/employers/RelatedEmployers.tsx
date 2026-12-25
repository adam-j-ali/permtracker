import type { ReactNode } from "react";
import Link from "next/link";

import { keepWhole } from "@/components/ui/keep-whole";
import type { RelatedEmployers as Related } from "@/lib/db/relatedEmployers";
import { entityHref } from "@/lib/entityPayload";
import { relatedCount } from "@/lib/relatedEmployers";
import { cn } from "@/lib/utils";

/** The other companies of the employer's group, each a link to its own page with its own count (src/lib/relatedEmployers.ts). */
export function RelatedEmployers({ related, className }: { related: Related | null; className?: string }): ReactNode {
  if (!related) return null;
  return (
    <div className={cn("text-base", className)}>
      <p>
        {`More filings by ${related.group} companies are under these names. Each is counted on its own page, and isn't in the figures here.`}
      </p>{" "}
      <ul className="mt-2">
        {related.employers.map((e) => (
          <li key={e.slug} className="flex min-h-11 flex-wrap items-center gap-x-2 [overflow-wrap:anywhere]">
            <Link href={entityHref("employer", e.slug)} className="link inline-flex min-h-11 items-center font-semibold" translate="no">
              {keepWhole(e.name)}
            </Link>{" "}
            <span className="text-soft">{keepWhole(relatedCount(e))}</span>{" "}
          </li>
        ))}
      </ul>
    </div>
  );
}
