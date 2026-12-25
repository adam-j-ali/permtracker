import type { ReactNode } from "react";

import { LinkRows } from "@/components/data/LinkRows";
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
      <LinkRows
        names
        className="mt-3 max-w-2xl"
        rows={related.employers.map((e) => ({ href: entityHref("employer", e.slug), title: e.name, note: relatedCount(e) }))}
      />
    </div>
  );
}
