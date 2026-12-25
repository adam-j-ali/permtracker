import Link from "next/link";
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

/** Pages to go to next, one slim row each under a hairline: the whole row is the link. For three to eight pages. */
export function LinkRows({ rows, className }: { rows: readonly LinkRow[]; className?: string }) {
  return (
    <ul className={cn("divide-y divide-border/25 border-y border-border/25", className)}>
      {rows.map((r) => (
        <Fragment key={r.href}>
          <li>
            <Link href={r.href} className="group/row flex min-h-14 items-center justify-between gap-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="min-w-0">
                <span className="block text-base font-bold group-hover/row:underline">{keepWhole(r.title)}</span>{" "}
                {r.note ? <span className="block text-base text-soft">{keepWhole(r.note)}</span> : null}
              </span>{" "}
              <ArrowRightIcon aria-hidden="true" weight="bold" className="size-5 shrink-0 text-primary-text" />
            </Link>
          </li>{" "}
        </Fragment>
      ))}
    </ul>
  );
}
