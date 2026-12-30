"use client";

import type { ReactNode } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { useOwnNumbers } from "@/components/search/useOwnNumbers";
import { buttonVariants } from "@/components/ui/button";
import { ownCaseHref, ownMatch, OWN_RESULTS_OPEN } from "@/lib/search/ownNumbers";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** An offer to add a number, shown unless the signed-in reader's own case already holds it: beside the line that says so. */
export function UnlessOwnCase({ number, children }: { number: string; children: ReactNode }) {
  return ownMatch(useOwnNumbers(OWN_RESULTS_OPEN), number) ? null : <>{children}</>;
}

/**
 * A lookup's offer to follow or save a number, unless the number is already on one of the signed-in reader's own
 * cases: then it says so and opens the case. The page is the same for everyone and the server draws the offer; the
 * browser asks for the reader's own numbers once the page has loaded (src/lib/search/ownNumbers.ts), and a reader
 * who's signed out, or whose numbers couldn't be read, keeps the offer.
 *
 * `line` is the short form, inside an answer panel; the box form has its own heading and button.
 */
export function OwnCaseSwap({
  number,
  noun,
  line = false,
  headingId,
  extras = null,
  children,
}: {
  number: string;
  /** What the number is, in a reader's words: "case", "wage request", "receipt". */
  noun: string;
  line?: boolean;
  /** The heading's id, for the section it names. */
  headingId?: string;
  /** What stays beside the box form: other ways to hear about the number. */
  extras?: ReactNode;
  children: ReactNode;
}) {
  const own = ownMatch(useOwnNumbers(OWN_RESULTS_OPEN), number);
  if (!own) return <>{children}</>;
  const href = ownCaseHref(own);
  if (line) {
    return (
      <p className="text-base leading-relaxed print:hidden">
        You&apos;ve already saved this {noun}.{" "}
        <IntentLink href={href} className="link inline-flex min-h-11 items-center font-semibold">
          Open your case
        </IntentLink>
      </p>
    );
  }
  return (
    <div className="max-w-xl">
      <h2 id={headingId} className={SECTION_TITLE}>
        You&apos;ve already saved this {noun}
      </h2>{" "}
      <p className="mt-2 text-base leading-relaxed">
        It&apos;s on your case{own.label ? <> (<span data-private>{own.label}</span>)</> : null}, with its dates and its
        email alerts.
      </p>{" "}
      <IntentLink href={href} className={buttonVariants({ size: "lg", className: "mt-4" })}>
        Open your case
        <ArrowRightIcon weight="bold" aria-hidden="true" />
      </IntentLink>{" "}
      {extras}
    </div>
  );
}
