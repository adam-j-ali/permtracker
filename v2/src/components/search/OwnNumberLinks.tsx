"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { ownNumberHref, type OwnKind } from "@/components/search/RecentSearches";
import { OWN_CASES_HEADING, OWN_RECEIPTS_HEADING, useOwnNumbers } from "@/components/search/useOwnNumbers";
import { keepWhole } from "@/components/ui/keep-whole";

/** As many as a phone shows without pushing the page away; the box beside them lists every one. */
const SHOWN = 6;

/**
 * A signed-in person's own numbers as links under a lookup page's box, each one tap from its answer. Nothing is looked
 * up until one is tapped. Draws nothing signed out, so the page stays the page it always was.
 */
export function OwnNumberLinks({
  own,
  hash = "",
  className,
}: {
  own: OwnKind;
  /** The part of the answer's page to open on. */
  hash?: string;
  className?: string;
}) {
  const numbers = useOwnNumbers();
  const headingId = React.useId();
  if (!numbers) return null;
  const mine = own === "cases" ? numbers.cases : own === "receipts" ? numbers.receipts : [...numbers.cases, ...numbers.receipts];
  if (mine.length === 0) return null;
  return (
    <nav aria-labelledby={headingId} className={className}>
      <p id={headingId} className="text-sm font-bold">
        {own === "receipts" ? OWN_RECEIPTS_HEADING : OWN_CASES_HEADING}
      </p>{" "}
      <ul className="mt-1.5 grid max-w-3xl grid-cols-1 gap-2 sm:grid-cols-2 [&>*]:min-w-0">
        {mine.slice(0, SHOWN).map((n) => (
          <li key={n.number}>
            <Link href={`${ownNumberHref(n.number)}${hash}`} prefetch={false} className="object group flex min-h-11 items-center justify-between gap-3 p-3 hover:bg-tint">
              <span className="min-w-0" data-private>
                <span className="block truncate font-mono text-sm font-semibold group-hover:underline" translate="no">
                  {n.number}
                </span>{" "}
                {n.label ? <span className="block truncate text-sm text-soft">{keepWhole(n.label)}</span> : null}
              </span>{" "}
              <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 text-primary-text" />
            </Link>{" "}
          </li>
        ))}
      </ul>
    </nav>
  );
}
