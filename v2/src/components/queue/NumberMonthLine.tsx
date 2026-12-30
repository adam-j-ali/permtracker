import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { formatMonth } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import type { NumberMonths } from "@/lib/numberMonths";

/** Where the cases numbered in this month went, when DOL's filing day puts them in another. The two biggest are named. */
export function NumberMonthLine({ split, label, className }: { split: NumberMonths; label: string; className?: string }) {
  const named = split.awayTo.slice(0, 2);
  const one = split.away === 1;
  return (
    <p className={className}>
      {`${formatInt(split.away)} ${one ? "case" : "cases"} numbered in ${label} ${one ? "was" : "were"} filed in another month, by DOL's own date, so ${one ? "it's" : "they're"} counted there: `}
      {named.map((m, i) => (
        <Fragment key={m.month}>
          {i > 0 ? (named.length === split.awayTo.length ? " and " : ", ") : null}
          <IntentLink href={`/perm-queue/${m.month}`} className="link">
            {formatMonth(m.month) ?? m.month}
          </IntentLink>
          {` (${formatInt(m.n)})`}
        </Fragment>
      ))}
      {split.awayTo.length > named.length ? ` and ${split.awayTo.length - named.length} more ${split.awayTo.length - named.length === 1 ? "month" : "months"}` : null}
      {". Search your number to see yours."}
    </p>
  );
}
