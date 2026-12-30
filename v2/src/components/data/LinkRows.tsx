import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

export interface LinkRow {
  href: string;
  title: string;
  /** One short line under the title: what's there, or the figure it opens on. */
  note?: string;
}

/**
 * Pages to go to next, one slim row each under a hairline: the whole row is the link. For three to eight pages.
 * `names`: the titles are companies' names, never translated.
 */
export function LinkRows({ rows, names = false, className }: { rows: readonly LinkRow[]; names?: boolean; className?: string }) {
  return (
    <ul className={cn("divide-y divide-border/25 border-y border-border/25", className)}>
      {rows.map((r) => (
        <Fragment key={r.href}>
          <li>
            <IntentLink href={r.href} className="group/row flex min-h-14 items-center justify-between gap-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="min-w-0">
                <span className="block text-base font-bold [overflow-wrap:anywhere] group-hover/row:underline" {...(names ? { translate: "no" as const } : {})}>{keepWhole(r.title)}</span>{" "}
                {r.note ? <span className="block text-base text-soft">{keepWhole(r.note)}</span> : null}
              </span>{" "}
              <ArrowRightIcon aria-hidden="true" weight="bold" className="size-5 shrink-0 text-primary-text" />
            </IntentLink>
          </li>{" "}
        </Fragment>
      ))}
    </ul>
  );
}
