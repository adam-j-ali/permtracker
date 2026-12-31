"use client";

import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";

/**
 * Every case number at a stage, each linking its lookup, drawn from one packed string: the links are in the server's
 * HTML, so a person who searches their number finds this page, and the page's data carries the numbers alone.
 */
export function CaseNumberList({ numbers, className }: { numbers: string; className?: string }) {
  return (
    <p className={className}>
      {numbers.split(" ").map((n, i) => (
        <Fragment key={n}>
          {i > 0 ? ", " : ""}
          <IntentLink href={`/perm-case-status?case=${encodeURIComponent(n)}`} className="link">
            {n}
          </IntentLink>
        </Fragment>
      ))}
    </p>
  );
}
