import { Fragment } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { ROW_LINK } from "@/components/entities/caseRows";
import { choiceVariants } from "@/components/ui/choice";
import { formatInt } from "@/lib/format";
import { PER_STEPS } from "@/lib/sponsorFinder";

/**
 * Previous and Next for one page size, and the sizes to choose from. On a default first page it is drawn twice, for a
 * phone's size (ten) and a wide screen's (25), each shown where it applies.
 */
export function ResultPages({
  page,
  size,
  total,
  href,
  sizeHref,
  className,
}: {
  page: number;
  size: number;
  total: number;
  href: (page: number) => string;
  sizeHref: (per: number) => string;
  className?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (total <= PER_STEPS[0]) return null;
  return (
    <div className={className}>
      {pages > 1 ? (
        <nav aria-label="Result pages" className="mt-4 flex flex-wrap items-center gap-4 text-base">
          {page > 1 ? (
            <Link href={href(page - 1)} className={ROW_LINK}>
              Previous {size}
            </Link>
          ) : null}{" "}
          <span className="text-muted-foreground">
            Page {formatInt(page)} of {formatInt(pages)}
          </span>{" "}
          {page < pages ? (
            <Link href={href(page + 1)} className={ROW_LINK}>
              Next {size}
            </Link>
          ) : null}
        </nav>
      ) : null}{" "}
      <nav aria-label="Rows per page" className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Rows per page</span>{" "}
        {PER_STEPS.map((n) => (
          <Fragment key={n}>
            <IntentLink href={sizeHref(n)} aria-current={n === size ? "true" : undefined} aria-label={`${n} rows per page`} className={choiceVariants({ on: n === size })}>
              {n}
            </IntentLink>{" "}
          </Fragment>
        ))}
      </nav>
    </div>
  );
}
