import type { ReactNode } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

export interface StepRow {
  key: string;
  name: string;
  /** What the step holds: "Certified June 10, 2026", "With DOL". */
  note: string;
  /** Its case or receipt number, linked to that number's own page. */
  number?: { text: string; href: string } | null;
}

/** A work visa's steps under the journey map, which draws them: what each one holds and its number, once each. */
export function StepRows({ rows, className }: { rows: readonly StepRow[]; className?: string }): ReactNode {
  return (
    <dl className={cn("mt-5 grid grid-cols-1 gap-x-8 gap-y-4 text-base", rows.length > 2 ? "sm:grid-cols-3" : "sm:grid-cols-2", className)}>
      {rows.map((r) => (
        <div key={r.key} className="border-t-2 border-border pt-3">
          <dt className="text-sm text-muted-foreground">{keepWhole(r.name)}</dt>{" "}
          <dd className="font-semibold">{keepWhole(r.note)}</dd>{" "}
          {r.number ? (
            <dd>
              <IntentLink href={r.number.href} className="link inline-flex min-h-11 items-center font-mono text-sm" data-private>
                {r.number.text}
              </IntentLink>
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}
