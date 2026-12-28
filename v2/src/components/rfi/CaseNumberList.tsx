"use client";

import { Fragment } from "react";
import Link from "next/link";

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
          <Link href={`/perm-case-status?case=${encodeURIComponent(n)}`} className="link">
            {n}
          </Link>
        </Fragment>
      ))}
    </p>
  );
}
